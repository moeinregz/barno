const {computeParcelTotal}=require("../utils/pricing");
const {norm}=require("./tariffs");
const n=v=>Number(v)||0;
const day=d=>new Date(+d+210*60000).toISOString().slice(0,10);
function due(p,collector){
  const fare=p.agreedFreightCost??p.freightCost??p.postFreightCost;
  if(fare==null||!collector||collector==="CARRIER"&&p.carrierFreightCost==null)return null;
  return fare-(collector==="CARRIER"?p.carrierFreightCost:0);
}
function line(p,provinces){
  const {invoice:i}=p;
  const [name,prov]=String(p.receiverCity||"").split(/\s*[-–]\s*/);
  const province=prov?.replace(/^استان\s+/,"")||provinces.get(norm(name))||"نامشخص";
  const terms=JSON.parse(p.financeTerms||"{}");
  const post=p.paymentMethod==="POSTPAID";
  const amount=p.agreedFreightCost??p.freightCost??(post?p.postFreightCost:null);
  const fare=n(amount),vat=n(p.vatCost),insurance=n(p.insuranceCost);
  const revenue=computeParcelTotal({...p,freightCost:fare})-vat+n(p.waitingCost)+n(p.unloadCarryToTrip);
  const carrier=n(p.declaredCarrierFreightCost??p.carrierFreightCost)+n(p.declaredCarrierOtherCosts??p.carrierOtherCosts)-n(p.carrierCityCost);
  const unload=require("./warehouseMatch").fee(p)+n(p.unloadCarryToSite)+n(p.unloadCarryToTrip)+n(p.unloadOutOfCityExtra);
  const extra=n(p.waitingCost)+n(p.ambassadorCost)+n(terms.per);
  const tax=Math.round(fare*n(terms.tax)/100),clearance=Math.round(fare*n(terms.clearance)/100);
  const expense=carrier+unload+extra+tax+clearance;
  return {id:p.id,invoiceId:i.id,invoice:i.invoiceNumber,date:day(i.registeredAt),company:i.companyName||i.senderName,
    region:province,city:p.receiverCity||"نامشخص",agent:i.createdByUserId,receiptUser:p.receiptUserId,
    receiver:p.receiverName,tracking:p.trackingCode,receipt:p.receiptNumber,scan:p.carrierReceiptUrl,goods:p.content,
    carrierName:p.carrierName,hub:p.destinationHub,delivered:p.isTahvil,method:p.deliveryMethod,
    cityReceipt:require("./cityReceiptEdit").project(p),
    post,collector:p.postCollector,received:p.postReceivedAt,receivedAmount:p.postReceivedAmount,claim:post?due(p,p.postCollector):null,
    units:n(p.goodsQuantity),fare,vat,insurance,carrier,unload,extra,tax,clearance,revenue,expense,profit:revenue-expense,
    missing:amount==null||p.carrierFreightCost==null?1:0};
}
const metrics=["units","fare","vat","insurance","carrier","unload","extra","tax","clearance","revenue","expense","profit","missing"];
function totals(lines){
  const sum={count:lines.length};
  for(const k of metrics)sum[k]=lines.reduce((v,r)=>v+r[k],0);
  sum.margin=sum.revenue>0?Math.round(10000*sum.profit/sum.revenue)/100:null;
  return sum;
}
function reward(plan,lines){
  const selected=lines.filter(r=>r.date>=plan.starts&&r.date<=plan.ends&&(!plan.province||norm(plan.province)===norm(r.region))&&
    (plan.duty==="REGISTER"?r.agent===plan.userId:plan.duty==="RECEIPT"?r.receiptUser===plan.userId:plan.duty==="SUPPORT"));
  const summary=totals(selected);
  const addresses=selected.filter(r=>r.method==="AT_ADDRESS").length;
  const terminals=selected.filter(r=>r.method==="AT_TERMINAL").length;
  const bonus=!summary.missing&&summary.revenue>0&&100*summary.profit>plan.threshold*summary.revenue?plan.bonus:0;
  const pay=selected.length*plan.unit+addresses*plan.address+terminals*plan.terminal+bonus;
  return {...plan,...summary,addresses,terminals,award:bonus,pay,net:summary.profit-pay-plan.fixedCost};
}
module.exports={line,totals,reward,due};
