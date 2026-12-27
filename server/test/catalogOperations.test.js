const test=require("node:test");
const assert=require("node:assert/strict");
const {next}=require("../src/services/catalog");
const {price,carrier}=require("../src/services/tariffs");
const fields=require("../src/services/manualFields");
const {cityDefault}=require("../src/services/ambassadorFund");
const {computeAutoStage}=require("../src/utils/autoStage");

test("numeric codes ignore city-specific carrier aliases",()=>{
  assert.equal(next(["009","11-abc","20","2"]),"21");
  assert.equal(next([]),"1");
});
test("exact city overrides all-city rate, insurance and VAT use freight, extra is per receiver",()=>{
  const customer={insuranceGold:30000,vatPercent:10,extraPerReceiver:9000,perReceiverCost:80000};
  const rates=[{destCity:"همه شهرها",goodsName:"کالا",freight:100000,returnFreight:80000},{destCity:"تهران",goodsName:"کالا",freight:150000}];
  const p={receiverCity:"تهران - تهران",insuranceType:"GOLDEN",items:[{title:"کالا",quantity:2}]};
  const q=price(p,{customer,rates});
  assert.equal(q.freightCost,300000);
  assert.equal(q.insuranceCost,900);
  assert.equal(q.extraFreightCost,9000);
  assert.equal(q.vatCost,30000);
  assert.equal(price({...p,receiverCity:"رشت",isReturnLoad:true},{customer,rates}).freightCost,160000);
});
test("contract uses category and quantity and skips direct trucks",async()=>{
  const db={baseGoods:{findMany:async()=>[{name:"میز",category:"چوب"}]},baseCarrierContract:{findMany:async()=>[{destCity:"تهران",goodsName:"چوب",freight:500}]}};
  const p={carrierName:"صابر",receiverCity:"تهران",items:[{title:"میز",quantity:2}]};
  assert.equal(await carrier(db,p),1000);
  assert.equal(await carrier(db,{...p,warehouseExitMode:"DIRECT"}),null);
});
test("manual title survives sync, unedited phone and product code stay eligible",()=>{
  const change={items:[{title:"اصلاح",productCode:"123"}]};
  fields.record({items:[{title:"قدیم",productCode:"123"}]},change);
  assert(fields.saved(change).has("title"));
  assert(!fields.saved(change).has("productCode"));
  assert.deepEqual(fields.protect(change,{items:"[]",content:"قدیم",receiverPhone:"0912"}),{receiverPhone:"0912"});
});
test("province resolves a shared city name without guessing",()=>{
  const list=[{province:"الف",name:"شهر"},{province:"ب",name:"شهر"}];
  assert.equal(cityDefault(list,"شهر"),null);
  assert.equal(cityDefault(list,"شهر - ب"),list[1]);
});
test("return pickup must be distinct from dispatch",()=>{
  const p={isReturnLoad:true};
  assert.equal(computeAutoStage(p),1);
  p.receivedFromReceiver=true;
  assert.equal(computeAutoStage(p),2);
  assert.equal(computeAutoStage({...p,isSend:true}),3);
});

test("partner defaults and rates tolerate Persian spelling variants without mixing duplicate customers",async()=>{
  const {customerIndex,invoiceDefaults,setup}=require("../src/services/tariffs");
  const customer={name:"یک مشتری",code:"21",defInsurance:"GOLD",defDelivery:"AT_ADDRESS",defFreight:"POSTPAID",vatPercent:10,extraPerReceiver:12000,insuranceGold:30000};
  const partner={name:"يك‌مشتري"};
  const match=customerIndex([customer,{...customer,code:"22"}]);
  assert.equal(match(partner),null);
  assert.equal(match({...partner,externalCode:"21"}),customer);
  const db={
    baseCustomer:{findMany:async()=>[customer]},
    baseFreightRate:{groupBy:async()=>[{sender:customer.name}],findMany:async({where})=>where.sender===customer.name?[{goodsName:"کالا۱",destCity:"همه شهرها",postFreight:1200000}]:[]},
    freightIncrease:{findFirst:async()=>null}
  };
  const config=await setup(db,partner);
  assert.deepEqual(invoiceDefaults(config.customer),{paymentMethod:"POSTPAID",deliveryMethod:"AT_ADDRESS",insuranceType:"GOLDEN"});
  const q=price({items:[{title:"كالا 1",quantity:2}]},config);
  assert.deepEqual([q.freightCost,q.extraFreightCost,q.insuranceCost,q.vatCost],[2400000,12000,7200,240000]);
});
