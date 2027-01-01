const crypto=require("node:crypto");
const {financeCarrierDirectory,unloadingDirectory,warehouseLabel,warehouseKey}=require("./partyDirectory.service");
const {norm}=require("./warehouseMatch");
const shipmentLedger=require("./shipmentLedger");
const {reference,syncDamage,accountChoices}=require("./damageAccounting.service");
const list=value=>{try{const x=JSON.parse(value||"[]");return Array.isArray(x)?x:[];}catch{return [];}};
const money=x=>Number.isFinite(Number(x))?Number(x):0;
const marker=id=>"FIN-PAY:"+id+":";
const isMarker=s=>typeof s==="string"&&/^FIN-PAY:\d+:[a-zA-Z0-9_-]{1,36}$/.test(s);
const error=(status,message)=>Object.assign(new Error(message),{status});
const dateOk=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(new Date(d))&&new Date(d).toISOString().slice(0,10)===d;
const day=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran"}).format(new Date());
function addNullable(a,b){return a==null&&b==null?null:money(a)+money(b);}
async function directory(db,kind){
 const source=kind==="CARRIER"?await financeCarrierDirectory(db):await unloadingDirectory(db);
 const rows=source.map(a=>({key:kind==="CARRIER"?"k:"+a.id:warehouseKey(a),code:kind==="CARRIER"?a.code:String(a.id),
   name:kind==="CARRIER"?a.name:[warehouseLabel(a),a.unloadName,a.defaultCarrier?.name||a.originCarrier].filter(Boolean).join(" · "),
   cityName:kind==="CARRIER"?a.cityName:warehouseLabel(a),personId:a.personId??null,personName:a.person?.name??null,source:a}));
 return rows;
}
const groupOf=a=>a?.personId!=null?"p:"+a.personId:a?.key;
function grouped(flat,accounts,receipts){
 const accountMap=new Map(accounts.map(a=>[a.key,a])),groups=new Map();
 // Even a source-only receipt with no amount yet deserves a visible review
 // row. Do not infer a person or add a fabricated charge for it.
 const known=new Set(flat.map(r=>r.key));
 flat=[...flat];
 for(const account of accounts){
   if(!known.has(account.key)){
     flat.push({key:account.key,name:account.name,cityName:account.cityName,accrual:0,settled:0,payments:0,deposits:0,damage:0});
     known.add(account.key);
   }
 }
 for(const receipt of receipts){
   if(!known.has(receipt.partyKey)){
     flat.push({key:receipt.partyKey,name:receipt.partyName||receipt.partyKey,cityName:receipt.cityName,accrual:0,settled:0,payments:0,deposits:0,damage:0});
     known.add(receipt.partyKey);
   }
 }
 for(const row of flat){
   const account=accountMap.get(row.key)||{key:row.key,name:row.name,code:row.code,cityName:row.cityName,personId:null};
   const key=groupOf(account);
   let g=groups.get(key);
   if(!g){g={key,name:account.personName||row.name,personId:account.personId,personName:account.personName??null,
     accounts:[],cities:[],carrierNames:[],accrual:0,settled:0,payments:0,deposits:0,damage:0,entries:0,
     contract:null,declared:null,difference:null,cityClaim:null,receiverCollections:null};groups.set(key,g);}
   const {source,...safeAccount}=account;
   g.accounts.push(safeAccount);
   if(account.cityName&&account.cityName!=="—"&&!g.cities.includes(account.cityName))g.cities.push(account.cityName);
   if(account.name&&!g.carrierNames.includes(account.name))g.carrierNames.push(account.name);
   for(const k of ["accrual","settled","payments","deposits","damage","entries"])g[k]+=money(row[k]);
   for(const k of ["contract","declared","difference","cityClaim"])g[k]=addNullable(g[k],row[k]);
 }
 for(const r of receipts){
   const g=groups.get(groupOf(accountMap.get(r.partyKey))||r.partyKey);
   if(g){g.receiverCollections=addNullable(g.receiverCollections,r.receiverCollections);
     if(g.personId==null&&r.cityName&&r.cityName!=="—"&&!g.cities.includes(r.cityName))g.cities.push(r.cityName);}
 }
 return [...groups.values()].map(g=>{
   const balance=g.accrual-g.settled-g.damage;
   return {...g,accountKeys:g.accounts.map(a=>a.key),cityCount:g.cities.length,cityNames:g.cities,
     cityName:g.cities.join("، "),code:g.accounts.map(a=>a.code).filter(Boolean).join("، "),
     extraReceived:g.deposits,receiverCollected:g.receiverCollections,claim:Math.max(-balance,0),debt:Math.max(balance,0)};
 });
}
function resolveGroup(accounts,key,entries){
 if(key?.startsWith("p:"))return accounts.filter(a=>groupOf(a)===key).map(a=>a.key);
 if(key)return [key];
 return [...new Set([...accounts.map(a=>a.key),...entries.map(e=>e.partyKey)])];
}
function allocation(row,p,ledger,account,kind){
 const relevant=ledger.filter(e=>e.partyKey===row.partyKey);
 const own=[],unknown=[];
 for(const e of relevant){
   if(!["PAYMENT","RECEIPT","DAMAGE"].includes(e.entryType))continue;
   if(e.entryType==="PAYMENT"&&isMarker(e.receiptNo)){
     if(e.receiptNo.startsWith(marker(p.id)))own.push(e);
   } else if(e.entryType==="DAMAGE"&&/^CRM-DAMAGE:\d+$/.test(e.receiptNo||"")){
     if(e.receiptNo===reference(p.id))own.push(e);
   } else if(e.trackingCode){
     if(e.trackingCode===p.trackingCode)own.push(e);
   } else unknown.push(e);
 }
 const crossLedger=ledger.some(e=>e.partyKey!==row.partyKey&&["PAYMENT","DAMAGE"].includes(e.entryType)&&
   (e.trackingCode===p.trackingCode||e.receiptNo===reference(p.id)||e.receiptNo?.startsWith(marker(p.id))));
 const paid=own.filter(e=>e.entryType==="PAYMENT").reduce((s,e)=>s+money(e.amount),0);
 const damage=own.filter(e=>e.entryType==="DAMAGE").reduce((s,e)=>s+money(e.amount),0);
 const received=own.filter(e=>e.entryType==="RECEIPT").reduce((s,e)=>s+money(e.amount),0);
 const settled=kind==="CARRIER"?!!p.carrierSettled:!!p.unloadSettled;
 let paymentBlockReason=null;
 if(!account)paymentBlockReason="طرف حساب مشخص نیست؛ ابتدا ارتباط باربری/انبار را تعیین کنید.";
 else if(kind==="CARRIER"&&p.warehouseExitMode==="DIRECT")paymentBlockReason="کرایه دربستی به‌صورت گروهی ثبت شده است.";
 else if(kind==="UNLOADING"&&p.unloadingOperatorPersonId!=null&&p.unloadingOperatorPersonId!==account.personId)
   paymentBlockReason="متصدی این رسید با طرف حساب انبار متفاوت است؛ ابتدا تطبیق مالی انجام شود.";
 else if(kind==="UNLOADING"&&!p.unloadingWarehouseId)paymentBlockReason="انبار این رسید قطعی ثبت نشده است.";
 else if(kind==="CARRIER"&&p.assignedCarrierId==null&&!p.assignedCarrierCode&&account.ambiguous)paymentBlockReason="حساب باربری این رسید یکتا نیست.";
 else if(crossLedger||unknown.length)paymentBlockReason="پرداخت‌های قدیمی بدون انتساب قطعی وجود دارد؛ ابتدا تطبیق دفتر انجام شود.";
 else if(settled)paymentBlockReason="این رسید قبلاً تسویه شده است.";
 const remaining=paymentBlockReason?null:Math.max(0,row.amount-paid+received-damage);
 const version=crypto.createHash("sha256").update(JSON.stringify([p.id,p.updatedAt,row.partyKey,row.amount,settled,
   paymentBlockReason,own.map(e=>[e.id,e.amount,e.entryType,e.receiptNo]).sort((a,b)=>a[0]-b[0])])).digest("hex");
 return {paid,damage,received,settled,remaining,outstanding:remaining,canPay:!paymentBlockReason&&Number.isSafeInteger(remaining)&&remaining>0,
   paymentBlockReason,version,revision:version};
}
async function receipts(db,kind,from,to,key,receiptNo,parcelId){
 const accounts=await directory(db,kind);
 const projected=await shipmentLedger.entries(db,kind,from,to,undefined,{includeEmpty:true,parcelId});
 const keys=new Set(resolveGroup(accounts,key,projected));
 const entries=projected.filter(p=>keys.has(p.partyKey)&&(!receiptNo||String(p.receiptNo||"").includes(receiptNo)||String(p.trackingCode||"").includes(receiptNo)));
 if(!entries.length)return {rows:[],accounts};
 const parcels=await db.parcel.findMany({where:{id:{in:entries.map(e=>Number(e.id.slice(9)))}}});
 const byId=new Map(parcels.map(p=>[p.id,p])),byAccount=new Map(accounts.map(a=>[a.key,a]));
 // All dates for this set of accounts; a historical payment must not vanish
 // from a receipt's balance when a different reporting date filter is used.
 const ledger=await db.baseLedgerEntry.findMany({where:{kind,OR:[{partyKey:{in:[...keys]}},{trackingCode:{in:entries.map(e=>e.trackingCode).filter(Boolean)}},{receiptNo:{in:entries.map(e=>reference(Number(e.id.slice(9))))}}]},orderBy:{id:"asc"}});
 const out=[];
 for(const e of entries){
   const p=byId.get(Number(e.id.slice(9)));if(!p)continue;
   const base=byAccount.get(e.partyKey);
   const account=base?{...base,ambiguous:kind==="CARRIER"&&accounts.filter(a=>!a.code.includes("-city-")&&norm(a.source.name)===norm(p.carrierName)&&norm(a.cityName)===norm(p.receiverCity)).length>1}:null;
   const receiverCollections=kind==="CARRIER"&&p.postCollector==="CARRIER"&&p.postReceivedAt&&p.postReceivedAmount!=null?p.postReceivedAmount:null;
   const al=allocation(e,p,ledger,account,kind);
   const blames=list(p.issueBlames),causes=list(p.issueCauses);
   const role=kind==="CARRIER"?"CARRIER":"UNLOADER";
   out.push({...e,parcelId:p.id,invoiceId:p.invoiceId,receiverName:p.receiverName,cityName:p.receiverCity||p.destinationHub||"—",
     city:p.receiverCity||p.destinationHub||"—",unloadPercent:e.percent??null,percent:e.percent??null,receiverCollections,
     receiverCollected:receiverCollections,assignedPersonId:p.unloadingOperatorPersonId??null,
     receiverConsentedDeliveryFee:!!p.receiverConsentedDeliveryFee,receiverConsentedUnloadingFee:!!p.receiverConsentedUnloadingFee,
     damageAmount:p.damageAmount??null,canEditDamage:blames.length===1&&blames[0]===role&&causes.length>0&&!al.paymentBlockReason&&!(al.paid>0)&&!!account,
     ...al});
 }
 return {rows:out.sort((a,b)=>b.entryDate.localeCompare(a.entryDate)||b.parcelId-a.parcelId),accounts};
}
async function pay(db,kind,id,b,userId){
 return db.$transaction(async tx=>{
   const requestKey=b.requestKey||"full";
   if(b.amount!==undefined&&!b.requestKey)throw error(400,"برای مبلغ پرداخت شناسه درخواست الزامی است.");
   if(!/^[a-zA-Z0-9_-]{1,36}$/.test(requestKey))throw error(400,"شناسه درخواست معتبر نیست.");
   const existing=await tx.baseLedgerEntry.findFirst({where:{kind,receiptNo:marker(id)+requestKey,entryType:"PAYMENT"}});
   if(existing){
     if(existing.partyKey!==b.partyKey||(b.amount!==undefined&&existing.amount!==b.amount)||
        ((b.date||b.entryDate)&&existing.entryDate!==(b.date||b.entryDate)))throw error(409,"این شناسه درخواست قبلاً برای پرداخت دیگری ثبت شده است.");
     return {ok:true,idempotent:true,entry:existing};
   }
   const {rows}=await receipts(tx,kind,"0000-01-01","9999-12-31",b.partyKey,null,id);
   const row=rows[0];
   if(!row||row.partyKey!==b.partyKey)throw error(404,"رسید یا حساب مشخص نشد.");
   if(row.version!==(b.version??b.revision))throw error(409,"اطلاعات تغییر کرده؛ دوباره بارگذاری کنید.");
   const amount=b.amount??row.remaining;
   if(!row.canPay||!Number.isSafeInteger(amount)||amount<=0||amount>row.remaining)
     throw error(409,row.paymentBlockReason||"مبلغ پرداخت بیشتر از مانده یا نامعتبر است.");
   const entryDate=b.date||b.entryDate||day();
   if(!dateOk(entryDate)||entryDate>day())throw error(400,"تاریخ پرداخت معتبر نیست.");
   const p=await tx.parcel.findUnique({where:{id},select:{updatedAt:true}});
   const flag=kind==="CARRIER"?"carrierSettled":"unloadSettled";
   const full=amount===row.remaining;
   // CAS write locks marker even for partial payment; serializable prevents
   // another worker from committing a second payment against the same balance.
   const updated=await tx.parcel.updateMany({where:{id,updatedAt:p.updatedAt,[flag]:false},data:{
     updatedAt:new Date(),...(full?{[flag]:true,[kind==="CARRIER"?"carrierSettleDate":"unloadSettleDate"]:entryDate,
       [kind==="CARRIER"?"carrierSettleBy":"unloadSettleBy"]:String(userId)}:{})}});
   if(updated.count!==1)throw error(409,"اطلاعات تغییر کرده؛ دوباره بارگذاری کنید.");
   const entry=await tx.baseLedgerEntry.create({data:{kind,partyKey:row.partyKey,partyName:row.partyName,entryType:"PAYMENT",amount,entryDate,
     receiptNo:marker(id)+requestKey,trackingCode:row.trackingCode,note:String(b.note||"پرداخت رسید "+(row.receiptNo||row.trackingCode)).slice(0,2000),createdByUserId:userId}});
   return {ok:true,entry,remaining:row.remaining-amount};
 },{isolationLevel:"Serializable",timeout:30000});
}
async function editDamage(db,kind,id,b,userId){
 if(!Number.isSafeInteger(b.damageAmount)||b.damageAmount<0)throw error(400,"خسارت باید عدد صحیح نامنفی به ریال باشد.");
 return db.$transaction(async tx=>{
   const {rows}=await receipts(tx,kind,"0000-01-01","9999-12-31",b.partyKey,null,id);
   const row=rows[0];if(!row||row.partyKey!==b.partyKey)throw error(404,"رسید پیدا نشد.");
   if(row.version!==(b.version??b.revision))throw error(409,"اطلاعات تغییر کرده؛ دوباره بارگذاری کنید.");
   if(!row.canEditDamage||row.settled||row.paid>0)throw error(409,"خسارت این رسید را از CRM و پس از تطبیق مالی اصلاح کنید.");
   const p=await tx.parcel.findUnique({where:{id},include:{invoice:{select:{invoiceNumber:true,senderName:true,partnerCompanyId:true}}}});
   const role=kind==="CARRIER"?"CARRIER":"UNLOADER";
   // Never erase historic damage allocations that disagree with current CRM
   // metadata. Those require review from the CRM workflow, not this shortcut.
   const oldDamage=await tx.baseLedgerEntry.findMany({where:{entryType:"DAMAGE",receiptNo:reference(id)}});
   const oldFund=await tx.fundTransaction.findFirst({where:{type:"DAMAGE",note:{startsWith:`خسارت مرسوله #${id} · `}}});
   if(oldFund||oldDamage.length>1||oldDamage.some(e=>e.kind!==kind||e.partyKey!==row.partyKey))
     throw error(409,"سوابق خسارت چند طرف‌حساب دارد؛ ابتدا تطبیق CRM را انجام دهید.");
   if(b.damageAmount>0){
     const options=await accountChoices(tx,p,[role]);
     if(!options[role]?.some(a=>a.key===row.partyKey))
       throw error(409,"حساب خسارت با پرونده CRM منطبق نیست؛ ابتدا تطبیق انجام دهید.");
   }
   const updated=await tx.parcel.updateMany({where:{id,updatedAt:p.updatedAt},data:{damageAmount:b.damageAmount}});
   if(updated.count!==1)throw error(409,"اطلاعات تغییر کرده؛ دوباره بارگذاری کنید.");
   await syncDamage(tx,p,[role],{[role]:row.partyKey},b.damageAmount,userId);
   const posted=await tx.baseLedgerEntry.findMany({where:{entryType:"DAMAGE",receiptNo:reference(id)}});
   if(b.damageAmount>0&&(posted.length!==1||posted[0].partyKey!==row.partyKey||posted[0].kind!==kind))
     throw error(409,"ثبت خسارت با حساب این رسید منطبق نیست.");
   return {ok:true};
 },{isolationLevel:"Serializable",timeout:30000});
}
module.exports={directory,grouped,receipts,pay,editDamage,isMarker,allocation,dateOk};
