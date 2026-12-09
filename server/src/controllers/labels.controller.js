// چاپ برچسب: هر گیرنده فقط یک‌بار (با هر اکانتی) برچسبش چاپ می‌شود؛ فقط ادمین می‌تواند دوباره چاپ کند.
const prisma = require("../config/prisma");

// برای هر شناسه، «ادعای چاپ» می‌کند: غیرادمین فقط اگر هنوز چاپ نشده باشد (اتمی: updateMany با شرط labelPrintedAt=null).
async function claimLabels(ids, user) {
  const isAdmin = user?.role === "ADMIN";
  const by = String(user?.name || user?.phone || user?.id || "").slice(0, 100) || null;
  const allowed = []; const blocked = [];
  for (const id of ids) {
    const where = isAdmin ? { id } : { id, labelPrintedAt: null };
    const { count } = await prisma.parcel.updateMany({
      where,
      data: { labelPrintedAt: new Date(), labelPrintCount: { increment: 1 }, labelPrintedBy: by },
    });
    (count ? allowed : blocked).push(id);
  }
  return { allowed, blocked };
}

// POST /invoices/:id/labels/claim  — پیش از چاپ صدا زده می‌شود؛ فقط شناسه‌های مجاز برگردانده می‌شود.
async function claimInvoiceLabels(req, res) {
  const invoice = await prisma.invoice.findUnique({ where: { id: Number(req.params.id) }, include: { parcels: { select: { id: true } } } });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });
  if (req.user.role === "COMPANY" && invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "این فاکتور مربوط به شرکت شما نیست." });
  }
  const valid = new Set(invoice.parcels.map((p) => p.id));
  const ids = (Array.isArray(req.body?.parcelIds) ? req.body.parcelIds : [...valid]).map(Number).filter((id) => valid.has(id));
  const { allowed, blocked } = await claimLabels(ids, req.user);
  res.json({ allowed, blocked });
}

module.exports = { claimLabels, claimInvoiceLabels };
