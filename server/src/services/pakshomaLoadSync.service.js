const prisma = require("../config/prisma");
const { emitTopics } = require("../realtime");
const { normalizeRef } = require("../utils/refs");
const { parseItems, stringifyItems } = require("../utils/parcelItems");
const { isPakshomaInvoice } = require("../utils/pakshomaInvoice");
const { fetchLoad, parcelFromGroup } = require("./pakshomaLoad.service");

const INTERVAL_MS = 10 * 60 * 1000;


function normalizePhone(value) {
  const digits = String(normalizeRef(value) || "").replace(/\D/g, "");
  const phone = digits.replace(/^(?:0098|98|0)(?=\d{10}$)/, "");
  return /^\d{10}$/.test(phone) ? phone : "";
}

function validateLoads(input, allowEmpty = false) {
  if (!Array.isArray(input) || (!input.length && !allowEmpty)) {
    throw Object.assign(new Error("حداقل یک پلاک و تاریخ خروج وارد کنید."), { status: 400 });
  }
  const unique = new Map();
  for (const row of input) {
    const pelak = normalizeRef(row?.pelak);
    const dateKhoroj = String(row?.dateKhoroj || "").trim();
    const date = new Date(`${dateKhoroj}T00:00:00Z`);
    if (!pelak || pelak.length > 50 || !/^\d{4}-\d{2}-\d{2}$/.test(dateKhoroj) ||
      !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateKhoroj) {
      throw Object.assign(new Error("پلاک و تاریخ خروج معتبر برای تمام ردیف‌ها لازم است."), { status: 400 });
    }
    unique.set(`${dateKhoroj}|${pelak}`, { pelak, dateKhoroj });
  }
  return [...unique.values()];
}

const itemTitle = (title) => normalizeRef(title).replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ");
const sameValue = (a, b) => Boolean(a && b && normalizeRef(a) === normalizeRef(b));

function matchingItem(item, incoming) {
  const byTracking = incoming.filter((next) => sameValue(next.trackingNo, item.trackingNo));
  const candidates = byTracking.length ? byTracking : incoming;
  const titles = [item.title, item.foxproTitle].map(itemTitle).filter(Boolean);
  const byTitle = candidates.filter((next) => titles.includes(itemTitle(next.title)));
  if (byTitle.length === 1) return byTitle[0];
  const byCode = (byTitle.length ? byTitle : candidates).filter((next) => sameValue(next.productCode, item.productCode));
  if (byCode.length === 1) return byCode[0];
  return byTracking.length === 1 ? byTracking[0] : null;
}

function updatedItems(existing, incoming, locks=new Set()) {
  const matches = existing.map((item) => matchingItem(item, incoming));
  if (existing.length === 1 && incoming.length === 1) matches[0] = incoming[0];
  const counts = new Map();
  for (const match of matches) counts.set(match, (counts.get(match) || 0) + 1);
  return existing.map((item, index) => {
    const match = matches[index];
    if (!match || counts.get(match) !== 1) return item;
    const updated = { ...item };
    if (match.productCode&&!locks.has("productCode")) updated.productCode = match.productCode;
    if (match.title&&!locks.has("title")) {
      updated.title = match.title;
      if (item.title && item.title !== match.title) updated.foxproTitle ??= item.title;
    }
    return updated;
  });
}

async function applyLoads(loads) {
  const groups = new Map();
  for (const load of loads) {
    const loadGroups = new Map();
    for (const row of load.items) {
      const havale = normalizeRef(row?.OrderNumber);
      if (!havale) continue;
      const phone = normalizePhone(row.telephoneGirandeh);
      const key = `${havale}|${phone}`;
      if (!loadGroups.has(key)) {
        loadGroups.set(key, { phone, group: { havale, head: row, rows: [] }, load });
      }
      loadGroups.get(key).group.rows.push(row);
    }
    for (const [key, entry] of loadGroups) groups.set(key, entry);
  }

  const candidates = new Map();
  const havales = [...new Set([...groups.values()].map(({ group }) => group.havale))];
  for (let i = 0; i < havales.length; i += 100) {
    const batch = new Set(havales.slice(i, i + 100));
    const forms = [...batch].flatMap((havale) =>
      [havale, ...["۰۱۲۳۴۵۶۷۸۹", "٠١٢٣٤٥٦٧٨٩"].map((digits) => havale.replace(/\d/g, (digit) => digits[Number(digit)]))]
    );
    const rows = await prisma.parcel.findMany({
      where: { havaleNumber: { in: [...new Set(forms)] } },
      select: {
        id: true, receiverName: true, receiverPhone: true, receiverTel: true, receiverCity: true, receiverAddress: true,
        havaleNumber: true, items: true, content: true, updatedAt: true, manualFields:true,
        invoice: { select: { senderName: true, companyName: true, partnerCompanyId: true, partnerCompany: { select: { name: true } } } },
      },
    });
    for (const row of rows) {
      const havale = normalizeRef(row.havaleNumber);
      if (!batch.has(havale) || !isPakshomaInvoice(row.invoice)) continue;
      if (!candidates.has(havale)) candidates.set(havale, []);
      candidates.get(havale).push(row);
    }
  }

  const stats = { updated: 0, unchanged: 0, unmatched: 0, ambiguous: 0 };
  const matches = [];
  const matchesById = new Map();
  for (const { phone, group, load } of groups.values()) {
    const rows = candidates.get(group.havale) || [];
    if (!rows.length) { stats.unmatched++; continue; }
    const exact = rows.length === 1 ? rows : rows.filter((row) =>
      phone && [row.receiverPhone, row.receiverTel].some((value) => normalizePhone(value) === phone)
    );
    if (exact.length !== 1) { stats.ambiguous++; continue; }
    const parcel = exact[0];
    matches.push({ parcel, group, load });
    matchesById.set(parcel.id, (matchesById.get(parcel.id) || 0) + 1);
  }

  for (const { parcel, group, load } of matches) {
    if (matchesById.get(parcel.id) !== 1) { stats.ambiguous++; continue; }
    const incoming = parcelFromGroup(group, load);
    const previousItems = parseItems(parcel.items) || [];
    const namedItems = incoming.items.map((item, index) => ({
      ...item,
      title: String(group.rows[index].partname ?? "").trim().replace(/\s+/g, " "),
    }));
    const items = previousItems.length ? updatedItems(previousItems, namedItems,require("./manualFields").saved(parcel)) :
      namedItems.map((item) => ({ ...item, title: item.title || parcel.content || "کالا" }));
    const data = {};
    if ((previousItems.length||!require("./manualFields").saved(parcel).has("items")) && JSON.stringify(items) !== JSON.stringify(previousItems)) {
      data.items = stringifyItems(items);
      const titles = items.map((item) => String(item.title || "").trim()).filter(Boolean);
      if (titles.length) data.content = titles.join("، ");
    }
    const fields = {
      receiverName: String(group.head.GirandehName || "").trim(),
      receiverCity: incoming.receiverCity,
      receiverAddress: group.head.NeshaniGirandeh ? incoming.receiverAddress : null,
    };
    for (const [field, value] of Object.entries(fields)) {
      if (value && value !== parcel[field]) data[field] = value;
    }
    require("./manualFields").protect(parcel,data,true);
    if (!Object.keys(data).length) { stats.unchanged++; continue; }
    const result = await prisma.parcel.updateMany({ where: { id: parcel.id, updatedAt: parcel.updatedAt }, data });
    if (result.count) stats.updated++;
    else stats.ambiguous++;
  }
  if (stats.updated) emitTopics(["parcels", "invoices"]);
  return stats;
}

