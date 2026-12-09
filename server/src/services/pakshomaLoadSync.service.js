const prisma = require("../config/prisma");
const { emitTopics } = require("../realtime");
const { normalizeRef } = require("../utils/refs");
const { parseItems, stringifyItems } = require("../utils/parcelItems");
const { isPakshomaInvoice } = require("../utils/pakshomaInvoice");
const { fetchLoad, groupByHavale, parcelFromGroup } = require("./pakshomaLoad.service");

const INTERVAL_MS = 10 * 60 * 1000;
const LIMIT = 10;

function normalizePhone(value) {
  const digits = String(normalizeRef(value) || "").replace(/\D/g, "");
  const phone = digits.replace(/^(?:0098|98|0)(?=\d{10}$)/, "");
  return /^\d{10}$/.test(phone) ? phone : "";
}

function validateLoads(input, allowEmpty = false) {
  if (!Array.isArray(input) || (!input.length && !allowEmpty) || input.length > LIMIT) {
    throw Object.assign(new Error("حداکثر ۱۰ ترکیب پلاک و تاریخ خروج وارد کنید."), { status: 400 });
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
    const exitTime = String(row.exitTime || "").trim();
    if (exitTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(exitTime)) {
      throw Object.assign(new Error("ساعت خروج باید به شکل ۱۴:۳۰ باشد."), { status: 400 });
    }
    unique.set(`${dateKhoroj}|${pelak}`, { pelak, dateKhoroj, exitTime });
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

function updatedItems(existing, incoming) {
  const matches = existing.map((item) => matchingItem(item, incoming));
  if (existing.length === 1 && incoming.length === 1) matches[0] = incoming[0];
  const counts = new Map();
  for (const match of matches) counts.set(match, (counts.get(match) || 0) + 1);
  return existing.map((item, index) => {
    const match = matches[index];
    if (!match || counts.get(match) !== 1) return item;
    const updated = { ...item };
    if (match.productCode) updated.productCode = match.productCode;
    if (match.title) {
      updated.title = match.title;
      if (item.title && item.title !== match.title) updated.foxproTitle ??= item.title;
    }
    return updated;
  });
}

async function applyLoads(loads) {
  const groups = new Map();
  for (const load of loads) {
    const byPhone = new Map();
    for (const row of load.items) {
      const phone = normalizePhone(row?.telephoneGirandeh);
      if (!phone) continue;
      if (!byPhone.has(phone)) byPhone.set(phone, []);
      byPhone.get(phone).push(row);
    }
    for (const [phone, items] of byPhone) {
      for (const group of groupByHavale(items)) groups.set(`${phone}|${group.havale}`, { phone, group, load });
    }
  }
  const candidates = new Map();
  const phones = [...new Set([...groups.values()].map(({ phone }) => phone))];
  for (let i = 0; i < phones.length; i += 100) {
    const batch = new Set(phones.slice(i, i + 100));
    const matches = [];
    for (const phone of batch) {
      const ending = phone.slice(-4);
      const forms = [ending, ...["۰۱۲۳۴۵۶۷۸۹", "٠١٢٣٤٥٦٧٨٩"].map((digits) => [...ending].map((d) => digits[Number(d)]).join(""))];
      for (const form of forms) {
        const match = { contains: form };
        matches.push({ receiverPhone: match }, { receiverTel: match });
      }
    }
    const rows = await prisma.parcel.findMany({
      where: { OR: matches },
      select: {
        id: true, receiverName: true, receiverPhone: true, receiverTel: true, receiverCity: true, receiverAddress: true,
        havaleNumber: true, items: true, content: true, updatedAt: true,
        invoice: { select: { senderName: true, companyName: true, partnerCompanyId: true, partnerCompany: { select: { name: true } } } },
      },
    });
    for (const row of rows) {
      if (!isPakshomaInvoice(row.invoice)) continue;
      for (const phone of new Set([normalizePhone(row.receiverPhone), normalizePhone(row.receiverTel)])) {
        if (!batch.has(phone)) continue;
        if (!candidates.has(phone)) candidates.set(phone, []);
        candidates.get(phone).push(row);
      }
    }
  }

  const touched = new Set();
  const stats = { updated: 0, unchanged: 0, unmatched: 0, ambiguous: 0 };
  for (const { phone, group, load } of groups.values()) {
    const rows = candidates.get(phone) || [];
    if (!rows.length) { stats.unmatched++; continue; }
    const exact = rows.filter((row) => sameValue(row.havaleNumber, group.havale));
    const parcel = exact.length === 1 ? exact[0] : null;
    if (!parcel || touched.has(parcel.id)) { stats.ambiguous++; continue; }
    touched.add(parcel.id);
    const incoming = parcelFromGroup(group, load);
    const previousItems = parseItems(parcel.items) || [];
    const namedItems = incoming.items.map((item, index) => ({
      ...item,
      title: String(group.rows[index].partname ?? "").trim().replace(/\s+/g, " "),
    }));
    const items = previousItems.length ? updatedItems(previousItems, namedItems) :
      namedItems.map((item) => ({ ...item, title: item.title || parcel.content || "کالا" }));
    const data = {};
    if (JSON.stringify(items) !== JSON.stringify(previousItems)) {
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
    if (!Object.keys(data).length) { stats.unchanged++; continue; }
    const result = await prisma.parcel.updateMany({ where: { id: parcel.id, updatedAt: parcel.updatedAt }, data });
    if (result.count) stats.updated++;
    else stats.ambiguous++;
  }
  if (stats.updated) emitTopics(["parcels", "invoices"]);
  return stats;
}

async function fetchBatch(loads) {
  const results = [];
  for (let i = 0; i < loads.length; i += 3) {
    results.push(...await Promise.all(loads.slice(i, i + 3).map(async (load) => {
      try {
        const { raw, ...result } = await fetchLoad(load);
        return { ...load, ...result };
      } catch (error) {
        return { ...load, error: error.message, items: [] };
      }
    })));
  }
  const sync = await applyLoads(results);
  return { results, sync };
}

function publicSchedule(row) {
  return {
    enabled: row?.enabled || false, loads: row?.loads || [], lastRunAt: row?.lastRunAt || null,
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
  let lastResult;
  try {
    const loads = validateLoads(row.loads).filter((load) =>
      new Date(`${load.dateKhoroj}T${load.exitTime || "00:00"}:00+03:30`) <= now
    );
    const { results, sync } = await fetchBatch(loads);
    lastResult = { ...sync, requested: results.length, errors: results.filter((r) => r.error).map(({ dateKhoroj, pelak, error }) => ({ dateKhoroj, pelak, error })) };
  } catch (error) {
    console.error("Pakshoma load schedule:", error.message);
    lastResult = { errors: [{ error: "به‌روزرسانی داده‌های پاکشوما ناموفق بود." }] };
  }
  await prisma.pakshomaLoadSchedule.updateMany({
    where: { id: 1, runningUntil: until, nextRunAt: until, enabled: true },
    data: { runningUntil: null, lastResult },
  });
  await prisma.pakshomaLoadSchedule.updateMany({ where: { id: 1, runningUntil: until }, data: { runningUntil: null } });
}

module.exports = { applyLoads, validateLoads, fetchBatch, getSchedule, saveSchedule, runDueSchedule };
