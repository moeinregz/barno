const test=require('node:test');
const assert=require('node:assert/strict');
const {price,quote,exactRoute,apply}=require('../src/services/tariffs');
const {invoiceTotals}=require('../src/utils/invoiceTotals');
const {due,line,reward}=require('../src/services/operatingReport');
const {shipmentFilters}=require('../src/utils/shipmentFilters');
const sample={receiverCity:"یزد - یزد",items:[{title:"یخچال",quantity:1}]};
const base={id:1,destCity:"یزد",goodsName:"یخچال",freight:10000000,postFreight:12000000,returnFreight:8000000};
test("tariffs distinguish three payment scenarios and percentage increase",()=>{
 const config={rates:[base],customer:{freightRise:10,vatPercent:10}};
 assert.equal(price(sample,config).freightCost,11000000);
 assert.equal(price({...sample,paymentMethod:"POSTPAID"},config).freightCost,13200000);
 assert.equal(price({...sample,isReturnLoad:true,paymentMethod:"POSTPAID"},config).freightCost,8800000);
 assert.equal(price({...sample,isReturnLoad:true},config).vatCost,880000);
 assert.equal(price({...sample,freightCost:100}, {customer:{freightRise:20}}).freightCost,120);
});
test("dated carrier contracts revert to base rate and never partially quote unmatched items",()=>{
 const rates=[base,{...base,id:2,risePercent:50,fromDate:"2026-01-01",toDate:"2026-01-30"}];
 assert.equal(quote(sample,rates,"freight",0,"2026-01-30"),15000000);
 assert.equal(quote(sample,rates,"freight",0,"2026-01-31"),10000000);
 assert.equal(quote({...sample,items:[...sample.items,{title:"کارتن"}]},rates,"freight"),null);
});
test("postpaid amount excluded from partner debt including fallback goods value",()=>{
 const p={...sample,paymentMethod:"POSTPAID",freightCost:12000000,carrierFreightCost:3000000,goodsValue:100000000};
 assert.equal(due(p,"CARRIER"),9000000);
 assert.equal(due(p,"OFFICE"),12000000);
 assert.equal(invoiceTotals([p]).totalAmount,0);
 assert.equal(invoiceTotals([p,{freightCost:10000000}]).totalAmount,10000000);
 assert.equal(invoiceTotals([{goodsValue:1000000}]).totalAmount,0);
});
test("company overrides exact same-city warehouse only for matching delivery option",async()=>{
 const list=[{id:1,city:"نور",province:"مازندران"},{id:2,city:"رشت",province:"گیلان"}];
 const db={unloadingWarehouse:{findMany:()=>list,findUnique:({where})=>list.find(w=>w.id===where.id)},baseCustomer:{findMany:({where})=>where.name==="A"?[{routingRules:JSON.stringify([{city:"نور",method:"AT_ADDRESS",id:2}])}]:[]}};
 assert.equal((await exactRoute(db,"نور","AT_ADDRESS","A")).id,2);
 assert.equal((await exactRoute(db,"نور","AT_TERMINAL","A")).id,1);
 assert.equal((await exactRoute(db,"نور - مازندران","AT_ADDRESS","B")).id,1);
});
test("operational margin and employee bonus use assignment, delivery and threshold",async()=>{
 const p={...sample,deliveryMethod:"AT_ADDRESS",invoice:{registeredAt:new Date("2026-01-15"),createdByUserId:1},carrierFreightCost:3000000,declaredCarrierFreightCost:3000000,unloadPercent:5};
 await apply({},p,{customer:{taxPercent:1},rates:[base]},1);
 const row=line(p,new Map());
 assert.equal(row.profit,6750000);
 const plan={starts:"2026-01-01",ends:"2026-01-30",userId:1,duty:"SUPPORT",province:"یزد",unit:100,address:20,terminal:0,threshold:50,bonus:500,fixedCost:1000};
 assert.equal(reward(plan,[row]).pay,620);
 assert.equal(reward({...plan,threshold:67.5},[row]).pay,120);
 assert.equal(reward({...plan,duty:"RECEIPT"},[row]).pay,0);
 assert.equal(reward({...plan,duty:"REGISTER"},[row]).pay,620);
 assert.equal(reward({...plan,province:"فارس"},[row]).count,0);
});
test("settlement filter supports both boolean values",()=>{
 for(const flag of [0,1])assert.ok(shipmentFilters({settleByUnloader:String(flag)}).some(c=>c.settleByUnloader===Boolean(flag)));
});
test("company city default wins even with a local depot and no map coordinates",async()=>{
 const rules=[{city:"نور",method:"",id:2},{city:"نور - مازندران",method:"AT_ADDRESS",id:3}];
 const db={baseCustomer:{findMany:()=>[{routingRules:JSON.stringify(rules)}]},unloadingWarehouse:{
   findUnique:({where})=>({id:where.id}),findMany:()=>{throw Error("unexpected distance search")}
 }};
 assert.equal((await exactRoute(db,"نور - مازندران","AT_TERMINAL","شرکت")).id,2);
 assert.equal((await exactRoute(db,"نور - مازندران","AT_ADDRESS","شرکت")).id,3);
 assert.equal((await exactRoute(db,"نور","AT_ADDRESS","شرکت")).id,2);
});