async function fetchBatch(loads, renewLease) {
  const results = [];
  for (let i = 0; i < loads.length; i += 3) {
    await renewLease?.();
    results.push(...await Promise.all(loads.slice(i, i + 3).map(async (load) => {
      try {
        const { raw, ...result } = await fetchLoad(load);
        return { ...load, ...result };
      } catch (error) {
        return { ...load, error: error.message, items: [] };
      }
    })));
  }
  await renewLease?.();
  const sync = await applyLoads(results);
  return { results, sync };
}

function publicSchedule(row) {
  return {
    enabled: row?.enabled || false, loads: (row?.loads || []).map(({ pelak, dateKhoroj }) => ({ pelak, dateKhoroj })), lastRunAt: row?.lastRunAt || null,
    nextRunAt: row?.nextRunAt || null, lastResult: row?.lastResult || null,
  };
}

async function getSchedule() {
  return publicSchedule(await prisma.pakshomaLoadSchedule.findUnique({ where: { id: 1 } }));
}

async function saveSchedule(input) {
  const enabled = input.enabled === true;
  const loads = validateLoads(input.loads, !enabled);
  const update = { enabled, loads, nextRunAt: new Date(), lastResult: null };
  return publicSchedule(await prisma.pakshomaLoadSchedule.upsert({ where: { id: 1 }, update, create: { id: 1, ...update } }));
}

async function runDueSchedule() {
  const now = new Date();
  const row = await prisma.pakshomaLoadSchedule.findUnique({ where: { id: 1 } });
  if (!row?.enabled || row.nextRunAt > now || row.runningUntil > now) return;
  const until = new Date(now.getTime() + INTERVAL_MS);
  const lock = await prisma.pakshomaLoadSchedule.updateMany({
    where: { id: 1, enabled: true, updatedAt: row.updatedAt },
    data: { nextRunAt: until, runningUntil: until, lastRunAt: now },
  });
  if (!lock.count) return;
  let expiresAt = until;
  async function renewLease() {
    if (expiresAt.getTime() - Date.now() > INTERVAL_MS / 2) return;
    const renewed = new Date(Date.now() + INTERVAL_MS);
    const result = await prisma.pakshomaLoadSchedule.updateMany({
      where: { id: 1, lastRunAt: now, runningUntil: expiresAt },
      data: { runningUntil: renewed },
    });
    if (!result.count) throw new Error("Pakshoma schedule lease expired.");
    expiresAt = renewed;
  }
  let lastResult;
  try {
    const loads = validateLoads(row.loads).filter((load) =>
      new Date(`${load.dateKhoroj}T00:00:00+03:30`) <= now
    );
    const { results, sync } = await fetchBatch(loads, renewLease);
    lastResult = { ...sync, requested: results.length, errors: results.filter((r) => r.error).map(({ dateKhoroj, pelak, error }) => ({ dateKhoroj, pelak, error })) };
  } catch (error) {
    console.error("Pakshoma load schedule:", error.message);
    lastResult = { errors: [{ error: "به‌روزرسانی داده‌های پاکشوما ناموفق بود." }] };
  }
  await prisma.pakshomaLoadSchedule.updateMany({
    where: { id: 1, lastRunAt: now, runningUntil: expiresAt, nextRunAt: until, enabled: true },
    data: { runningUntil: null, lastResult },
  });
  await prisma.pakshomaLoadSchedule.updateMany({ where: { id: 1, lastRunAt: now, runningUntil: expiresAt }, data: { runningUntil: null } });
}

module.exports = { applyLoads, validateLoads, fetchBatch, getSchedule, saveSchedule, runDueSchedule };
