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
    deniedAt: parcel.receiverDeniedAt || null,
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

  // Older SMS clients sent an empty POST for a positive response.
  const received=req.body?.received===undefined?true:req.body.received;
  if(typeof received!=="boolean")return res.status(400).json({error:"پاسخ معتبر نیست."});
  const last=finalStage(Boolean(parcel.isReturnLoad));
  if(parcel.receiverConfirmedAt||(!received&&parcel.receiverDeniedAt))
    return res.json({parcel:summarize(parcel),already:true});
  if(parcel.isReturnLoad&&parcel.stage<last)return res.status(409).json({error:"تحویل برگشتی به فرستنده توسط کارمند ثبت می‌شود."});
  if(parcel.stage<last-1)
    return res.status(409).json({error:"هنوز رسیدن بار به مقصد ثبت نشده است."});
  const now=new Date();
  if(parcel.demo)return res.json({parcel:{...summarize(parcel),...(received?{confirmedAt:now,delivered:true}:{deniedAt:now})},already:false});

  // Confirmation is independent of staff proof. Never replace a staff delivery
  // date or bypass a required code or uploaded receipt.
  let advance=false;
  if(received&&parcel.stage<last){
    const policy=await proof.policy(prisma,parcel.invoice);
    advance=!policy.configured&&!policy.pakshoma;
  }
  const note=received?"تأیید دریافت بار توسط گیرنده از لینک پیامک":"گیرنده از لینک پیامک اعلام کرد که بار به دستش نرسیده است.";
  const data=received?{
    receiverConfirmedAt:now,
    receiverConfirmedIp:String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"").split(",")[0].trim().slice(0,64)||null,
    ...(advance?{stage:last,stageManual:true,isSend:true,arrivedAtDestination:true,isTahvil:true,
      actualDeliveryDate:parcel.actualDeliveryDate||now}:{})
  }:{
    receiverDeniedAt:now,hasIssue:true,issueResolved:false,
    issues:{create:{text:note}}
  };
  data.history={create:{stage:advance?last:parcel.stage,note}};
  let updated;
  try{
    updated=await prisma.parcel.update({
      where:{id:parcel.id,updatedAt:parcel.updatedAt,receiverConfirmedAt:null,...(!received?{receiverDeniedAt:null}:{})},
      data,include:{invoice:{select:{senderName:true,companyName:true,partnerCompanyId:true,senderPhone:true}}}
    });
  }catch(e){
    if(e.code!=="P2025")throw e;
    const latest=await loadParcel(req);
    if(latest&&(latest.receiverConfirmedAt||(!received&&latest.receiverDeniedAt)))
      return res.json({parcel:summarize(latest),already:true});
    return res.status(409).json({error:"وضعیت بار تغییر کرد. صفحه را تازه کنید و دوباره پاسخ دهید."});
  }
  if(advance)notifySenderDelivered(prisma,updated,{manual:true}).catch(err=>console.error("پیامک تحویل",err.message));

  res.json({ parcel: summarize(updated), already: false });
}

module.exports = { getConfirm, postConfirm };
