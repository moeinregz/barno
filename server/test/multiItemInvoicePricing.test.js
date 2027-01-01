const test=require("node:test"),assert=require("node:assert/strict");
const {price,quoteDetails,incompleteTariff,apply}=require("../src/services/tariffs");
const {computeParcelTotal}=require("../src/utils/pricing");
const {invoiceTotals}=require("../src/utils/invoiceTotals");
const {edit}=require("../src/services/invoiceEntryPricing");
const cfg={customer:{insuranceNormal:20000,insuranceGold:30000,vatPercent:10,extraPerReceiver:9000},day:"2027-01-01",rates:[
 {id:1,destCity:"تهران",goodsName:"یخچال",freight:100000,postFreight:150000,returnFreight:80000},
 {id:2,destCity:"تهران",goodsName:"لباسشویی",freight:200000,postFreight:250000,returnFreight:120000},
 {id:3,destCity:"همه شهرها",goodsName:"یخچال",freight:99999}
]};
const a={title:"یخچال",quantity:2,goodsValue:1000000},b={title:"لباسشویی",quantity:3,goodsValue:3000000};
const p={receiverCity:"تهران - تهران",paymentMethod:"PREPAID",insuranceType:"NORMAL",items:[a,b],discount:1000};
test("2 different items: quantity-weighted line quotes, then VAT/insurance/extra once per receiver",()=>{
 const q=price(p,cfg);assert.deepEqual(q.lineFares,[200000,600000]);assert.equal(q.freightCost,800000);
 assert.equal(q.vatCost,80000);assert.equal(q.insuranceCost,1600);assert.equal(q.extraFreightCost,9000);
 assert.equal(computeParcelTotal({...p,...q}),889600);
 assert.equal(invoiceTotals([{...p,...q,goodsQuantity:5,trackingCode:"TEST-1"}]).parcelCount,5);
});
test("a third item/repeated product counts independently, postpaid and return prices remain separate",()=>{
 const q=price({...p,items:[a,b,{...a,quantity:1}]},cfg);assert.deepEqual(q.lineFares,[200000,600000,100000]);assert.equal(q.freightCost,900000);
 assert.equal(price({...p,paymentMethod:"POSTPAID"},cfg).freightCost,1050000);
 assert.equal(price({...p,isReturnLoad:true},cfg).freightCost,520000);
});
test("partial tariff never presents known items as complete; explicitly entered total is allowed",async()=>{
 const partial={...p,items:[a,{...b,title:"کالای نامشخص"}]};
 const q=price(partial,cfg);assert.equal(q.freightCost,null);assert.equal(q.partialTariff,true);assert.deepEqual(q.lineFares,[200000,null]);
 assert.deepEqual(q.missingTariffs,["کالای نامشخص"]);assert.equal(incompleteTariff(partial,q).status,400);
 await assert.rejects(apply({}, {...partial},cfg,1,{strictMulti:true}),{status:400});
 const custom={...partial,freightCost:750000};await apply({},custom,cfg,1,{strictMulti:true});
 assert.equal(custom.freightCost,750000);assert.equal(custom.vatCost,75000);assert.equal(custom.insuranceCost,1500);
});
test("edit a saved single-item receipt: adding another item updates previously automatic freight/VAT/insurance, extras once",()=>{
 const old={...p,items:[a],freightCost:200000,vatCost:20000,insuranceCost:400,extraFreightCost:9000};
 const q=edit(old,{items:[a,b],freightCost:old.freightCost,vatCost:old.vatCost,insuranceCost:old.insuranceCost,extraFreightCost:old.extraFreightCost},cfg);
 assert.deepEqual(q.patch,{freightCost:800000,vatCost:80000,insuranceCost:1600,extraFreightCost:9000});
 const manual={...old,freightCost:222000};
 assert.equal(edit(manual,{items:[a,b]},cfg).freightCost,222000);
 assert.equal(edit(manual,{items:[a,b]},cfg,{force:true}).freightCost,800000);
 assert.equal(edit(old,{items:[a,b]},cfg,{invoice:{paymentStatus:"PAID"}}).locked,true);
 assert.equal(edit({...old,foxproRowId:12},{items:[a,b]},cfg).locked,true);
});
test("same-quantity different item changes fare; zero goods value fallback is not stale",()=>{
 const old={...p,items:[a],freightCost:200000,vatCost:20000,insuranceCost:400,extraFreightCost:9000};
 assert.equal(edit(old,{items:[{...b,quantity:2}]},cfg).freightCost,400000);
 const q=price({...p,goodsValue:4000000},{...cfg,customer:{}});
 assert.equal(q.insuranceCost,4000);
 assert.equal(price({...p,goodsValue:0},{...cfg,customer:{}}).insuranceCost,0);
});
test("editing an unfinished new row never makes previous known tariff preview zero; final submission remains blocked",()=>{
 const {quotePreview}=require("../src/services/tariffs");
 const partial={...p,items:[a,{...b,title:"بدون تعرفه"}]};
 const q=price(partial,cfg);
 assert.equal(q.freightCost,null);
 assert.deepEqual(quotePreview(partial,cfg,q),{freightCost:200000,vatCost:20000,insuranceCost:400,extraFreightCost:9000});
 assert.equal(incompleteTariff(partial,q).status,400);
 const allUnknown={...p,items:[{...a,title:"بدون تعرفه"}]};assert.equal(incompleteTariff(allUnknown,price(allUnknown,cfg)).status,400);
 const blank={...p,items:[a,{title:"",quantity:1,goodsValue:123456}]};assert.equal(price(blank,cfg).freightCost,200000);
});
