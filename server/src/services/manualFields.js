const {parseItems}=require("../utils/parcelItems");
const saved=p=>new Set(JSON.parse(p.manualFields||"[]"));
const keys=["receiverName","receiverAddress","receiverCity","receiverPhone","receiverTel","havaleNumber","trackingCode","receiptNumber","customerCode","carrierName","destinationHub","content","goodsValue","goodsQuantity","notes","promisedDeliveryDate","promisedDeliveryNote","deliveryMethod","paymentMethod","insuranceType","carrierFreightCost","pickupSender","isReturnLoad","receivedFromReceiver","receiverConsentedDeliveryFee","receiverConsentedUnloadingFee"];
const titles=p=>(parseItems(p.items)||[]).map(i=>String(i.title||"").trim());
function record(p,data){
  const flags=saved(p);
  for(const key of keys)if(data[key]!==undefined&&String(data[key]??"")!==String(p[key]??""))flags.add(key);
  if(data.items!==undefined){
    const changed=k=>JSON.stringify((parseItems(p.items)||[]).map(i=>String(i[k]??"")))!==JSON.stringify((parseItems(data.items)||[]).map(i=>String(i[k]??"")));
    if(JSON.stringify(titles(p))!==JSON.stringify(titles(data))){flags.add("title");flags.add("content")}
    if(changed("productCode"))flags.add("productCode");
    if(["title","quantity","productCode","receiptNumber","goodsValue"].some(changed))flags.add("items");
  }
  if(flags.size)data.manualFields=JSON.stringify([...flags]);
}
function protect(p,data,pakshoma=false){
  for(const k of saved(p))if(!(pakshoma&&k==="items"))delete data[k];
  if(p.stageManual)for(const k of ["stage","history","isSend","dispatchDate","arrivedAtDestination","arrivedDate","isTahvil","actualDeliveryDate","receivedFromReceiver"])delete data[k];
  return data;
}
module.exports={record,protect,saved};
