const test=require("node:test");
const assert=require("node:assert/strict");
const {grouped,allocation,pay,receipts}=require("../src/services/partyFinance");
const date=new Date("2026-12-01T00:00:00Z");
const carrier={id:1,code:"001",name:"باربری نمونه",cityName:"تهران",personId:8,person:{name:"شخص"}};
const parcel={id:10,invoiceId:1,invoice:{registeredAt:date},updatedAt:date,trackingCode:"CRG-A",receiverName:"گیرنده",receiptNumber:"123",
 carrierName:carrier.name,receiverCity:"تهران",carrierFreightCost:100,declaredCarrierFreightCost:150,carrierSettled:false,
 assignedCarrierCode:"001",issueCauses:'["DAMAGED"]',issueBlames:'["CARRIER"]',damageAmount:20,postCollector:"CARRIER",postReceivedAt:date,postReceivedAmount:80};
test("grouping preserves ledger account identities and aggregates only stable person id",()=>{
 const base=[{key:"k:1",name:"A",cityName:"تهران",personId:8,personName:"شخص"},{key:"k:2",name:"B",cityName:"کرج",personId:8,personName:"شخص"},{key:"k:3",name:"C",cityName:"تهران",personId:9,personName:"شخص"}];
 const rows=grouped(base.map(a=>({...a,accrual:100,payments:20,settled:20,damage:5,contract:80,declared:100})),base,
 [{partyKey:"k:1",receiverCollections:80},{partyKey:"k:2",receiverCollections:null}]);
 assert.equal(rows.length,2);
 const p=rows.find(r=>r.key==="p:8");assert.deepEqual(p.accountKeys,["k:1","k:2"]);
 assert.equal(p.cityCount,2);assert.equal(p.received,undefined);assert.equal(p.receiverCollections,80);assert.equal(p.debt,150);
});
test("receipt ledger applies actual own payment/damage/receipt; blocks unallocated legacy rows",()=>{
 const row={partyKey:"k:1",amount:150};
 const a=allocation(row,parcel,[{id:1,partyKey:"k:1",entryType:"DAMAGE",receiptNo:"CRM-DAMAGE:10",amount:20},
 {id:2,partyKey:"k:1",entryType:"PAYMENT",receiptNo:"FIN-PAY:10:abc",amount:50},
 {id:3,partyKey:"k:1",entryType:"RECEIPT",trackingCode:"CRG-A",amount:10}],{personId:8},"CARRIER");
 assert.equal(a.remaining,90);assert.equal(a.canPay,true);
 assert.equal(allocation(row,parcel,[{id:4,partyKey:"k:1",entryType:"PAYMENT",receiptNo:"123",amount:10}],{personId:8},"CARRIER").remaining,null);
 assert.equal(allocation(row,{...parcel,warehouseExitMode:"DIRECT"},[],{personId:8},"CARRIER").canPay,false);
 assert.equal(allocation(row,{...parcel,unloadingWarehouseId:1,unloadingOperatorPersonId:9},[],{personId:8},"UNLOADING").canPay,false);
});
function fake(){
 let p=structuredClone(parcel),ledger=[{id:1,kind:"CARRIER",partyKey:"k:1",entryType:"DAMAGE",receiptNo:"CRM-DAMAGE:10",amount:20,trackingCode:p.trackingCode}];
 let queue=Promise.resolve();
 const db={
  baseCarrier:{findMany:async()=>[carrier]},
  parcel:{findMany:async()=>[structuredClone(p)],findUnique:async()=>structuredClone(p),
    updateMany:async({where,data})=>{if(where.id!==p.id||+where.updatedAt!==+p.updatedAt||p.carrierSettled)return {count:0};Object.assign(p,data);return {count:1};}},
  baseLedgerEntry:{findMany:async()=>structuredClone(ledger),findFirst:async({where})=>ledger.find(e=>e.kind===where.kind&&e.receiptNo===where.receiptNo&&e.entryType===where.entryType),
    create:async({data})=>{const e={id:ledger.length+1,...data};ledger.push(e);return e;}},
  $transaction:(fn,options)=>{assert.equal(options.isolationLevel,"Serializable");const next=queue.then(()=>fn(db));queue=next.catch(()=>{});return next;}
 };
 return {db,get p(){return p},get ledger(){return ledger}};
}
test("receipt payment validates revision, exact party, remaining, retries; serializable concurrent claims do not overpay",async()=>{
 const f=fake();const {rows}=await receipts(f.db,"CARRIER","0000-01-01","9999-12-31","p:8");
 const row=rows[0]; assert.equal(row.remaining,130);assert.equal(row.receiverCollections,80);
 const b={partyKey:"k:1",version:row.version,requestKey:"unique-a",amount:60,date:"2026-12-01"};
 const attempts=await Promise.allSettled([pay(f.db,"CARRIER",10,b,7),pay(f.db,"CARRIER",10,{...b,requestKey:"unique-b"},7)]);
 assert.equal(attempts.filter(x=>x.status==="fulfilled").length,1);assert.equal(f.ledger.filter(e=>e.entryType==="PAYMENT").length,1);
 assert.equal((await pay(f.db,"CARRIER",10,b,7)).idempotent,true);
 const [fresh]=(await receipts(f.db,"CARRIER","0000-01-01","9999-12-31","p:8")).rows;
 assert.equal(fresh.remaining,70);
 await assert.rejects(pay(f.db,"CARRIER",10,{...b,version:fresh.version,requestKey:"too-big",amount:71},7),{status:409});
 await pay(f.db,"CARRIER",10,{...b,version:fresh.version,requestKey:"finish",amount:70},7);
 assert.equal(f.p.carrierSettled,true);assert.equal(f.ledger.filter(e=>e.entryType==="PAYMENT").reduce((n,e)=>n+e.amount,0),130);
});

