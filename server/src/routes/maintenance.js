const router=require("express").Router();
const db=require("../config/prisma");
const bcrypt=require("bcryptjs");
const crypto=require("node:crypto");
const fs=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");
const gzip=require("node:util").promisify(require("node:zlib").gzip);
const {rateLimit}=require("../middleware/rateLimit");
const groups={
 tickets:["تیکت‌ها و پیام‌ها","ticketMessage","ticketReminder","ticket"],
 funds:["تراکنش صندوق مشتریان","fundTransaction"],
 ledger:["دفتر مالی و تسویه‌ها","baseLedgerEntry","fundSettlement"],
 petty:["تنخواه و گردش آن","pettyCashEntry","pettyCashAccount"],
 invoices:["فاکتورها، مرسوله‌ها، خروج‌ها، تماس‌ها، مشکلات و یادآوری گیرندگان","deliveryOtp","parcelReminder","parcelCall","parcelIssue","parcelStatusHistory","parcel","invoice"],
 profiles:["دفتر گیرندگان","receiverProfile"],
 tasks:["تسک‌ها و پاسخ‌ها","taskEvent","teamTask"],
 notices:["اعلان‌ها","notification"],
 leads:["درخواست‌های همکاری","partnershipLead"],
 templates:["قالب‌های پیامک","smsTemplate"],
 companyUsers:["غیرفعال‌سازی و قطع اتصال کاربران شرکت‌ها هنگام حذف شرکت‌ها","user"],
 companies:["شرکت‌های همکار","partnerCompany"],
 customers:["مشتریان","baseCustomer"],
 rates:["کرایه‌ها و افزایش‌ها","freightIncrease","baseFreightRate"],
 customerContracts:["قراردادهای مشتریان","baseCityContract","baseProvinceContract"],
 contracts:["قراردادهای باربری","baseCarrierContract"],
 pickup:["قراردادهای جمع‌آوری","pickupContract"],
 warehouses:["انبارهای تخلیه بار","unloadingWarehouse"],
 routes:["مسیرهای قدیمی و مقصدها","baseUnloading","destinationHub"],
 carriers:["باربری‌ها","baseCarrier"],
 people:["اشخاص","basePerson"],
 cities:["شهرها","baseCity"],
 goods:["کالاها","baseGoods"],
 calls:["گزارش تماس دستی","baseCallReport"],
 products:["کالاهای پاکشوما","pakshomaProduct"],
 schedules:["برنامه دریافت پاکشوما","pakshomaLoadSchedule"],
 rewards:["پاداش‌ها","staffReward"],
 providers:["سوابق اعتبار سرویس‌ها","providerReading"]
};
const error=message=>Object.assign(Error(message),{status:409});
const models=keys=>Object.entries(groups).filter(([k])=>keys.includes(k)).flatMap(([,v])=>v.slice(1));
const companyUsers={role:"COMPANY",partnerCompanyId:{not:null}};
async function plan(tx,keys){
 if(!Array.isArray(keys)||!keys.length||keys.some(k=>typeof k!=="string"||!Object.hasOwn(groups,k)))throw error("انتخاب نامعتبر است.");
 const counts={},blocked=[];
 for(const m of models(keys))counts[m]=await tx[m].count(m==="user"?{where:companyUsers}:{});
 if(keys.includes("companyUsers")&&!keys.includes("companies"))blocked.push("قطع اتصال کاربران فقط همراه حذف شرکت‌ها ممکن است.");
 const check=async (target,other,model,field,label)=>{
   if(keys.includes(target)&&!keys.includes(other)&&await tx[model].count(["ticket","fundTransaction"].includes(model)&&field==="partnerCompanyId"?{}:{where:{[field]:{not:null}}}))blocked.push(label);
 };
 await check("companies","funds","fundTransaction","partnerCompanyId","ابتدا تراکنش شرکت‌ها را بررسی کنید.");
 await check("companies","tickets","ticket","partnerCompanyId","تیکت‌های مرتبط با شرکت‌ها باقی مانده‌اند.");
 await check("companies","invoices","invoice","partnerCompanyId","فاکتورهای مرتبط با شرکت‌ها باقی مانده‌اند.");
 await check("companies","templates","smsTemplate","partnerCompanyId","قالب‌های اختصاصی شرکت‌ها باقی مانده‌اند.");
 await check("invoices","funds","fundTransaction","invoiceId","تراکنش مالی مرتبط با فاکتور وجود دارد.");
 await check("invoices","tickets","ticket","parcelId","تیکت مرتبط با مرسوله وجود دارد.");
 if(keys.includes("companies")&&await tx.user.count({where:{partnerCompanyId:{not:null},...(keys.includes("companyUsers")?{role:{not:"COMPANY"}}:{})}}))blocked.push("ابتدا اتصال کاربران را بررسی کنید یا گزینه غیرفعال‌سازی حساب‌های شرکت‌ها را انتخاب کنید.");
 if(keys.includes("people")&&!keys.includes("contracts")&&await tx.baseCarrierContract.count({where:{personId:{not:null}}}))blocked.push("قرارداد متصل به شخص وجود دارد.");
 if(keys.includes("warehouses")&&!keys.includes("customers")&&await tx.baseCustomer.count({where:{routingRules:{not:null}}}))blocked.push("ابتدا مسیرهای اختصاصی مشتریان را بررسی و پاک کنید.");
 return {counts,blocked,labels:Object.fromEntries(Object.keys(counts).map(m=>[m,Object.values(groups).find(g=>g.includes(m))[0]]))};
}
const wrap=fn=>async(req,res,next)=>{
 try{
  const actor=await db.user.findUnique({where:{id:req.user.id}});
  if(!actor?.isActive||actor.role!=="ADMIN")return res.sendStatus(403);
  await fn(req,res,actor);
 }catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}
};
router.get("/",wrap(async(req,res)=>res.json({groups:Object.entries(groups).map(([id,[label]])=>({id,label}))})));
const pending=new Map();
router.post("/preview",wrap(async(req,res,user)=>{
 const keys=req.body.keys;
 const result=await plan(db,keys);
 const token=crypto.randomUUID();
 pending.set(user.id,{keys,token,counts:result.counts,until:Date.now()+300000});
 res.json({...result,token});
}));
async function backup(tx,keys,userId){
 const dir=path.join(os.homedir(),".barno-backups");
 await fs.mkdir(dir,{recursive:true,mode:0o700});
 const name="before-cleanup-"+Date.now()+"-"+crypto.randomUUID()+".ndjson.gz";
 const file=await fs.open(path.join(dir,name),"wx",0o600);
 try{
  await file.writeFile(await gzip(JSON.stringify({keys,userId,createdAt:new Date()})+"\n"));
  const tables=new Set(models(keys));
  if(keys.includes("carriers")||keys.includes("people")){
    for(const table of ["unloadingWarehouse","baseUnloading","baseCarrier"])tables.add(table);
  }
  for(const table of tables){
   for(let skip=0;;skip+=250){
    const rows=await tx[table].findMany({...(table==="user"?{where:companyUsers,select:{id:true,partnerCompanyId:true,isActive:true}}:{}),skip,take:250,...(table==="parcelReminder"?{orderBy:[{userId:"asc"},{parcelId:"asc"}]}:table==="fundSettlement"?{orderBy:[{kind:"asc"},{partyKey:"asc"}]}:table==="deliveryOtp"?{orderBy:{parcelId:"asc"}}:{orderBy:{id:"asc"}})});
    if(rows.length)await file.writeFile(await gzip(JSON.stringify({table,rows})+"\n"));
    if(rows.length<250)break;
   }
  }
  await file.sync();
 }finally{await file.close()}
 return name;
}
router.post("/apply",rateLimit({max:5,keyFn:req=>"cleanup:"+req.user.id}),wrap(async(req,res,user)=>{
 const approved=pending.get(user.id);
 if(!approved||approved.token!==req.body.token||approved.until<Date.now()||req.body.confirm!=="حذف موارد انتخابی")throw error("پیش‌نمایش یا عبارت تأیید معتبر نیست.");
 pending.delete(user.id);
 if(typeof req.body.password!=="string"||!await bcrypt.compare(req.body.password,user.password))throw error("رمز مدیر صحیح نیست.");
 const {keys}=approved;
 const name=await db.$transaction(async tx=>{
  const {counts,blocked}=await plan(tx,keys);
  if(blocked.length||JSON.stringify(counts)!==JSON.stringify(approved.counts))throw error("وضعیت داده‌ها تغییر کرده است. پیش‌نمایش را تکرار کنید.");
  const name=await backup(tx,keys,user.id);
  for(const model of models(keys)){
    if(model==="user")await tx.user.updateMany({where:companyUsers,data:{isActive:false,partnerCompanyId:null}});
    else await tx[model].deleteMany({});
  }
  if(keys.includes("invoices")||keys.includes("companies")){
    const changes={syncRevision:crypto.randomUUID(),...(keys.includes("invoices")?{shipmentRevision:crypto.randomUUID()}:{})};
    await tx.appSettings.upsert({where:{id:1},update:changes,create:{id:1,...changes}});
  }
  return name;
 },{isolationLevel:"Serializable",timeout:180000});
 res.json({backup:name});
}));
module.exports=router;
