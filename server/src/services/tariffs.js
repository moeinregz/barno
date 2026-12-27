const {parseItems}=require("../utils/parcelItems");
const norm=v=>String(v??"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\s‌]/g,"");
const city=v=>norm(String(v||"").split(/\s*[-–]\s*/).shift());
const {today,active,amount}=require("./freightIncreases");
function quote(p,rates,field,rise=0,date=today()){
  const items=parseItems(p.items);
  const lines=items?.length?items:[{title:p.content,quantity:p.goodsQuantity}];
  let total=0;
  for(const item of lines){
    const relevant=rates.filter(r=>active(r,date)&&norm(r.goodsName)===norm(item.title));
    const local=relevant.filter(r=>city(r.destCity)===city(p.receiverCity)
      && (!/[-–]/.test(r.destCity)||norm(r.destCity)===norm(p.receiverCity)));
    const matches=local.length?local:relevant.filter(r=>norm(r.destCity)==="همهشهرها");
    matches.sort((a,b)=>(b.fromDate||"").localeCompare(a.fromDate||"")||b.id-a.id);
    const r=matches[0],qty=Number(item.quantity);
    if(!r||r[field]==null||r[field]<0||!Number.isInteger(qty)||qty<1)return null;
    if(matches.some(m=>m.fromDate===r.fromDate&&m.personId!==r.personId))return null;
    total+=r.risePercent!=null ? Math.round(qty*r[field]*(1+Number(r.risePercent)/100)) : rise ? qty*amount(r[field],rise) : Math.round(qty*r[field]);
  }
  return Number.isSafeInteger(total)?total:null;
}
function parseRouting(text) {
  const value=JSON.parse(text||"[]");
  const {routes,excluded}=Array.isArray(value) ? {routes:value,excluded:[]} : value;
  if(!Array.isArray(routes)||!Array.isArray(excluded)||excluded.some(id=>!Number.isSafeInteger(id)||id<=0))
    throw Error("Invalid customer routing settings");
  return {routes,excluded:new Set(excluded)};
}

async function routingFor(db,name) {
  if(!name)return parseRouting();
  const customers=await db.baseCustomer.findMany({where:{name},select:{routingRules:true}});
  const settings=customers.map(c=>parseRouting(c.routingRules));
  return {
    routes:settings.length===1?settings[0].routes:[],
    excluded:new Set(settings.flatMap(s=>[...s.excluded]))
  };
}
async function companyRoute(db,raw,method,name,settings){
  if (!raw || !name) return null;
  const {routes:rules,excluded}=settings||await routingFor(db,name);
  const [town,province]=raw.split(/\s*[-–]\s*/).map(norm);
  const rank=r=>{
    const [city,region]=r.city.split(/\s*[-–]\s*/).map(norm);
    if(city!==town || (province && region && region!==province) || (r.method && r.method!==method))return -1;
    return (region===province?4:!region?2:0)+(r.method?1:0);
  };
  const top=Math.max(-1,...rules.map(rank));
  const matches=rules.filter(r=>rank(r)===top);
  if(top<0 || excluded.has(matches[0].id) || new Set(matches.map(r=>r.id)).size!==1)return null;
  return db.unloadingWarehouse.findUnique({where:{id:matches[0].id}});
}
async function exactRoute(db,raw,method,name,address="",settings){
  if(!raw)return null;
  const policy=settings||await routingFor(db,name);
  const override=await companyRoute(db,raw,method,name,policy);
  if(override)return override;
  const [town,province]=raw.split(/\s*[-–]\s*/);
  const list=await db.unloadingWarehouse.findMany({select:{id:true,province:true,city:true}});
  const same=list.filter(w=>!policy.excluded.has(w.id)&&norm(w.city)===norm(town)&&(!province||norm(w.province)===norm(province)));
  const candidates=same.length>1?same.filter(w=>norm(address).startsWith(norm(w.province))):same;
  return candidates.length===1?db.unloadingWarehouse.findUnique({where:{id:candidates[0].id}}):null;
}
async function carrier(db,p){
  if(!p.carrierName||p.warehouseExitMode==="DIRECT")return null;
  const rows=await db.baseCarrierContract.findMany({where:{carrier:p.carrierName}});
  if(!rows.length)return null;
  const categories=await require("./goodsCategories").goodsCategories(db);
  const names=categories(p);
  const items=parseItems(p.items)||[];
  const lines=items.length?items:[{title:p.content,quantity:p.goodsQuantity}];
  let total=0;
  for(const [index,item] of lines.entries()){
    const fare=title=>quote({...p,items:[{...item,title}]},rows,"freight");
    const result=(names[index]?fare(names[index]):null)??fare(item.title);
    if(result==null)return null;
    total+=result;
  }
  return Number.isSafeInteger(total)?total:null;
}
async function setup(db,name,day=today()){
  if(!name)return {};
  const [customers,rates,window]=await Promise.all([
    db.baseCustomer.findMany({where:{name},take:2}),
    db.baseFreightRate.findMany({where:{sender:name}}),
    db.freightIncrease.findFirst({where:{sender:name,fromDate:{lte:day},toDate:{gte:day}}})
  ]);
  return {customer:customers.length===1?customers[0]:{},rates,day,increase:window?.percent||0};
}
function price(p,{customer:c={},rates=[],day=today(),increase=0}){
  const field=p.isReturnLoad?"returnFreight":p.paymentMethod==="POSTPAID"?"postFreight":"freight";
  const rate=quote(p,rates,field,increase||c.freightRise||0,day);
  const base=p.freightCost==null||p.freightCost===""?null:Number(p.freightCost);
  const freightCost=rate??(base==null?null:Math.round(base*(1+(c.freightRise||0)/100)));
  const basis=p.agreedFreightCost??freightCost;
  const vatCost=c.vatPercent!=null&&basis!=null&&(p.vatCost==null||p.vatCost==="")?Math.round(basis*c.vatPercent/100):p.vatCost;
  const insuranceRate=p.insuranceType==="GOLDEN"?c.insuranceGold:c.insuranceNormal;
  const insuranceCost=insuranceRate!=null&&basis!=null?Math.round(basis*insuranceRate/10000000):p.insuranceCost;
  const extraFreightCost=p.extraFreightCost==null||p.extraFreightCost===""?c.extraPerReceiver??p.extraFreightCost:p.extraFreightCost;
  return {freightCost,vatCost,insuranceCost,extraFreightCost,contract:rate!=null,increase:rate!=null?increase||c.freightRise||0:c.freightRise||0};
}
async function apply(db,p,config,userId){
  const c=config.customer||{};
  if(p.foxproRowId!=null)return;
  const {freightCost,vatCost,insuranceCost,extraFreightCost}=price(p,config);
  if(insuranceCost!=null)p.insuranceCost=insuranceCost;
  if(extraFreightCost!=null)p.extraFreightCost=extraFreightCost;
  if(freightCost!=null)p.freightCost=freightCost;
  if(vatCost!=null)p.vatCost=vatCost;
  p.financeTerms=JSON.stringify({tax:c.taxPercent||0,clearance:c.clearancePercent||0,per:c.perReceiverCost||0});
  if(p.receiptNumber)p.receiptUserId=userId;
  const cost=await carrier(db,p);
  if(cost!=null)p.carrierFreightCost=cost;
}
module.exports={parseRouting,routingFor,companyRoute,price,exactRoute,apply,setup,carrier,quote,city,norm};
