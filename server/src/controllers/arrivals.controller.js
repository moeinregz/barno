const { receiptRangeFilter } = require("../utils/shipmentFilters");
// «وضعیت رسیدن محموله به مقصد» (معادل فرم فاکس‌پرو): فهرست گیرنده‌هایی که ارسال شده‌اند و رسیدنشان به مقصد،
// با فیلترهای همان فرم، «روز از ارسال» و هشدار تاخیر نسبت به «حداکثر زمان رسیدن» هر شهر (اطلاعات پایه ← شهرها)،
// و ثبت گروهیِ «رسید به مقصد». تیک زدن همان منطق CRM/ERM را دارد (applyFlags).
const prisma = require("../config/prisma");
const { applyFlags, buildWhere, rowOf } = require("./crm.controller");

const trim = (v) => String(v ?? "").trim();
const tri = (v) => (v === "1" || v === "true" ? true : v === "0" || v === "false" ? false : null);
const norm = (s) => String(s ?? "").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim();
const DAY = 86400000;

async function cityMaxDays() {
  const rows = await prisma.baseCity.findMany({ select: { name: true, maxDays: true } });
  const full = new Map();
  const short = new Map();
  for (const c of rows) {
    if (c.maxDays == null) continue;
    const n = norm(c.name);
    full.set(n, c.maxDays);
    const head = n.split(" - ")[0];
    short.set(head, short.has(head) ? null : c.maxDays); // اگر چند شهر هم‌نام بودند، حدس نمی‌زنیم
  }
  return (city) => {
    const n = norm(city);
    if (!n) return null;
    if (full.has(n)) return full.get(n);
    const head = n.split(" - ")[0];
    return short.get(head) ?? null;
  };
}

function extend(row, p, maxDaysOf, now) {
  const days = p.dispatchDate ? Math.max(Math.floor((now - new Date(p.dispatchDate).getTime()) / DAY), 0) : null;
  const maxDays = maxDaysOf(p.receiverCity || p.destinationHub);
  const waiting = p.isSend && !p.arrivedAtDestination;
  const lateDays = waiting && days != null && maxDays != null && days > maxDays ? days - maxDays : 0;
  return {
    ...row,
    bijakNumber: p.bijakNumber || "", carrierName: p.carrierName || "", havaleNumber: p.havaleNumber || "",
    issueResolved: p.issueResolved, issueDescription: p.issueDescription || "",
    daysSinceDispatch: days, maxDays, lateDays, waiting,
  };
}

function whereOf(q) {
  const where = buildWhere(q);
  const hi = tri(q.hasIssue);
  if (hi !== null) where.AND.push({ hasIssue: hi });
  const ir = tri(q.issueResolved);
  if (ir !== null) where.AND.push({ issueResolved: ir, hasIssue: true });
  if (trim(q.bijak)) where.AND.push({ OR: [{ bijakNumber: { contains: trim(q.bijak) } }, { receiptNumber: { contains: trim(q.bijak) } }] });
  return where;
}

async function list(req, res) {
  try {
    const q = req.query;
    const page = Math.max(Number(q.page) || 1, 1);
    const pageSize = Math.min(Number(q.pageSize) || 50, 200);
    const now = Date.now();
    const maxDaysOf = await cityMaxDays();
    const include = { invoice: { select: { invoiceNumber: true, senderName: true, registeredAt: true } } };
    const receiptRange = await receiptRangeFilter(prisma, q);
    const where = whereOf(q);
    where.AND.push(...receiptRange);
    const onlyLate = q.late === "1";

    let rows; let total;
    if (onlyLate) {
      where.AND.push({ isSend: true, arrivedAtDestination: false });
      const all = await prisma.parcel.findMany({ where, include, orderBy: [{ dispatchDate: "asc" }, { id: "asc" }], take: 8000 });
      const ext = all.map((p) => extend(rowOf(p), p, maxDaysOf, now)).filter((r) => r.lateDays > 0).sort((a, b) => b.lateDays - a.lateDays);
      total = ext.length;
      rows = ext.slice((page - 1) * pageSize, page * pageSize);
    } else {
      const orderBy = q.sort === "latest" ? [{ dispatchDate: "desc" }, { id: "desc" }] : [{ dispatchDate: "asc" }, { id: "asc" }];
      const [parcels, count] = await Promise.all([
        prisma.parcel.findMany({ where, include, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
        prisma.parcel.count({ where }),
      ]);
      total = count;
      rows = parcels.map((p) => extend(rowOf(p), p, maxDaysOf, now));
    }

    // شمارنده‌ها: با همان فیلترها ولی بدون فیلتر وضعیت (ارسال/رسیده/تحویل)
    const base = { ...q, sent: undefined, arrived: undefined, delivered: undefined };
    const wb = whereOf(base);
    wb.AND.push(...receiptRange);
    const [sent, waiting, arrived, delivered, waitingRows] = await Promise.all([
      prisma.parcel.count({ where: { AND: [...wb.AND, { isSend: true }] } }),
      prisma.parcel.count({ where: { AND: [...wb.AND, { isSend: true, arrivedAtDestination: false }] } }),
      prisma.parcel.count({ where: { AND: [...wb.AND, { arrivedAtDestination: true }] } }),
      prisma.parcel.count({ where: { AND: [...wb.AND, { isTahvil: true }] } }),
      prisma.parcel.findMany({ where: { AND: [...wb.AND, { isSend: true, arrivedAtDestination: false }] }, select: { dispatchDate: true, receiverCity: true, destinationHub: true }, take: 8000 }),
    ]);
    const late = waitingRows.filter((p) => {
      const m = maxDaysOf(p.receiverCity || p.destinationHub);
      return p.dispatchDate && m != null && Math.floor((now - new Date(p.dispatchDate).getTime()) / DAY) > m;
    }).length;

    res.json({ rows, total, page, pageSize, summary: { sent, waiting, arrived, delivered, late } });
  } catch (err) {
    console.error("arrivals list:", err);
    res.status(500).json({ error: "خطای سرور در وضعیت رسیدن به مقصد." });
  }
}

// ثبت گروهیِ «رسید به مقصد» (یا برداشتن آن). مرسوله‌های فاکس‌پرو قفل‌اند مگر ادمین عمداً باز کند.
async function bulkMark(req, res) {
  try {
    const b = req.body || {};
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) return res.status(400).json({ error: "هیچ گیرنده‌ای انتخاب نشده است." });
    if (ids.length > 300) return res.status(400).json({ error: "در هر بار حداکثر ۳۰۰ گیرنده." });
    const arrived = b.arrived !== false;
    const out = { done: 0, locked: 0, failed: 0 };
    for (const id of ids) {
      try {
        const r = await applyFlags(id, { arrivedAtDestination: arrived, arrivedDate: b.arrivedDate, sendSms: b.sendSms !== false, allowFoxpro: b.allowFoxpro === true }, req.user);
        if (r.status === 200) out.done += 1;
        else if (r.status === 409) out.locked += 1;
        else out.failed += 1;
      } catch (e) { console.error("arrivals mark:", e.message); out.failed += 1; }
    }
    res.json(out);
  } catch (err) {
    console.error("arrivals bulk:", err);
    res.status(500).json({ error: "خطای سرور." });
  }
}

module.exports = { list, bulkMark };
