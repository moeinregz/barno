const test = require('node:test');
const assert = require('node:assert/strict');
const {saveIncrease,validate} = require('../src/services/freightIncreases');
const {setup,price,apply} = require('../src/services/tariffs');
const period={sender:"الف",fromDate:"2026-06-01",toDate:"2026-06-30",percent:12.5};
const parcel={receiverCity:"یزد",items:[{title:"کارتن",quantity:2}]};
const rate={destCity:"یزد",goodsName:"کارتن",freight:1000,postFreight:2000,returnFreight:800};
function fixture(){
 const rows=[];
 const db={
   $transaction:fn=>fn(db),
   baseCustomer:{findMany:()=>[],updateMany:()=>({count:1})},
   baseFreightRate:{groupBy:()=>[],findMany:()=>[rate],count:()=>1},
   freightIncrease:{
     create:({data})=>rows.push({...data,id:rows.length+1}),
     findFirst:({where:w})=>rows.find(r=>r.sender===w.sender && r.id!==w.id?.not && r.fromDate<=w.fromDate.lte && r.toDate>=w.toDate.gte),
     findUnique:({where})=>rows.find(r=>r.id===where.id),
     update:({where,data})=>Object.assign(rows.find(r=>r.id===where.id),data)
   }
 };
 return db;
}
test("company window uses both endpoints, expires, and is isolated by sender", async()=>{
 const db=fixture();
 await saveIncrease(db,period,3);
 for(const [date,expected] of [["2026-05-31",2000],["2026-06-01",2250],["2026-06-30",2250],["2026-07-01",2000]]){
   const config=await setup(db,"الف",date);
   assert.equal(price(parcel,config).freightCost,expected);
   const p={...parcel};
   await apply(db,p,config,1);
   assert.equal(p.freightCost,expected);
   assert.equal(price(parcel,await setup(db,"ب",date)).freightCost,2000);
 }
 const config=await setup(db,"الف",period.fromDate);
 assert.equal(price({...parcel,paymentMethod:"POSTPAID"},config).freightCost,4500);
 assert.equal(price({...parcel,isReturnLoad:true},config).freightCost,1800);
 assert.equal(price({...parcel,receiverCity:"تهران",freightCost:350},config).freightCost,350);
 assert.equal(rate.freight,1000);
});
test("reject overlaps, allow editing a window and contiguous periods",async()=>{
 const db=fixture();
 await saveIncrease(db,period,1);
 await assert.rejects(saveIncrease(db,{...period,fromDate:period.toDate},1),{status:409});
 await saveIncrease(db,{...period,percent:25},1,1);
 assert.equal(price(parcel,await setup(db,'الف',period.toDate)).freightCost,2500);
 await saveIncrease(db,{...period,fromDate:'2026-07-01',toDate:'2026-08-02'},1);
 await saveIncrease(db,{...period,sender:"ب"},1);
 db.baseFreightRate.count=()=>0;
 await assert.rejects(saveIncrease(db,{...period,sender:"ج"},1),{status:409});
});
test("invalid dates and percentages cannot be saved",()=>{
 for(const patch of [{fromDate:'2026-02-29'},{toDate:'2025-12-30'},{percent:0},{percent:-2},{percent:2.125},{sender:""}])
   assert.throws(()=>validate({...period,...patch}),{status:400});
});
