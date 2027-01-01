const {parseItems}=require("../utils/parcelItems");
const norm=v=>String(v??"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\s‌]/g,"");
const key=v=>norm(v).replace(/ى/g,"ی").replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15)).toLowerCase();
function customerIndex(rows){
  const groups=new Map();
  for(const row of rows){
    const k=key(row.name);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(row);
  }
  return company=>{
    const candidates=groups.get(key(company.name))||[];
    const exact=candidates.filter(c=>c.name===company.name);
    const matches=exact.length?exact:candidates;
    if(matches.length<2)return matches[0]||null;
    const coded=matches.filter(c=>company.externalCode&&c.code===company.externalCode);
    return coded.length===1?coded[0]:null;
  };
}
function invoiceDefaults(c){
  return {
    paymentMethod:c?.defFreight==="POSTPAID"?"POSTPAID":"PREPAID",
    deliveryMethod:c?.defDelivery==="AT_ADDRESS"?"AT_ADDRESS":"AT_TERMINAL",
    insuranceType:["GOLD","GOLDEN"].includes(c?.defInsurance)?"GOLDEN":"NORMAL"
  };
}
const city=v=>norm(String(v||"").split(/\s*[-–]\s*/).shift());
const {today,active,amount}=require("./freightIncreases");
// Keep the per-line values and the total from ONE calculation. A missing
// tariff is not zero, and an incomplete quote must never be represented as
// the sum of only the known items.
function quoteDetails(p,rates,field,rise=0,date=today()){
  const items=parseItems(p.items);
  const lines=items?.length?items.filter(i=>i&&String(i.title||"").trim()):p.content?[{title:p.content,quantity:p.goodsQuantity}]:[];
  const lineFares=lines.map(item=>{
    const relevant=rates.filter(r=>active(r,date)&&key(r.goodsName)===key(item.title));
    const local=relevant.filter(r=>city(r.destCity)===city(p.receiverCity)
      && (!/[-–]/.test(r.destCity)||norm(r.destCity)===norm(p.receiverCity)));
    const matches=local.length?local:relevant.filter(r=>norm(r.destCity)==="همهشهرها");
    matches.sort((a,b)=>(b.fromDate||"").localeCompare(a.fromDate||"")||(b.id||0)-(a.id||0));
    const r=matches[0],qty=Number(item.quantity);
    if(!r||r[field]==null||!Number.isFinite(Number(r[field]))||Number(r[field])<0||!Number.isSafeInteger(qty)||qty<1)return null;
    if(matches.some(m=>m.fromDate===r.fromDate&&m.personId!==r.personId))return null;
    const fare=r.risePercent!=null ? Math.round(qty*r[field]*(1+Number(r.risePercent)/100)) : rise ? qty*amount(r[field],rise) : Math.round(qty*r[field]);
    return Number.isSafeInteger(fare)&&fare>=0?fare:null;
  });
  const missingTariffs=lines.filter((_,i)=>lineFares[i]==null).map(i=>String(i.title||"").trim());
  const sum=lineFares.reduce((a,v)=>a+(v??0),0);
  return {lineFares,missingTariffs,partialTariff:lineFares.some(v=>v!=null)&&missingTariffs.length>0,
    total:lineFares.length&&!missingTariffs.length&&Number.isSafeInteger(sum)?sum:null};
}
function quote(p,rates,field,rise=0,date=today()){
  return quoteDetails(p,rates,field,rise,date).total;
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
  const w=await db.unloadingWarehouse.findUnique({where:{id:matches[0].id}});return w?.active===false?null:w;
}
async function exactRoute(db,raw,method,name,address="",settings){
  if(!raw)return null;
  const policy=settings||await routingFor(db,name);
  const override=await companyRoute(db,raw,method,name,policy);
  if(override)return override;
  const [town,province]=raw.split(/\s*[-–]\s*/);
  const list=await db.unloadingWarehouse.findMany({where:{active:true},select:{id:true,province:true,city:true,defaultForCity:true}});
  const same=list.filter(w=>!policy.excluded.has(w.id)&&norm(w.city)===norm(town)&&(!province||norm(w.province)===norm(province)));
  const candidates=new Set(same.map(w=>norm(w.province))).size>1?same.filter(w=>norm(address).startsWith(norm(w.province))):same;
  if(candidates.length>1&&new Set(candidates.map(w=>norm(w.province))).size===1){
    const selected=candidates.find(w=>w.defaultForCity)||candidates.sort((a,b)=>a.id-b.id)[0];
    return db.unloadingWarehouse.findUnique({where:{id:selected.id}});
  }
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
async function setup(db,company,day=today()){
  if(!company)return {};
  const partner=typeof company==="string"?{name:company}:company;
  const [customers,senders]=await Promise.all([
    db.baseCustomer.findMany({select:{name:true,code:true,defFreight:true,defDelivery:true,defInsurance:true,
      insuranceGold:true,insuranceNormal:true,vatPercent:true,extraPerReceiver:true,freightRise:true,
      clearancePercent:true,taxPercent:true,perReceiverCost:true}}),
    db.baseFreightRate.groupBy({by:["sender"]})
  ]);
  const customer=customerIndex(customers)(partner);
  const variants=senders.map(r=>r.sender).filter(name=>name&&key(name)===key(partner.name));
  const sender=[customer?.name,partner.name].find(n=>variants.includes(n))||
    (variants.length===1?variants[0]:partner.name);
  const [rates,window]=await Promise.all([
    db.baseFreightRate.findMany({where:{sender}}),
    db.freightIncrease.findFirst({where:{sender,fromDate:{lte:day},toDate:{gte:day}}})
  ]);
  return {customer:customer||{},rates,day,increase:window?.percent||0};
}
function goodsValueOf(p){
  if(p.goodsValue!=null&&p.goodsValue!=="")return Number(p.goodsValue)||0;
  return (parseItems(p.items)||[]).filter(i=>i&&String(i.title||"").trim()).reduce((sum,i)=>sum+(Number(i.goodsValue)||0),0);
}
function price(p,{customer:c={},rates=[],day=today(),increase=0},opts={}){
  const field=p.isReturnLoad?"returnFreight":(p.paymentMethod||c.defFreight)==="POSTPAID"?"postFreight":"freight";
  const detail=quoteDetails(p,rates,field,increase||c.freightRise||0,day);
  const rate=detail.total;
  const base=p.freightCost==null||p.freightCost===""?null:Number(p.freightCost);
  const freightCost=opts.preferManualFreight?base:rate??(base==null?null:Math.round(base*(1+(c.freightRise||0)/100)));
  const basis=p.agreedFreightCost??freightCost;
  const vatCost=c.vatPercent!=null&&basis!=null&&(p.vatCost==null||p.vatCost==="")?Math.round(basis*c.vatPercent/100):p.vatCost;
  const insuranceType=p.insuranceType||invoiceDefaults(c).insuranceType;
  const insuranceRate=insuranceType==="GOLDEN"?c.insuranceGold:c.insuranceNormal;
  const fallback=p.insuranceCost!=null&&p.insuranceCost!==""?p.insuranceCost:
    Math.round(goodsValueOf(p)/1000000*(insuranceType==="GOLDEN"?1500:1000));
  const insuranceCost=insuranceRate!=null&&basis!=null?Math.round(basis*insuranceRate/10000000):fallback;
  const extraFreightCost=p.extraFreightCost==null||p.extraFreightCost===""?c.extraPerReceiver??p.extraFreightCost:p.extraFreightCost;
  const {lineFares,missingTariffs,partialTariff}=detail;
  return {freightCost,vatCost,insuranceCost,extraFreightCost,contract:!opts.preferManualFreight&&rate!=null,
    increase:rate!=null?increase||c.freightRise||0:c.freightRise||0,lineFares,missingTariffs,partialTariff};
}
// This provisional display is never used for persistence or validation.
function quotePreview(p,config,calculated){
  if(!calculated.missingTariffs?.length)return null;
  const lines=(parseItems(p.items)||[]).filter(i=>i&&String(i.title||"").trim());
  const known=lines.filter((_,i)=>calculated.lineFares?.[i]!=null);
  if(!known.length)return null;
  const provisional=price({...p,items:known,goodsValue:p.goodsValueOverride===true?p.goodsValue:null,freightCost:null,vatCost:null,insuranceCost:null},config);
  return Object.fromEntries(["freightCost","vatCost","insuranceCost","extraFreightCost"].map(k=>[k,provisional[k]]));
}
function incompleteTariff(p,calculated){
  if(calculated.missingTariffs?.length&&(p.freightCost==null||p.freightCost==="")){
    const names=calculated.missingTariffs.join("، ");
    return Object.assign(new Error("تعرفه این اقلام کامل نیست: "+names+". نرخ آن‌ها را ثبت کنید یا کرایه کل گیرنده را دستی وارد کنید."),{status:400});
  }
  return null;
}
async function apply(db,p,config,userId,{strictMulti=false}={}){
  const c=config.customer||{};
  if(p.foxproRowId!=null)return;
  const calculation=price(p,config);
  if(strictMulti){const issue=incompleteTariff(p,calculation);if(issue)throw issue;}
  const {freightCost,vatCost,insuranceCost,extraFreightCost}=calculation;
  if(insuranceCost!=null)p.insuranceCost=insuranceCost;
  if(extraFreightCost!=null)p.extraFreightCost=extraFreightCost;
  if(freightCost!=null)p.freightCost=freightCost;
  if(vatCost!=null)p.vatCost=vatCost;
  p.financeTerms=JSON.stringify({tax:c.taxPercent||0,clearance:c.clearancePercent||0,per:c.perReceiverCost||0});
  if(p.receiptNumber)p.receiptUserId=userId;
  const cost=await carrier(db,p);
  if(cost!=null)p.carrierFreightCost=cost;
}
module.exports={customerKey:key,invoiceDefaults,customerIndex,parseRouting,routingFor,companyRoute,price,exactRoute,apply,setup,carrier,quote,quoteDetails,quotePreview,goodsValueOf,incompleteTariff,city,norm};