test("unknown legacy receipt with no charge remains visible across its actual cities",()=>{
 const groups=require("../src/services/partyFinance").grouped([],[],[
  {partyKey:"n:legacy",partyName:"Legacy",cityName:"Tehran",receiverCollections:null},
  {partyKey:"n:legacy",partyName:"Legacy",cityName:"Shiraz",receiverCollections:null}
 ]);
 assert.equal(groups.length,1);assert.equal(groups[0].personId,null);
 assert.deepEqual(groups[0].cities,["Tehran","Shiraz"]);assert.equal(groups[0].accrual,0);
 assert.equal(groups[0].receiverCollections,null);
});

test("city aliases show configured persons without moving historical official-account amounts",async()=>{
 const alias={...carrier,id:2,code:"001-city-"+"a".repeat(24),cityName:"کرج",personId:9,person:{name:"شخص دوم"}};
 const db={baseCarrier:{findMany:async({where})=>where.NOT?[carrier]:[alias]}};
 const {directory}=require("../src/services/partyFinance");
 const {exactCityCarrier}=require("../src/services/partyDirectory.service");
 const accounts=await directory(db,"CARRIER");
 const rows=grouped([{key:"k:1",name:carrier.name,accrual:150,settled:0}],accounts,[]);
 assert.equal(rows.find(r=>r.key==="p:8").accrual,150);
 assert.equal(rows.find(r=>r.key==="p:9").accrual,0);
 assert.deepEqual(rows.find(r=>r.key==="p:9").accountKeys,["k:2"]);
 assert.equal((await exactCityCarrier(db,"001",{city:"کرج",province:"البرز"})).id,2);
 assert.equal(await exactCityCarrier(db,"001",{city:"تهران",province:"تهران"}),null);
 db.parcel={findMany:async()=>[structuredClone({...parcel,assignedCarrierId:2,assignedCarrierCode:alias.code}),structuredClone({...parcel,id:11,assignedCarrierCode:null})]};
 const entries=await require("../src/services/shipmentLedger").entries(db,"CARRIER","0000-01-01","9999-12-31");
 assert.deepEqual(entries.map(e=>e.partyKey),["k:2","k:1"]);
});
