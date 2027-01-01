// Admin city-report corrections use the same expense/ledger path as ArrivalStatus.
// No separate payment or damage ledger is created here.
const pettyCash = require("./pettyCash.service");
const { fee, resolve, norm } = require("./warehouseMatch");
const {lockParcel}=require("../utils/sqlDialect");
const { officialCarrier } = require("./partyDirectory.service");
const manual = require("./manualFields");
const moneyFields = ["declaredCarrierFreightCost","carrierOtherCosts","declaredCarrierOtherCosts","carrierCityCost",
  "declaredCarrierCityCost","unloadCarryToSite","unloadCarryToTrip","unloadOutOfCityExtra",
  "waitingCost","outOfCityExtraFreightCost","otherCosts","ambassadorCost"];
const allowed = new Set([...moneyFields,"unloadPercent","carrierName"]);
const fail = (message,status=400) => { throw Object.assign(new Error(message),{status}); };

function editable(p) {
  const fields = [...moneyFields,"unloadPercent","carrierName"];
  return Object.fromEntries(fields.map(k=>[k,p[k]??null]));
}
function project(p) {
  return {...editable(p),revision:p.updatedAt?.toISOString?.()??p.updatedAt,
    carrierFreightCost:p.carrierFreightCost??null,unloadFee:p.unloadPercent==null?null:fee(p),
    damageAmount:p.damageAmount??null,damageCost:p.damageCost??null,
    receiverConsentedDeliveryFee:p.receiverConsentedDeliveryFee===true,
    receiverConsentedUnloadingFee:p.receiverConsentedUnloadingFee===true,
    carrierSettled:p.carrierSettled===true,unloadSettled:p.unloadSettled===true,
    postReceived:Boolean(p.postReceivedAt),invoicePaid:p.invoice?.paymentStatus==="PAID"};
}
function validate(body) {
  if (!body || typeof body!=="object" || typeof body.revision!=="string" ||
      !Number.isFinite(Date.parse(body.revision)) || new Date(body.revision).toISOString()!==body.revision ||
      !body.changes || typeof body.changes!=="object" || Array.isArray(body.changes))
    fail("نسخه رسید یا اطلاعات تغییر معتبر نیست.");
  const fields=Object.keys(body.changes);
  if(!fields.length || fields.some(k=>!allowed.has(k)))fail("فیلد ویرایش نامعتبر است.");
  for(const k of fields){
    const v=body.changes[k];
    if(k==="carrierName"){
      if(typeof v!=="string"||!v.trim()||v.length>191)fail("باربری معتبر نیست.");
    }else if(v!==null && (k==="unloadPercent"
      ? !Number.isFinite(v)||v<0||v>100
      : !Number.isSafeInteger(v)||v<0))fail("مبلغ صحیح ریال و درصد بین صفر تا صد وارد کنید.");
  }
  if(body.pettyCashAccountId!=null&&(!Number.isSafeInteger(body.pettyCashAccountId)||body.pettyCashAccountId<1))
    fail("تنخواه معتبر نیست.");
}
async function editCityReceipt(db,id,body,userId){
  validate(body);
  if(!Number.isSafeInteger(id)||id<1||id>2147483647)fail("رسید معتبر نیست.");
  try{
    return await db.$transaction(async tx=>{
      // Lock a single row before checking its version, then reuse the existing
      // locked expense writer within this same transaction. The Windows SQL
      // Server build must use its existing translated row-lock adapter.
      await lockParcel(tx,id);
      const parcel=await tx.parcel.findFirst({where:{id,invoice:{approvalStatus:"APPROVED",pendingFoxproEntry:false}},
        include:{invoice:{select:{paymentStatus:true,companyName:true,senderName:true,partnerCompany:{select:{name:true}}}}}});
      if(!parcel)fail("رسید تاییدشده پیدا نشد.",404);
      if(project(parcel).revision!==body.revision)fail("رسید تغییر کرده است؛ گزارش را تازه کنید.",409);
      const data=Object.fromEntries(Object.entries(body.changes).filter(([k,v])=>v!==(parcel[k]??null)));
      if(!Object.keys(data).length)return {receipt:project(parcel),unchanged:true};
      // Changes to already settled amounts/collected COD require explicit
      // accounting reconciliation, not a direct rewrite from a report.
      if(parcel.invoice?.paymentStatus==="PAID"||parcel.postReceivedAt||parcel.carrierSettled||parcel.unloadSettled)
        fail("این رسید تسویه یا وصول شده است؛ ابتدا اصلاح حسابداری انجام دهید.",409);
      if(data.carrierName!==undefined){
        const banked=await tx.baseLedgerEntry.findFirst({where:{kind:{in:["CARRIER","UNLOADING"]},
          OR:[{trackingCode:parcel.trackingCode},...(parcel.receiptNumber?[{receiptNo:parcel.receiptNumber}]:[])]},select:{id:true}});
        const localPayment=await tx.pettyCashEntry.findFirst({where:{source:{startsWith:"PARCEL:"+id+":"}},select:{id:true}});
        if(banked||localPayment||parcel.warehouseExitMode==="DIRECT"||parcel.declaredCarrierFreightCost!=null||parcel.carrierFreightCost!=null||parcel.unloadPercent!=null)
          fail("برای تغییر باربری رسید دارای کرایه یا سابقه مالی، ابتدا تطبیق حسابداری لازم است.",409);
        const candidates=await tx.baseCarrier.findMany({where:{...officialCarrier,name:data.carrierName.trim()},select:{id:true,code:true,name:true,cityName:true}});
        const local=candidates.filter(c=>norm(c.cityName)===norm(parcel.receiverCity));
        const matches=local.length?local:candidates;
        if(matches.length!==1)fail("باربری یا شهر آن یکتا نیست؛ انتخاب را در اطلاعات پایه تعیین کنید.");
        const candidate=matches[0];
        data.carrierName=candidate.name;
        data.assignedCarrierId=candidate.id;data.assignedCarrierCode=candidate.code;
        const company=parcel.invoice.partnerCompany?.name||parcel.invoice.companyName||parcel.invoice.senderName;
        const warehouse=await resolve(tx,{...parcel,...data},company);
        data.unloadingWarehouseId=warehouse?.id??null;
        data.unloadingOperatorPersonId=warehouse?.personId??null;
        // Compute existing tariff only; no invented/default money or payment.
        const contract=await require("./tariffs").carrier(tx,{...parcel,...data});
        if(contract!=null)data.carrierFreightCost=contract;
      }
      manual.record(parcel,data);
      // Keep manual city-report corrections from being silently overwritten by
      // the next FoxPro refresh. This does not change automatic ledger totals.
      const locks=manual.saved(parcel);
      if(data.manualFields)for(const k of manual.saved(data))locks.add(k);
      for(const k of Object.keys(body.changes))if(data[k]!==undefined)locks.add(k);
      if(locks.size)data.manualFields=JSON.stringify([...locks]);
      const next=await pettyCash.updateExpenses(tx,id,data,body.pettyCashAccountId,userId,
        {invoice:{select:{paymentStatus:true}}},{required:true,quoted:data.carrierName!==undefined,trackUnloadFee:true});
      return {receipt:project(next)};
    },{isolationLevel:"Serializable",timeout:30000});
  }catch(err){
    if(["P2034","P2025"].includes(err.code))fail("رسید هم‌زمان تغییر کرده است؛ گزارش را تازه کنید.",409);
    throw err;
  }
}
module.exports={project,editCityReceipt,validate,moneyFields};
