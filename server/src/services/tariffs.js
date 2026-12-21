const {parseItems}=require("../utils/parcelItems");
const norm=v=>String(v??"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\s‌]/g,"");
const city=v=>norm(String(v||"").split(/\s*[-–]\s*/).shift());
const today=()=>new Date(Date.now()+210*60000).toISOString().slice(0,10);
const active=(r,date)=> (!r.fromDate||r.fromDate<=date)&&(!r.toDate||r.toDate>=date);
function quote(p,rates,field,rise=0,date=today()){
  const items=parseItems(p.items);
  const lines=items?.length?items:[{title:p.content,quantity:p.goodsQuantity}];
  let total=0;
  for(const item of lines){
    const matches=rates.filter(r=>active(r,date)&&city(r.destCity)===city(p.receiverCity)
      && (!/[-–]/.test(r.destCity)||norm(r.destCity)===norm(p.receiverCity))&&norm(r.goodsName)===norm(item.title));
    matches.sort((a,b)=>(b.fromDate||"").localeCompare(a.fromDate||"")||b.id-a.id);
    const r=matches[0],qty=Number(item.quantity);
    if(!r||r[field]==null||r[field]<0||!Number.isInteger(qty)||qty<1)return null;
    if(matches.some(m=>m.fromDate===r.fromDate&&m.personId!==r.personId))return null;
    total+=Math.round(qty*r[field]*(1+Number(r.risePercent??rise)/100));
  }
  return Number.isSafeInteger(total)?total:null;
}
async function exactRoute(db,raw,method,name,address=""){
  if(!raw)return null;
  const [town,province]=raw.split(/\s*[-–]\s*/);
  if(name){
    const rows=await db.baseCustomer.findMany({where:{name},select:{routingRules:true},take:2});
    if(rows.length===1&&rows[0].routingRules){
      const rules=JSON.parse(rows[0].routingRules).filter(r=>norm(r.city)===norm(raw)||norm(r.city)===norm(town));
      const rule=rules.find(r=>r.method===method&&norm(r.city)===norm(raw))||rules.find(r=>r.method===method)||rules.find(r=>!r.method);
      if(rule)return db.unloadingWarehouse.findUnique({where:{id:rule.id}});
    }
  }
  const list=await db.unloadingWarehouse.findMany({select:{id:true,province:true,city:true}});
  const same=list.filter(w=>norm(w.city)===norm(town)&&(!province||norm(w.province)===norm(province)));
  const candidates=same.length>1?same.filter(w=>norm(address).startsWith(norm(w.province))):same;
  return candidates.length===1?db.unloadingWarehouse.findUnique({where:{id:candidates[0].id}}):null;
}
async function carrier(db,p){
  if(!p.carrierName||p.foxproRowId!=null||p.warehouseExitMode==="DIRECT")return null;
  const rows=await db.baseCarrierContract.findMany({where:{carrier:p.carrierName}});
  return quote(p,rows,"freight");
}
async function setup(db,name){
  if(!name)return {};
  const [customers,rates]=await Promise.all([db.baseCustomer.findMany({where:{name},take:2}),db.baseFreightRate.findMany({where:{sender:name}})]);
  return {customer:customers.length===1?customers[0]:{},rates};
}
function price(p,{customer:c={},rates=[]}){
  const field=p.isReturnLoad?"returnFreight":p.paymentMethod==="POSTPAID"?"postFreight":"freight";
  const rate=quote(p,rates,field,c.freightRise||0);
  const base=p.freightCost==null||p.freightCost===""?null:Number(p.freightCost);
  const freightCost=rate??(base==null?null:Math.round(base*(1+(c.freightRise||0)/100)));
  const basis=p.agreedFreightCost??freightCost;
  const vatCost=c.vatPercent!=null&&basis!=null&&(p.vatCost==null||p.vatCost==="")?Math.round(basis*c.vatPercent/100):p.vatCost;
  return {freightCost,vatCost,contract:rate!=null};
}
async function apply(db,p,{customer:c={},rates=[]},userId){
  if(p.foxproRowId!=null)return;
  const {freightCost,vatCost}=price(p,{customer:c,rates});
  if(freightCost!=null)p.freightCost=freightCost;
  if(vatCost!=null)p.vatCost=vatCost;
  p.financeTerms=JSON.stringify({tax:c.taxPercent||0,clearance:c.clearancePercent||0,per:c.perReceiverCost||0});
  if(p.receiptNumber)p.receiptUserId=userId;
  const cost=await carrier(db,p);
  if(cost!=null)p.carrierFreightCost=cost;
}
module.exports={price,exactRoute,apply,setup,carrier,quote,city,norm};
