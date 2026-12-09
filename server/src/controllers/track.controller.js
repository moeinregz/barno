const prisma = require("../config/prisma");
const { stageLabel, stageCountFor, stageList } = require("../utils/stages");

async function trackShipment(req, res) {
  const code = req.params.code.trim().toUpperCase();

  const include = { history: { orderBy: { changedAt: "asc" } }, invoice: true };
  let parcel = await prisma.parcel.findUnique({ where: { trackingCode: code }, include });
  // شماره حواله هم به‌عنوان کد پیگیری پذیرفته می‌شود (مثلاً پاکشوما). اگر چند مرسوله
  // یک شماره حواله داشتند، جدیدترین فاکتورِ تاییدشده نشان داده می‌شود.
  if (!parcel) {
    parcel = await prisma.parcel.findFirst({
      where: { havaleNumber: req.params.code.trim(), invoice: { approvalStatus: "APPROVED" } },
      include,
      orderBy: { createdAt: "desc" },
    });
  }

  if (!parcel) {
    return res.status(404).json({ error: "کد رهگیری یافت نشد. لطفاً کد را بررسی کنید." });
  }

  // A pending/rejected invoice hasn't been confirmed by the admin yet, so
  // its parcels aren't "real" shipments for tracking purposes.
  if (parcel.invoice.approvalStatus !== "APPROVED") {
    return res.status(404).json({ error: "کد رهگیری یافت نشد. لطفاً کد را بررسی کنید." });
  }

  res.json({
    trackingCode: parcel.trackingCode,
    senderName: parcel.invoice.senderName,
    senderCity: parcel.invoice.senderCity,
    receiverName: parcel.receiverName,
    receiverCity: parcel.receiverCity,
    registeredAt: parcel.invoice.registeredAt,
    promisedDeliveryDate: parcel.promisedDeliveryDate,
    actualDeliveryDate: parcel.actualDeliveryDate,
    stage: parcel.stage,
    isReturnLoad: Boolean(parcel.isReturnLoad),
    stageLabel: stageLabel(parcel.stage, parcel.isReturnLoad),
    stageCount: stageCountFor(parcel.isReturnLoad),
    stages: stageList(parcel.isReturnLoad),
    // Missing/damaged goods - shown in red on the customer tracking page too.
    hasIssue: parcel.hasIssue,
    issueDescription: parcel.hasIssue ? parcel.issueDescription : null,
    issuePhotoUrl: parcel.hasIssue ? parcel.issuePhotoUrl : null,
    history: parcel.history.map((h) => ({
      stage: h.stage,
      stageLabel: stageLabel(h.stage, parcel.isReturnLoad),
      note: h.note,
      changedAt: h.changedAt,
    })),
  });
}

module.exports = { trackShipment };
