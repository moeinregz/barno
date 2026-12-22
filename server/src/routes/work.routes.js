const { isSqlServer } = require("../utils/sqlDialect");
const router=require("express").Router();
const db=require("../config/prisma");
const {verifyToken,requireRole}=require("../middleware/auth");
const {teams,memberTeams,roles,fail}=require("../services/teamTasks");
const {statement,day,start,approved,pending,unsent,rules,dueFilter,deadlines}=require("../services/work");
const admin=requireRole("ADMIN");
router.use(verifyToken,requireRole(...roles));
const run=fn=>async(req,res,next)=>{
  try{res.json(await fn(req));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}
};
const positive=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
router.put("/rules",admin,run(async req=>{
  const {team,days,clock,minutes,enabled}=req.body;
  if(!Object.hasOwn(deadlines,team)||!positive(days,0,90)||!positive(minutes,1,10080)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)||typeof enabled!=="boolean")fail("زمان‌بندی معتبر نیست.");
  const data={days,clock,minutes,enabled,nextAt:new Date()};
  return db.deadlineRule.upsert({where:{team},create:{team,...data},update:data});
}));
router.get("/companies",requireRole("ADMIN","EMPLOYEE"),run(()=>db.partnerCompany.findMany({select:{id:true,name:true},orderBy:{name:"asc"}})));
router.get("/contracts",requireRole("ADMIN","EMPLOYEE"),run(async req=>{
  const rows=await db.pickupContract.findMany({orderBy:{id:"desc"}});
  const stats=await db.invoice.groupBy({by:["pickupContractId"],where:{...approved,pickupContractId:{not:null}},_count:{_all:true}});
  const receivers=isSqlServer() ? await db.$queryRaw`SELECT i.pickupContractId AS id, COUNT(*) AS qty FROM [barno].[Parcel] p JOIN [barno].[Invoice] i ON p.invoiceId=i.id WHERE i.pickupContractId IS NOT NULL AND i.approvalStatus='APPROVED' AND i.pendingFoxproEntry=0 GROUP BY i.pickupContractId` : await db.$queryRaw`SELECT i.pickupContractId AS id, COUNT(*) AS qty FROM Parcel p JOIN Invoice i ON p.invoiceId=i.id WHERE i.pickupContractId IS NOT NULL AND i.approvalStatus='APPROVED' AND i.pendingFoxproEntry=0 GROUP BY i.pickupContractId`;
  return rows.map(({rates,unit,...row})=>({...row,invoiceCount:stats.find(s=>s.pickupContractId===row.id)?._count._all||0,receivers:Number(receivers.find(s=>s.id===row.id)?.qty||0),categories:JSON.parse(rates).map(r=>r.name),...(req.user.role==="ADMIN"?{unit,rates:JSON.parse(rates)}:{})}));
}));
router.post("/contracts",admin,run(async req=>{
  const {driver,plate,site,unit,rates}=req.body;
  const valid=s=>typeof s==="string"&&s.trim()&&s.length<=150;
  if(!valid(driver)||!positive(unit,0,2147483647)||!Array.isArray(rates)||rates.length>100||(!unit&&!rates.length)||
    rates.some(r=>!valid(r.name)||!positive(r.rate,1,2147483647))||new Set(rates.map(r=>r.name.trim())).size!==rates.length) fail("نام راننده و نرخ صحیح برای هر نوع کالا لازم است.");
  return db.pickupContract.create({data:{driver:driver.trim(),plate:plate?.trim()||null,site:site?.trim()||null,unit,rates:JSON.stringify(rates.map(r=>({name:r.name.trim(),rate:r.rate})))}});
}));
router.get("/contracts/:id",admin,run(async req=>{
  const id=Number(req.params.id);
  const contract=await db.pickupContract.findUnique({where:{id}});
  if(!contract)fail("قرارداد پیدا نشد.",404);
  const rows=await db.invoice.findMany({where:{...approved,pickupContractId:id},orderBy:{registeredAt:"desc"},
    select:{invoiceNumber:true,pickupPlate:true,pickupSite:true,registeredAt:true,parcels:{select:{receiverName:true,pickupSender:true,items:true}}}});
  return rows.map(({parcels,...r})=>({...r,...statement(contract,parcels)}));
}));
router.get("/",run(async req=>{
  const {id,role}=req.user;
  const manager=role==="ADMIN", warehouse=role==="WAREHOUSE";
  const mine=memberTeams({role,teams:(await db.taskMember.findMany({where:{userId:id}})).map(t=>t.team)});
  const settings=await rules(db);
  const now=new Date();
  const active=settings.filter(r=>mine.includes(r.team)&&r.enabled);
  const selected=active.find(r=>r.team===req.query.team);
  const issues=warehouse?{warehouseIssue:true}:{OR:[{warehouseIssue:true},{crmResponse:"NO_ANSWER_2"},{hasIssue:true,issueResolved:false}]};
  const fields={id:true,receiverName:true,receiverCity:true,trackingCode:true,promisedDeliveryDate:true,warehouseIssue:true};
  const taskWhere=manager?{}:{OR:[{senderId:id},{toTeam:{in:mine},OR:[{assigneeId:null},{assigneeId:id}]}]};
  const due=selected?dueFilter(selected,now):active.length?{OR:active.map(r=>dueFilter(r,now))}:{...pending,...(warehouse?unsent:{}),promisedDeliveryDate:{lt:start(now,1)}};
  const [tasks,reminders,problems,dueRows,counts,week,tickets]=await Promise.all([
    db.teamTask.findMany({where:{...taskWhere,status:{not:"CLOSED"}},select:{id:true,title:true,status:true,toTeam:true,nextAlarm:true,dueAt:true,senderId:true,assigneeId:true},orderBy:{updatedAt:"desc"}}),
    db.parcelReminder.findMany({where:{userId:id},include:{parcel:{select:fields}},orderBy:{nextAt:"asc"}}),
    db.parcel.findMany({where:{invoice:approved,...issues},select:fields,orderBy:{updatedAt:"desc"},take:15}),
    db.parcel.findMany({where:due,select:fields,orderBy:{promisedDeliveryDate:"asc"},take:40,skip:Math.max(0,Math.min(100000,parseInt(req.query.page,10)||1)-1)*40}),
    Promise.all([{...pending,...unsent},{...pending,isSend:true,arrivedAtDestination:false},{invoice:approved,...issues},due].map(where=>db.parcel.count({where}))),
    manager?db.invoice.findMany({where:{...approved,registeredAt:{gte:start(now,-6)}},select:{registeredAt:true,_count:{select:{parcels:true}}}}):[],
    warehouse?[]:db.ticketReminder.findMany({where:{userId:id,sent:false,ticket:{status:{notIn:["CLOSED","PENDING_CLOSE"]}}},select:{id:true,ticketId:true,remindAt:true},orderBy:{remindAt:"asc"}})
  ]);
  const trend=Array.from({length:7},(_,i)=>{const date=day(now,i-6);const rows=week.filter(w=>day(w.registeredAt)===date);return {date,count:rows.length,parcels:rows.reduce((n,r)=>n+r._count.parcels,0)};});
  const postPending=manager?await db.parcel.count({where:{invoice:approved,paymentMethod:"POSTPAID",postReceivedAt:null,financeTerms:{not:null}}}):0;
  return {postPending,tickets,teams,mine,settings:manager?settings:[],active,tasks,reminders,problems,dueRows,counts,trend};
}));
module.exports=router;
