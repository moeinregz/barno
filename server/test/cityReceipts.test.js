const test=require("node:test");
const assert=require("node:assert/strict");
const {editCityReceipt,project}=require("../src/services/cityReceiptEdit");
const revision="2027-01-01T00:00:00.000Z";
function fixture(){
 let state={parcel:{id:9,receiverName:"آزمایشی",receiverCity:"تهران",trackingCode:"TEST-9",updatedAt:new Date(revision),
  invoice:{approvalStatus:"APPROVED",pendingFoxproEntry:false,paymentStatus:"UNPAID"},
  declaredCarrierFreightCost:1000,unloadPercent:10,unloadCarryToSite:100,receiverConsentedDeliveryFee:true,receiverConsentedUnloadingFee:false},
  balance:1000,entries:[]};
 let locks=0;let queue=Promise.resolve();
 const db={$transaction(fn,opts){
   assert.equal(opts.isolationLevel,"Serializable");
   const job=queue.then(async()=>{
     const s=structuredClone(state);
     const tx={$queryRaw:async()=>{locks++;return[];},parcel:{
       findFirst:async({where})=>where.id===s.parcel.id&&s.parcel.invoice.approvalStatus==="APPROVED"&&!s.parcel.invoice.pendingFoxproEntry?s.parcel:null,
       findUnique:async()=>s.parcel,
       update:async({data})=>{Object.assign(s.parcel,data,{updatedAt:new Date(s.parcel.updatedAt.getTime()+1)});return s.parcel;}
     },pettyCashAccount:{updateMany:async({where,data})=>{if(where.id!==1)return{count:0};s.balance+=data.balance.increment;return{count:1};}},
     pettyCashEntry:{create:async({data})=>s.entries.push(data),groupBy:async({where})=>[{accountId:1,_sum:{amount:s.entries.filter(e=>e.source===where.source).reduce((a,e)=>a+e.amount,0)}}],
       findFirst:async()=>s.entries[0]||null},baseLedgerEntry:{findFirst:async()=>null}};
     const r=await fn(tx);state=s;return r;
   });queue=job.catch(()=>{});return job;
 }};
 return {db,get state(){return state},get locks(){return locks}};
}
test("city receipt exposes distinct values, version, and consent without recalculating payment",()=>{
 const f=fixture(),p=project(f.state.parcel);
 assert.equal(p.revision,revision);assert.equal(p.unloadFee,100);assert.equal(p.unloadCarryToSite,100);
 assert.equal(p.receiverConsentedDeliveryFee,true);assert.equal(p.receiverConsentedUnloadingFee,false);
 assert.equal(p.carrierFreightCost,null);
});
test("city expense changes use the existing locked petty cash ledger, prevent duplicate stale retry",async()=>{
 const f=fixture(),payload={revision,changes:{unloadPercent:20,unloadCarryToSite:150},pettyCashAccountId:1};
 const result=await Promise.allSettled([editCityReceipt(f.db,9,payload,1),editCityReceipt(f.db,9,payload,1)]);
 assert.equal(result.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(result.find(r=>r.status==="rejected").reason.status,409);
 assert.equal(f.state.balance,850);assert.deepEqual(f.state.entries.map(e=>e.source).sort(),["PARCEL:9:unloadCarryToSite","PARCEL:9:unloadFee"]);
 assert.equal(f.state.parcel.receiverConsentedDeliveryFee,true);
 assert.ok(JSON.parse(f.state.parcel.manualFields).includes("unloadPercent"));
 assert.ok(f.locks>=3);
});
test("invalid change, missing account, wrong revision and settlement state fail safely",async()=>{
 const f=fixture();
 for(const changes of [{unknownField:1},{unloadPercent:101},{unloadCarryToSite:1.5},{receiverConsentedDeliveryFee:false}]){
  await assert.rejects(editCityReceipt(f.db,9,{revision,changes},1),{status:400});
 }
 await assert.rejects(editCityReceipt(f.db,9,{revision,changes:{unloadCarryToSite:150}},1),{status:400});
 assert.equal(f.state.balance,1000);assert.equal(f.state.entries.length,0);
 f.state.parcel.carrierSettled=true;
 await assert.rejects(editCityReceipt(f.db,9,{revision,changes:{carrierCityCost:200}},1),{status:409});
 assert.equal(f.state.parcel.carrierCityCost,undefined);
});
test("recorded freight prevents reassigning an existing historical carrier balance",async()=>{
 const f=fixture();
 await assert.rejects(editCityReceipt(f.db,9,{revision,changes:{carrierName:"new carrier"}},1),{status:409});
 assert.equal(f.state.parcel.carrierName,undefined);
});
