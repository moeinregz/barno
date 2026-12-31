const payments = require("../services/receiverPayments");
// «اطلاعات تماس‌های گرفته‌شده» روی هر گیرنده (معادل فرم CRM/ERM در فاکس‌پرو): تماس‌ها، اشکال‌ها، علت و مقصر و مبلغ خسارت.
const prisma = require("../config/prisma");
const { accountChoices, reference, syncDamage } = require("../services/damageAccounting.service");
const { toEnglishDigits } = require("../utils/refs");

const RESULTS = ["ANSWERED", "NO_ANSWER", "NO_ANSWER_2", "NOT_RECEIVED", "WRONG_NUMBER"];
const PARTIES = ["RECEIVER", "UNLOADER"];
const CAUSES = ["DAMAGED", "WRONG_SEND", "REGISTRATION", "DELAY", "NO_UNLOAD_RESPONSE", "EXTRA_PAYMENT", "RETURN_TEHRAN", "MISSING_GOODS", "MISC"];
const BLAMES = ["SENDER", "CARRIER", "UNLOADER", "BARNO"];

const json = (v) => { try { return v ? JSON.parse(v) : []; } catch { return []; } };
const pid = (req) => Number(req.params.parcelId);
const ok = (res, data) => res.json(data);
const fail = (res, err) => { console.error("parcelCalls:", err.message); res.status(500).json({ error: "خطا در ثبت اطلاعات تماس." }); };

async function overview(parcelId) {
  const parcel = await prisma.parcel.findUnique({
    where: { id: parcelId },
    select: {
      isReturnLoad:true, returnKind:true, returnDetail:true, id: true, crmResponse: true, trackingCode: true, receiverName: true, receiverPhone: true, receiverCity: true, carrierName: true, destinationHub: true, unloadingWarehouseId:true,notes:true, hasIssue: true, issueCauses: true, issueBlames: true, damageAmount: true, issueResolved: true,
      calls: { orderBy: { callDate: "desc" } }, issues: { orderBy: { issueDate: "desc" } },
    },
  });
  if (!parcel) return null;
  const [extraPayment, accounts, posted] = await Promise.all([
    payments.balance(prisma, parcelId),
    accountChoices(prisma, parcel, ["CARRIER", "UNLOADER"]),
    prisma.baseLedgerEntry.findMany({ where: { entryType: "DAMAGE", receiptNo: reference(parcel.id) }, select: { kind: true, partyKey: true } }),
  ]);
  const damageAccounts = Object.fromEntries(posted.map((entry) => [entry.kind === "CARRIER" ? "CARRIER" : "UNLOADER", entry.partyKey]));
  return {
    parcel: { isReturnLoad:parcel.isReturnLoad, returnKind:parcel.returnKind, returnDetail:parcel.returnDetail, id: parcel.id, crmResponse: parcel.crmResponse, trackingCode: parcel.trackingCode, receiverName: parcel.receiverName, receiverPhone: parcel.receiverPhone, receiverCity: parcel.receiverCity },
    calls: parcel.calls, issues: parcel.issues,
    info: { canResolve:!!parcel.notes?.trim(),extraPayment, causes: json(parcel.issueCauses), blames: json(parcel.issueBlames), damageAmount: parcel.damageAmount, resolved: parcel.issueResolved, problem: parcel.hasIssue, accounts, damageAccounts },
  };
}

async function get(req, res) {
  try {
    const data = await overview(pid(req));
    if (!data) return res.status(404).json({ error: "مرسوله پیدا نشد." });
    ok(res, data);
  } catch (err) { fail(res, err); }
}

async function addCall(req, res) {
  try {
    const b = req.body || {};
    const text = String(b.text || "").trim();
    if (!text) return res.status(400).json({ error: "متن تماس را بنویسید." });
    const result = RESULTS.includes(b.result) ? b.result : "ANSWERED";
    const flags = result === "ANSWERED" ? { delivered: Boolean(b.delivered), hasReturn: Boolean(b.hasReturn), hasRefund: Boolean(b.hasRefund) } : { delivered: false, hasReturn: false, hasRefund: false };
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const call = await prisma.$transaction(async (db) => {
      if(flags.hasRefund||flags.hasReturn){
        const updated=await db.parcel.updateMany({where:{id:pid(req),isReturnLoad:false},data:{
          isReturnLoad:true,returnKind:flags.hasRefund?"RETURN":null,stage:1,stageManual:true,receivedFromReceiver:false,
          isSend:false,arrivedAtDestination:false,isTahvil:false,dispatchDate:null,arrivedDate:null,actualDeliveryDate:null,receiverConfirmedAt:null,receiverDeniedAt:null,
          returnWarehouseAt:null,returnSentAt:null,returnDriver:null,returnMode:null,returnSenderDriver:null,returnSenderMode:null}});
        if(updated.count)await db.parcelStatusHistory.create({data:{parcelId:pid(req),stage:1,note:flags.hasRefund?"ثبت مرجوعی از تماس":"ثبت برگشتی از تماس"}});
      }
      if (result === "NO_ANSWER_2") await db.parcel.update({ where: { id: pid(req) }, data: { crmResponse: result } });
      return db.parcelCall.create({
        data: {
          parcelId: pid(req),
          callDate: b.callDate ? new Date(b.callDate) : now,
          callTime: String(b.callTime || hhmm).slice(0, 8),
          caller: req.user?.name || req.user?.username || null,
          party: PARTIES.includes(b.party) ? b.party : "RECEIVER",
          result,
          text,
          ...flags,
        },
      });
    });
    res.status(201).json({ call });
  } catch (err) { fail(res, err); }
}

