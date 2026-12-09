const prisma = require("../config/prisma");
const { computeParcelTotal } = require("../utils/pricing");
const { parcelQuantityOf } = require("../utils/invoiceTotals");

// گزارشات (فقط ادمین): امور مشتریان، صورت‌حساب مشتریان، گزارش ویژه.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const trim = (v) => String(v ?? "").trim();
const tehranDay = (d) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(d) : null);

function dateRange(q) {
  const from = ISO.test(q.from || "") ? q.from : "2000-01-01";
  const to = ISO.test(q.to || "") ? q.to : "2999-12-31";
  return { gte: new Date(`${from}T00:00:00+03:30`), lte: new Date(`${to}T23:59:59+03:30`), from, to };
}

const statusOf = (p) => (p.arrivedAtDestination || p.isTahvil ? "ARRIVED" : p.isSend ? "SENT" : "NOT_SENT");
const STATUS_TEXT = { NOT_SENT: "ارسال نشده", SENT: "ارسال شده", ARRIVED: "به مقصد رسیده" };

async function loadParcels(where, q, take = 8000) {
  const r = dateRange(q);
  return prisma.parcel.findMany({
    where: { ...where, invoice: { approvalStatus: "APPROVED", registeredAt: { gte: r.gte, lte: r.lte }, ...(where.invoice || {}) } },
    include: { invoice: { select: { id: true, invoiceNumber: true, senderName: true, registeredAt: true } } },
    orderBy: [{ invoiceId: "asc" }, { id: "asc" }],
    take,
  });
}

const row = (p) => ({
  id: p.id, date: tehranDay(p.invoice.registeredAt), invoiceNumber: p.invoice.invoiceNumber, sender: p.invoice.senderName,
  receiver: p.receiverName, city: p.receiverCity || "", phone: p.receiverPhone || "", receiptNumber: p.receiptNumber || "",
  content: p.content || "", qty: parcelQuantityOf(p), payment: p.paymentMethod, status: statusOf(p),
  carrier: p.carrierName || "", total: computeParcelTotal(p),
});

const fail = (res, err) => {
  console.error("reports:", err);
  res.status(500).json({ error: "خطای سرور در تهیه‌ی گزارش." });
};

// ---------- ۱) گزارش امور مشتریان ----------
async function customerAffairs(req, res) {
  try {
    const q = req.query;
    const statuses = [];
    if (q.notSent === "1") statuses.push("NOT_SENT");
    if (q.sent === "1") statuses.push("SENT");
    if (q.arrived === "1") statuses.push("ARRIVED");
    const where = {};
    if (trim(q.receiver)) where.receiverName = { contains: trim(q.receiver) };
    if (trim(q.city)) where.receiverCity = { contains: trim(q.city) };
    if (trim(q.phone)) where.receiverPhone = { contains: trim(q.phone) };
    if (trim(q.sender)) where.invoice = { senderName: { contains: trim(q.sender) } };
    const rf = trim(q.receiptFrom) === "" ? null : Number(q.receiptFrom);
    const rt = trim(q.receiptTo) === "" ? null : Number(q.receiptTo);
    let rows = (await loadParcels(where, q)).map(row);
    if (statuses.length) rows = rows.filter((r) => statuses.includes(r.status));
    if (rf !== null || rt !== null) {
      rows = rows.filter((r) => {
        const n = Number(r.receiptNumber);
        if (!Number.isFinite(n) || r.receiptNumber === "") return false;
        return (rf === null || n >= rf) && (rt === null || n <= rt);
      });
    }
    res.json({
      rows,
      totals: { count: rows.length, qty: rows.reduce((s, r) => s + r.qty, 0), amount: rows.reduce((s, r) => s + r.total, 0) },
      statusText: STATUS_TEXT,
    });
  } catch (err) { fail(res, err); }
}

// ---------- ۲) صورت‌حساب مشتریان ----------
const freightFilter = (f) => (f === "PREPAID" || f === "POSTPAID" ? { paymentMethod: f } : {});

async function statement(req, res) {
  try {
    const q = req.query;
    const sender = trim(q.sender);
    if (!sender) return res.status(400).json({ error: "نام شرکت (فرستنده) را وارد کنید." });
    const parcels = await loadParcels({ ...freightFilter(q.freight), invoice: { senderName: { contains: sender } } }, q);
    const byInvoice = new Map();
    for (const p of parcels) {
      const r = row(p);
      if (!byInvoice.has(p.invoiceId)) byInvoice.set(p.invoiceId, { invoiceNumber: r.invoiceNumber, date: r.date, sender: r.sender, rows: [], total: 0 });
      const inv = byInvoice.get(p.invoiceId);
      inv.rows.push(r); inv.total += r.total;
    }
    const invoices = [...byInvoice.values()];
    const all = invoices.flatMap((i) => i.rows);
    res.json({
      invoices,
      totals: {
        invoices: invoices.length, parcels: all.length, qty: all.reduce((s, r) => s + r.qty, 0),
        prepaid: all.filter((r) => r.payment === "PREPAID").reduce((s, r) => s + r.total, 0),
        postpaid: all.filter((r) => r.payment === "POSTPAID").reduce((s, r) => s + r.total, 0),
        amount: all.reduce((s, r) => s + r.total, 0),
      },
    });
  } catch (err) { fail(res, err); }
}

function groupSummary(rows, keyOf, label) {
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r) || label;
    const g = m.get(k) || { name: k, invoices: new Set(), parcels: 0, qty: 0, prepaid: 0, postpaid: 0, amount: 0 };
    g.invoices.add(r.invoiceNumber); g.parcels += 1; g.qty += r.qty; g.amount += r.total;
    if (r.payment === "PREPAID") g.prepaid += r.total; else g.postpaid += r.total;
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({ ...g, invoices: g.invoices.size })).sort((a, b) => b.amount - a.amount);
}
const sumOf = (list) => list.reduce((t, g) => ({ invoices: t.invoices + g.invoices, parcels: t.parcels + g.parcels, qty: t.qty + g.qty, prepaid: t.prepaid + g.prepaid, postpaid: t.postpaid + g.postpaid, amount: t.amount + g.amount }), { invoices: 0, parcels: 0, qty: 0, prepaid: 0, postpaid: 0, amount: 0 });

// «سرجمع فاکتورهای کل»: خلاصه‌ی همه‌ی فرستنده‌ها در بازه
async function statementTotals(req, res) {
  try {
    const rows = (await loadParcels(freightFilter(req.query.freight), req.query)).map(row);
    const groups = groupSummary(rows, (r) => r.sender, "نامشخص");
    res.json({ groups, totals: sumOf(groups) });
  } catch (err) { fail(res, err); }
}

// ---------- ۳) گزارش ویژه ----------
async function special(req, res) {
  try {
    const type = req.query.type;
    if (!["sender", "carrier", "city"].includes(type)) return res.status(400).json({ error: "نوع گزارش نامعتبر است." });
    const rows = (await loadParcels({}, req.query)).map(row);
    const groups = type === "sender" ? groupSummary(rows, (r) => r.sender, "نامشخص")
      : type === "carrier" ? groupSummary(rows, (r) => r.carrier, "بدون باربری")
      : groupSummary(rows, (r) => r.city, "بدون شهر");
    const totals = sumOf(groups);
    res.json({ type, groups: groups.map((g) => ({ ...g, share: totals.amount ? (g.amount / totals.amount) * 100 : 0 })), totals });
  } catch (err) { fail(res, err); }
}

module.exports = { customerAffairs, statement, statementTotals, special };
