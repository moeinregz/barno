// پنل ادمین/کارمند برای «کد تحویل». تایید کد را وب‌سرویس پاکشوما خودکار انجام می‌دهد (services/deliveryCode.service.js)،
// پس این‌جا فقط ثبت کد، دیدن نتیجه، «ارسال مجدد» و (ادمین) «باز کردن مجدد» هست.
const prisma = require("../config/prisma");
const svc = require("../services/deliveryCode.service");
const { normalizeRef } = require("../utils/refs");

const { INCLUDE } = svc;
const ENABLED_PARTNER = { approvalStatus: "APPROVED", partnerCompany: { deliveryCodeEnabled: true } };

function handle(res, err) {
  if (err.status) return res.status(err.status).json({ error: err.message });
  throw err;
}

// مرسوله را با شماره حواله/کد رهگیری/شماره رسید پیدا می‌کند تا قبل از ثبت کد، گیرنده دیده شود.
async function lookup(req, res) {
  const parcels = await svc.findParcelsByRef(req.query.ref);
  res.json({ items: parcels.map((p) => svc.serialize(p)) });
}

async function submit(req, res) {
  try {
    const parcelId = Number(req.body.parcelId);
    let parcel = parcelId ? await prisma.parcel.findUnique({ where: { id: parcelId }, include: INCLUDE }) : null;
    if (!parcel && req.body.ref) {
      const found = await svc.findParcelsByRef(req.body.ref);
      if (found.length > 1) {
        return res.status(409).json({ error: "چند مرسوله با این شماره پیدا شد؛ یکی را انتخاب کنید.", items: found.map((p) => svc.serialize(p)) });
      }
      parcel = found[0] || null;
    }
    if (!parcel) return res.status(404).json({ error: "مرسوله‌ای با این شماره پیدا نشد (یا کد تحویل برای شرکت آن فعال نیست)." });
    if (!parcel.invoice?.partnerCompany || parcel.invoice.approvalStatus !== "APPROVED") {
      return res.status(400).json({ error: "برای این مرسوله کد تحویل فعال نیست." });
    }
    const company = await prisma.partnerCompany.findUnique({ where: { id: parcel.invoice.partnerCompany.id }, select: { deliveryCodeEnabled: true } });
    if (!company?.deliveryCodeEnabled) return res.status(400).json({ error: "کد تحویل برای شرکت این مرسوله فعال نیست." });

    const updated = await svc.submitCode(parcel, req.body.code, req.user.name);
    res.json({ item: svc.serialize({ ...parcel, ...updated, invoice: parcel.invoice }) });
  } catch (err) {
    return handle(res, err);
  }
}

async function list(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 30, 100);
  const { status: st, search } = req.query;

  const where = { AND: [{ invoice: ENABLED_PARTNER }] };
  // پیش‌فرض: فقط مرسوله‌هایی که کدی برایشان ثبت شده
  if (st && st !== "ALL") where.AND.push({ deliveryCodeStatus: st });
  else if (!st) where.AND.push({ deliveryCodeStatus: { not: "NONE" } });
  if (search) {
    const s = normalizeRef(search);
    where.AND.push({
      OR: [
        { havaleNumber: { contains: s } }, { trackingCode: { contains: s } }, { receiptNumber: { contains: s } },
        { receiverName: { contains: s } }, { receiverPhone: { contains: s } },
      ],
    });
  }

  const [items, total] = await Promise.all([
    prisma.parcel.findMany({
      where, include: INCLUDE,
      orderBy: [{ deliveryCodeAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize, take: pageSize,
    }),
    prisma.parcel.count({ where }),
  ]);
  res.json({ items: items.map((p) => svc.serialize(p)), total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
}

async function loadParcel(req, res) {
  const parcel = await prisma.parcel.findUnique({ where: { id: Number(req.params.parcelId) }, include: INCLUDE });
  if (!parcel) { res.status(404).json({ error: "مرسوله پیدا نشد." }); return null; }
  return parcel;
}

// ارسال مجدد کدِ یک مرسوله به پاکشوما
async function resend(req, res) {
  try {
    const parcel = await loadParcel(req, res);
    if (!parcel) return;
    const updated = await svc.recheckCode(parcel, req.user.name);
    res.json({ item: svc.serialize({ ...parcel, ...updated, invoice: parcel.invoice }) });
  } catch (err) {
    return handle(res, err);
  }
}

// ارسال مجدد همه‌ی کدهایی که هنوز پاسخ پاکشوما را نگرفته‌اند (هر بار حداکثر ۲۰ مورد)
async function resendPending(req, res) {
  const where = { deliveryCode: { not: null }, deliveryCodeStatus: "SUBMITTED", invoice: ENABLED_PARTNER };
  const parcels = await prisma.parcel.findMany({ where, include: INCLUDE, orderBy: { deliveryCodeAt: "asc" }, take: 20 });
  const out = { checked: 0, confirmed: 0, rejected: 0, stillPending: 0 };
  for (const p of parcels) {
    try {
      const u = await svc.recheckCode(p, req.user.name);
      out.checked += 1;
      if (u.deliveryCodeStatus === "CONFIRMED") out.confirmed += 1;
      else if (u.deliveryCodeStatus === "REJECTED") out.rejected += 1;
      else out.stillPending += 1;
    } catch {
      out.stillPending += 1;
    }
  }
  out.remaining = await prisma.parcel.count({ where });
  res.json(out);
}

// فقط ادمین: کد پاک و ثبت دوباره باز می‌شود
async function reopen(req, res) {
  try {
    const parcel = await loadParcel(req, res);
    if (!parcel) return;
    const updated = await svc.reopenCode(parcel, req.user.name);
    res.json({ item: svc.serialize({ ...parcel, ...updated, invoice: parcel.invoice }) });
  } catch (err) {
    return handle(res, err);
  }
}

module.exports = { lookup, submit, list, resend, resendPending, reopen };
