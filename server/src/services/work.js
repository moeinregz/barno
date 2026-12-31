const {memberTeams,access,roles}=require("./teamTasks");
const { randomUUID }=require("node:crypto");
const {emitToUser,emitTopics}=require("../realtime");
const {parseItems}=require("../utils/parcelItems");
const day = (date, offset=0)=>new Date(+date+210*60000+offset*86400000).toISOString().slice(0,10);
const start = (date,offset=0,clock="00:00")=>new Date(day(date,offset)+"T"+clock+":00+03:30");
const approved={approvalStatus:"APPROVED",pendingFoxproEntry:false};
const pending={invoice:approved,isTahvil:false,actualDeliveryDate:null};
const unsent={isSend:false,dispatchDate:null,arrivedAtDestination:false};
const deadlines={SUPPORT:0,REGISTRATION:0,WAREHOUSE:2};
const rules=async db=>{
  const saved=await db.deadlineRule.findMany();
  return Object.entries(deadlines).map(([team,days])=>saved.find(r=>r.team===team)||{team,days,minutes:10,clock:"08:00",enabled:false});
};
function dueFilter(rule,now){
  // Promised dates are calendar dates. Alert until dispatch or delivery.
  const before=now<start(now,0,rule.clock);
  return {...pending,...(rule.team==="WAREHOUSE"?unsent:{}),promisedDeliveryDate:{
    lt:start(now,rule.days+(before?0:1))}};
}
async function notify(db,users,title,body,link){
  const messages=users.map(u=>({userId:u.id,title:title.slice(0,191),body,link:typeof link==="function"?link(u):link}));
  if(messages.length)await db.notification.createMany({data:messages});
  // createMany does not return MySQL row IDs. A unique wire ID lets the client
  // stack each reminder without confusing later alarms for the same task.
  return messages.map(n=>({...n,id:"work:"+randomUUID()}));
}
async function alarms(db,now=new Date()){
  const jobs=await db.teamTask.findMany({where:{status:"OPEN",nextAlarm:{lte:now}},take:100,orderBy:{nextAlarm:"asc"}});
  const schedules=await db.deadlineRule.findMany({where:{enabled:true,nextAt:{lte:now}}});
  if(!jobs.length&&!schedules.length)return;
  const users=await db.user.findMany({where:{isActive:true,role:{in:roles}},select:{id:true,role:true}});
  const links=await db.taskMember.findMany();
  for(const u of users)u.teams=memberTeams({...u,teams:links.filter(l=>l.userId===u.id).map(l=>l.team)});
  const publish=messages=>{
    for(const n of messages)emitToUser(n.userId,"notification:new",{...n,kind:"PARCEL_REMINDER"});
    if(messages.length)emitTopics(["notifications"]);
  };
  for (const t of jobs) publish(await db.$transaction(async tx=>{
    const claimed=await tx.teamTask.updateMany({where:{id:t.id,status:"OPEN",nextAlarm:t.nextAlarm},data:{nextAlarm:t.repeatMinutes?new Date(+now+t.repeatMinutes*60000):null}});
    if(!claimed.count)return [];
    return notify(tx,users.filter(u=>access(t,u).recipient),"یادآوری تسک · "+t.title,t.senderName,"/tasks?id="+t.id);
  }));
  for (const r of schedules) publish(await db.$transaction(async tx=>{
    const morning=start(now,0,r.clock);
    const candidate=new Date(+now+r.minutes*60000);
    const tomorrow=start(now,1,r.clock);
    const nextAt=now<morning?morning:candidate>tomorrow?tomorrow:candidate;
    const claimed=await tx.deadlineRule.updateMany({where:{team:r.team,nextAt:r.nextAt,enabled:true},data:{nextAt}});
    if(!claimed.count || now<morning)return [];
    const count=await tx.parcel.count({where:dueFilter(r,now)});
    if(!count)return [];
    return notify(tx,users.filter(u=>u.teams.includes(r.team)),(r.team==="WAREHOUSE"?"مهلت ارسال":"موعود تحویل")+" · "+count+" مرسوله","فهرست پیگیری در داشبورد","/dashboard?team="+r.team);
  }));
}
function statement(contract,parcels) {
  const rates=JSON.parse(contract.rates);
  const lines=parcels.flatMap(p=>((parseItems(p.items)?.length ? parseItems(p.items) : [{}])).map(it=>{
    const quantity=Number(it.quantity);
    const category=it.pickupCategory||it.title;
    const rate=rates.find(r=>r.name===category)?.rate??contract.unit;
    const amount=quantity*rate;
    return {sender:p.pickupSender,receiver:p.receiverName,title:it.title,category,quantity,rate,
      amount:Number.isSafeInteger(quantity)&&quantity>0&&rate>0&&Number.isSafeInteger(amount)?amount:null};
  }));
  const total=lines.reduce((n,l)=>n+l.amount,0);
  return {lines,total:lines.length&&lines.every(l=>l.amount!==null)&&Number.isSafeInteger(total)?total:null};
}
module.exports={alarms,statement,day,start,approved,pending,unsent,rules,dueFilter,deadlines};
