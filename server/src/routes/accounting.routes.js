const router=require("express").Router();
const db=require("../config/prisma");
const {verifyToken,requireRole}=require("../middleware/auth");
const {line,reward,due}=require("../services/operatingReport");
const {norm}=require("../services/tariffs");
const {approved}=require("../services/work");
router.use(verifyToken,requireRole("ADMIN"));
const run=fn=>async(req,res,next)=>{try{res.json(await fn(req))}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}};
function check(ok,message="مقادیر وارد شده معتبر نیست."){if(!ok)throw Object.assign(new Error(message),{status:400})}
const money=v=>Number.isSafeInteger(v)&&v>=0;
function date(s){
  check(/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,"تاریخ نامعتبر است.");
  return new Date(s+"T00:00:00+03:30");
}
router.get("/city",run(req=>{
  const {city,from,to}=req.query;
  check(typeof city==="string"&&date(from)<=date(to));
  return db.baseLedgerEntry.findMany({where:{kind:"CITY",partyName:city,entryDate:{gte:from,lte:to}},orderBy:[{entryDate:"desc"},{id:"desc"}]});
}));
router.post("/city",run(async req=>{
  const {city,entryType,entryDate,amount,receiptNo,note}=req.body;
  check(typeof city==="string"&&city.trim()&&city.length<=120&&["PAYMENT","RECEIPT"].includes(entryType)&&money(amount)&&amount>0&&date(entryDate));
  check(typeof receiptNo==="string"&&receiptNo.trim()&&receiptNo.length<=60&&typeof note==="string"&&note.trim());
  const data={kind:"CITY",partyKey:city,partyName:city,entryDate,entryType,receiptNo:receiptNo.trim(),amount,note,createdByUserId:req.user.id};
  return db.$transaction(async tx=>{
    check(!await tx.baseLedgerEntry.findFirst({where:{kind:"CITY",partyKey:city,entryType,receiptNo:data.receiptNo}}),"این شماره رسید قبلاً در گردش شهر ثبت شده است.");
    return tx.baseLedgerEntry.create({data});
  },{isolationLevel:"Serializable"});
}));
router.get("/city-receipts/carriers",run(async req=>{
  const account=await db.user.findUnique({where:{id:req.user.id},select:{role:true,isActive:true}});
  if(!account?.isActive||account.role!=="ADMIN")throw Object.assign(new Error("دسترسی نامعتبر."),{status:403});
  return (await db.baseCarrier.findMany({where:require("../services/partyDirectory.service").officialCarrier,
    select:{name:true},distinct:["name"],orderBy:{name:"asc"}})).map(x=>x.name);
}));
router.put("/city-receipts/:id",run(async req=>{
  const account=await db.user.findUnique({where:{id:req.user.id},select:{role:true,isActive:true}});
  if(!account?.isActive||account.role!=="ADMIN")throw Object.assign(new Error("دسترسی نامعتبر."),{status:403});
  return require("../services/cityReceiptEdit").editCityReceipt(db,Number(req.params.id),req.body,req.user.id);
}));
router.post("/carrier-quote",run(async({body})=>{
  const parcel=await db.parcel.findUnique({where:{id:Number(body.id)}});
  check(parcel&&typeof body.carrierName==="string");
  return {cost:await require("../services/tariffs").carrier(db,{...parcel,carrierName:body.carrierName.trim()})};
}));
router.post("/quote",run(async({body:b})=>{
  check(money(b.companyId)&&Array.isArray(b.parcels));
  const company=await db.partnerCompany.findUnique({where:{id:b.companyId},select:{name:true,externalCode:true}});
  check(company);
  const tariffs=require("../services/tariffs");
  const config=await tariffs.setup(db,company);
  return Promise.all(b.parcels.map(async p=>{
    if(!p.id){const result=tariffs.price(p,config);return {...result,previewCosts:tariffs.quotePreview(p,config,result)};}
    const existing=await db.parcel.findUnique({where:{id:Number(p.id)},include:{invoice:{include:{partnerCompany:true}}}});
    check(existing&&existing.invoice,"گیرنده پیدا نشد.");
    const companyChanged=Number(existing.invoice.partnerCompanyId)!==Number(b.companyId);
    const priorConfig=companyChanged?await tariffs.setup(db,existing.invoice.partnerCompany||existing.invoice.companyName):config;
    const result=require("../services/invoiceEntryPricing").edit(existing,p,config,{priorConfig,companyChanged,force:p.repriceTariff===true,invoice:existing.invoice});
    return {...result,previewCosts:tariffs.quotePreview({...existing,...p},config,result)};
  }));
}));
const {today,saveIncrease}=require("../services/freightIncreases");
router.get("/freight-increases",run(async()=>{
 const [companies,periods,legacy]=await Promise.all([
   db.baseFreightRate.findMany({select:{sender:true},distinct:["sender"],orderBy:{sender:"asc"}}),
   db.freightIncrease.findMany({orderBy:[{fromDate:"desc"},{id:"desc"}]}),
   db.baseCustomer.findMany({where:{freightRise:{gt:0}},select:{id:true,name:true,freightRise:true}})
 ]);
 return {companies:companies.map(c=>c.sender),periods,legacy,today:today()};
}));
router.post("/freight-increases",run(req=>saveIncrease(db,req.body,req.user.id)));
router.put("/freight-increases/:id",run(req=>{
 const id=Number(req.params.id);
 check(money(id)&&id>0);
 return saveIncrease(db,req.body,req.user.id,id);
}));
router.delete("/freight-increases/:id",run(async req=>{
 const id=Number(req.params.id);
 check(money(id)&&id>0);
 return db.freightIncrease.deleteMany({where:{id}});
}));
router.delete("/legacy-freight/:id",run(async req=>{
 const id=Number(req.params.id);
 check(money(id)&&id>0);
 return db.baseCustomer.updateMany({where:{id},data:{freightRise:null}});
}));
router.post("/raise",run(async req=>{
 const {personId,starts,ends,rise}=req.body;
 check(money(personId)&&personId>0&&date(starts)<=date(ends)&&Number.isFinite(rise)&&rise>=0&&rise<=1000);
 return db.$transaction(async tx=>{
   const contracts=await tx.baseCarrierContract.findMany({where:{personId},orderBy:{id:"desc"}});
   const sources=contracts.filter(c=>!c.fromDate&&!c.toDate&&c.freight!=null);
   check(sources.length>0,"برای این شخص قرارداد پایه بدون بازه ثبت نشده است.");
   const unique=new Set(sources.map(c=>JSON.stringify([c.carrier,c.destCity,c.goodsName])));
   check(unique.size===sources.length,"قرارداد پایه تکراری وجود دارد.");
   check(!contracts.some(c=>(c.fromDate||c.toDate)&&(!c.fromDate||c.fromDate<=ends)&&(!c.toDate||c.toDate>=starts)),"بازه با قرارداد مدت‌دار قبلی هم‌پوشانی دارد.");
   return tx.baseCarrierContract.createMany({data:sources.map(({carrier,destCity,goodsName,freight})=>({carrier,destCity,goodsName,freight,personId,risePercent:rise,fromDate:starts,toDate:ends}))});
 },{isolationLevel:"Serializable"});
}));
router.get("/report",run(async({query:q})=>{
  const from=date(q.from),to=date(q.to);
  check(to>=from&&to-from<367*86400000,"بازه را حداکثر یک سال انتخاب کنید.");
  const pending=q.pending==="1";
  const invoice=pending?approved:{...approved,registeredAt:{gte:from,lt:new Date(+to+86400000)}};
  const [warehouses,staff,plans]=await Promise.all([
    db.unloadingWarehouse.findMany({select:{city:true,province:true}}),
    db.user.findMany({where:{role:{in:["EMPLOYEE","WAREHOUSE","ADMIN"]}},select:{id:true,name:true}}),
    db.staffReward.findMany({where:{starts:{lte:q.to},ends:{gte:q.from}}})
  ]);
  const map=new Map();
  for(const w of warehouses){
    const key=norm(w.city);
    map.set(key,map.has(key)&&map.get(key)!==w.province?null:w.province);
  }
  const rows=[];
  let cursor=0;
  for(;;){
    const batch=await db.parcel.findMany({where:{invoice,id:{gt:cursor},...(pending?{financeTerms:{not:null},paymentMethod:"POSTPAID",postReceivedAt:null}:{})},orderBy:{id:"asc"},take:500,
      include:{invoice:{select:{id:true,registeredAt:true,createdByUserId:true,invoiceNumber:true,companyName:true,senderName:true,paymentStatus:true}}}});
    rows.push(...batch.map(p=>line(p,map)));
    if(batch.length<500)break;
    cursor=batch.at(-1).id;
  }
  return {rows,staff,plans:plans.map(p=>reward(p,rows)),provinces:[...new Set(warehouses.map(w=>w.province))].sort()};
}));
router.post("/plans",run(async({body:b})=>{
  const keys=["unit","address","terminal","threshold","bonus","fixedCost"];
  check(keys.every(k=>money(b[k]))&&b.threshold<=100&&["REGISTER","RECEIPT","SUPPORT"].includes(b.duty)&&money(b.userId));
  check(date(b.starts)<=date(b.ends)&&typeof b.province==="string"&&(b.duty!=="SUPPORT"||b.province));
  check(await db.user.findFirst({where:{id:b.userId,role:{in:["EMPLOYEE","WAREHOUSE","ADMIN"]}}}));
  const data={userId:b.userId,duty:b.duty,province:b.province,starts:b.starts,ends:b.ends,...Object.fromEntries(keys.map(k=>[k,b[k]]))};
  return db.$transaction(async tx=>{
    const same=await tx.staffReward.findFirst({where:{userId:b.userId,duty:b.duty,starts:{lte:b.ends},ends:{gte:b.starts},...(b.province?{province:{in:["",b.province]}}:{})}});
    check(!same,"برای این شخص و مسئولیت، دوره هم‌پوشان وجود دارد.");
    return tx.staffReward.create({data});
  },{isolationLevel:"Serializable"});
}));
router.delete("/plans/:id",run(req=>db.staffReward.delete({where:{id:Number(req.params.id)}})));
router.post("/collect/:id",run(req=>db.$transaction(async tx=>{
  const id=Number(req.params.id),collector=req.body.collector;
  check(money(id)&&["OFFICE","CARRIER"].includes(collector));
  await tx.$queryRaw`SELECT id FROM Parcel WHERE id = ${id} FOR UPDATE`;
  const p=await tx.parcel.findFirst({where:{id,invoice:approved,paymentMethod:"POSTPAID",postReceivedAt:null}});
  check(p,"قبلاً وصول شده یا وضعیت بار تغییر کرده است.");
  const data={postCollector:collector};
  if(req.body.confirm===true){
    const amount=due(p,collector);
    check(money(amount)&&amount===req.body.amount,"ابتدا کرایه‌ها را بررسی کنید.");
    Object.assign(data,{postReceivedAt:new Date(),postReceivedBy:req.user.id,postReceivedAmount:amount});
  }
  await tx.parcel.update({where:{id},data});
  return {ok:true};
})));
router.get("/providers",run(async()=>Promise.all(["SMS","MAP"].map(async provider=>{
 const last=await db.providerReading.findFirst({where:{provider},orderBy:{id:"desc"}});
 const sum=await db.providerReading.aggregate({where:{provider},_sum:{charge:true}});
 return {provider,...last,total:sum._sum.charge||0};
}))));
router.post("/providers",run(req=>{
 const {provider,balance,charge,unit}=req.body;
 check(["SMS","MAP"].includes(provider)&&[balance,charge,unit].every(money));
 return db.providerReading.create({data:{provider,balance,charge,unit}});
}));
module.exports=router;
