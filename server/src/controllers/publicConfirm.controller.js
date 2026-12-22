// صفحه‌ی عمومی «تایید دریافت بار» برای گیرنده (بدون ورود؛ فقط با لینک امضادار پیامک).
//   GET  /api/public/confirm/:code/:sig  ← خلاصه‌ی بار و وضعیت
//   POST /api/public/confirm/:code/:sig  ← «بار به دستم رسید» = مرسوله «تحویل داده شد» می‌شود
const prisma = require("../config/prisma");
const { verifySignature } = require("../utils/confirmLink");
const { stageLabel, finalStage } = require("../utils/stages");
const { parseItems } = require("../utils/parcelItems");
const proof = require("../services/deliveryProof");
const { notifySenderDelivered } = require("../services/sms.service");

const NOT_FOUND = { error: "این لینک معتبر نیست. اگر پیامک را تازه دریافت کرده‌اید، لینک را کامل باز کنید." };

// بار آزمایشی (از «پنل SMS ← تست تایید تحویل»): لینک واقعی و امضادار است ولی هیچ مرسوله‌ای را تغییر نمی‌دهد.
const DEMO = { id: 0, trackingCode: "TEST" };
const demoParcel = () => ({
  ...DEMO, receiverName: "گیرنده‌ی آزمایشی", receiverCity: "تهران", isReturnLoad: false, stage: 3, items: JSON.stringify([{ title: "کالای آزمایشی", quantity: 1 }]),
  content: "", receiverConfirmedAt: null, actualDeliveryDate: null, invoice: { senderName: "فرستنده‌ی آزمایشی" }, demo: true,
});

async function loadParcel(req) {
  if (String(req.params.code) === DEMO.trackingCode) return verifySignature(DEMO, req.params.sig) ? demoParcel() : null;
  const parcel = await prisma.parcel.findUnique({
    where: { trackingCode: String(req.params.code || "") },
    include: { invoice: { select: { senderName: true, companyName: true, partnerCompanyId: true, senderPhone: true, partnerCompany: { select: { name: true } } } } },
  });
  if (!parcel || !verifySignature(parcel, req.params.sig)) return null;
  return parcel;
}

function summarize(parcel) {
  const isReturn = Boolean(parcel.isReturnLoad);
  const last = finalStage(isReturn);
  const items = (parseItems(parcel.items) || [])
    .map((it) => ({ title: String(it.title || "").trim(), quantity: it.quantity ?? null }))
    .filter((it) => it.title);
  return {
    trackingCode: parcel.trackingCode,
    receiverName: parcel.receiverName || "",
    city: parcel.receiverCity || "",
    senderName: parcel.invoice?.senderName || "",
    content: parcel.content || "",
    items,
    stage: parcel.stage,
    stageLabel: stageLabel(parcel.stage, isReturn),
    arrived: parcel.stage >= last - 1,
    delivered: parcel.stage >= last,
    confirmedAt: parcel.receiverConfirmedAt || null,
    deliveredAt: parcel.actualDeliveryDate || null,
    demo: Boolean(parcel.demo),
  };
}

async function getConfirm(req, res) {
  const parcel = await loadParcel(req);
  if (!parcel) return res.status(404).json(NOT_FOUND);
  res.json({ parcel: summarize(parcel) });
}

async function postConfirm(req, res) {
  const parcel = await loadParcel(req);
  if (!parcel) return res.status(404).json(NOT_FOUND);

  if (parcel.demo) return res.json({ parcel: { ...summarize(parcel), delivered: true, confirmedAt: new Date(), demo: true }, already: false });
  const isReturn = Boolean(parcel.isReturnLoad);
  const last = finalStage(isReturn);
  if (parcel.stage >= last) return res.json({ parcel: summarize(parcel), already: true });
  const policy = await proof.policy(prisma,parcel.invoice);
  if (policy.configured || policy.pakshoma) {
    return res.status(409).json({ error: "ثبت تحویل این شرکت باید توسط کارمند طبق روش تعیین‌شده انجام شود." });
  }
  if (parcel.stage < last - 1) {
    return res.status(409).json({ error: "هنوز بار شما به مقصد نرسیده است. بعد از رسیدن بار، پیامک تایید برایتان می‌آید." });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim().slice(0, 64) || null;
  const updated = await prisma.parcel.update({
    where: { id: parcel.id },
    data: {
      stage: last,
      // مرحله «چسبنده» است تا همگام‌سازی بعدی فاکس‌پرو (که هنوز IsTahvil=0 دارد) آن را برنگرداند.
      stageManual: true,
      isSend: true,
      arrivedAtDestination: true,
      isTahvil: true,
      actualDeliveryDate: parcel.actualDeliveryDate || new Date(),
      receiverConfirmedAt: new Date(),
      receiverConfirmedIp: ip,
      history: { create: { stage: last, note: "تایید تحویل توسط خود گیرنده (لینک پیامک)" } },
    },
    include: { invoice: { select: { senderName: true, companyName: true, partnerCompanyId: true, senderPhone: true, partnerCompany: { select: { name: true } } } } },
  });

  // فقط به «فرستنده» خبر می‌دهیم (گیرنده همین الان تایید کرده؛ پیامک مرحله‌ی تحویل برای خودش لازم نیست).
  notifySenderDelivered(prisma, updated, { manual: true }).catch((err) => console.error("📱 پیامک تحویل کامل (فرستنده):", err.message));

  res.json({ parcel: summarize(updated), already: false });
}

module.exports = { getConfirm, postConfirm };