async function removeCall(req, res) {
  try { await prisma.parcelCall.delete({ where: { id: Number(req.params.id) } }); ok(res, { ok: true }); } catch (err) { fail(res, err); }
}

async function addIssue(req, res) {
  try {
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "متن اشکال را بنویسید." });
    const issue = await prisma.$transaction(async (db) => {
      await db.parcel.update({ where: { id: pid(req) }, data: { hasIssue: true, issueResolved: false } });
      return db.parcelIssue.create({ data: { parcelId: pid(req), text, issueDate: req.body.issueDate ? new Date(req.body.issueDate) : new Date() } });
    });
    res.status(201).json({ issue });
  } catch (err) { fail(res, err); }
}

async function removeIssue(req, res) {
  try {
    const issue = await prisma.parcelIssue.delete({ where: { id: Number(req.params.id) } });
    const left = await prisma.parcelIssue.count({ where: { parcelId: issue.parcelId } });
    if (!left && !(await payments.balance(prisma, issue.parcelId))) await prisma.parcel.updateMany({ where: { id: issue.parcelId, OR: [{ damageAmount: null }, { damageAmount: 0 }] }, data: { hasIssue: false } });
    ok(res, { ok: true });
  } catch (err) { fail(res, err); }
}

// علت‌ها، مقصران، مبلغ خسارت و «مشکل برطرف شده است»
async function saveInfo(req, res) {
  try {
    const b = req.body || {};
    const raw = toEnglishDigits(b.damageAmount).trim().replace(/[,٬]/g, "");
    const amount = raw === "" ? null : Number(raw);
    if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) return res.status(400).json({ error: "مبلغ خسارت را به ریال و به‌صورت عدد صحیح وارد کنید." });
    const causes = CAUSES.filter((cause) => Array.isArray(b.causes) && b.causes.includes(cause));
    const extra = toEnglishDigits(b.extraPayment).trim().replace(/[,٬]/g, "");
    const extraPayment = causes.includes("EXTRA_PAYMENT") ? Number(extra) : 0;
    if (causes.includes("EXTRA_PAYMENT") && (!/^\d+$/.test(extra) || !Number.isSafeInteger(extraPayment) || extraPayment <= 0))
      return res.status(400).json({ error: "مبلغ پرداخت اضافی گیرنده را به ریال و بیشتر از صفر وارد کنید." });
    const blames = BLAMES.filter((blame) => Array.isArray(b.blames) && b.blames.includes(blame));
    if (amount > 0 && !causes.length) return res.status(400).json({ error: "برای ثبت خسارت، علت را مشخص کنید." });
    await prisma.$transaction(async (db) => {
      // Lock the parcel before reading and reconciling its financial entries.
      const parcel = await db.parcel.update({
        where: { id: pid(req) },
        data: {
          issueCauses: JSON.stringify(causes), issueBlames: JSON.stringify(blames),
          damageAmount: amount, issueResolved: Boolean(b.resolved),
          ...(b.problem === true || causes.length || blames.length || amount > 0 ? { hasIssue: true } : {}),
        },
        include: { invoice: { select: { invoiceNumber: true, senderName: true, partnerCompanyId: true } } },
      });
      if(b.resolved&&!parcel.notes?.trim())throw Object.assign(new Error("ابتدا توضیحات رسید را ذخیره کنید."),{status:422});
      await payments.reconcile(db, parcel, extraPayment, req.user.id, b.previousExtraPayment);
      await syncDamage(db, parcel, blames, b.damageAccounts, amount, req.user?.id ?? null);
    });
    ok(res, await overview(pid(req)));
  } catch (err) {
    if (err.status === 422) return res.status(422).json({ error: err.message });
    if (err.code === "P2025") return res.status(404).json({ error: "مرسوله پیدا نشد." });
    fail(res, err);
  }
}

async function receiverFund(req, res) {
  try { res.json({ rows: await payments.list(prisma) }); }
  catch (err) { fail(res, err); }
}

async function saveType(req,res) {
  try {
    await prisma.$transaction(async db=>{
      const id=pid(req);
      const old=await db.parcel.findUnique({where:{id}});
      if (!old) throw Object.assign(new Error("گیرنده پیدا نشد."),{status:404});
      if (req.body.isReturnLoad !== false && !req.body.returnKind) throw Object.assign(new Error("نوع بار را انتخاب کنید."),{status:400});
      const data={isReturnLoad:req.body.isReturnLoad!==false,...require("../utils/returnType").returnFields({...req.body,receiverCity:old.receiverCity})};
      if(data.isReturnLoad&&!old.isReturnLoad){
        Object.assign(data,{stage:1,stageManual:true,receivedFromReceiver:false,isSend:false,arrivedAtDestination:false,isTahvil:false,dispatchDate:null,arrivedDate:null,actualDeliveryDate:null,receiverConfirmedAt:null,receiverDeniedAt:null,returnWarehouseAt:null,returnSentAt:null,returnDriver:null,returnMode:null,returnSenderDriver:null,returnSenderMode:null,history:{create:{stage:1,note:"شروع مسیر برگشت از گیرنده"}}});
      }else if(!old.stageManual||old.isReturnLoad!==data.isReturnLoad)data.stage=require("../utils/autoStage").computeAutoStage({...old,...data});
      await db.parcel.update({where:{id},data});
    },{isolationLevel:"Serializable"});
    require("../realtime").emitTopics(["parcels","invoices"]);
    res.json({ok:true});
  } catch(e){if(e.status)return res.status(e.status).json({error:e.message});fail(res,e);}
}
module.exports = { saveType, receiverFund, get, addCall, removeCall, addIssue, removeIssue, saveInfo };
