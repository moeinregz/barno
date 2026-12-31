const test=require('node:test');
const assert=require('node:assert/strict');
const {carrierLine,unloadingLine}=require('../src/services/shipmentLedger');
const {choose}=require('../src/services/warehouseMatch');
const {invoiceAmount}=require('../src/utils/invoiceTotals');
const {price}=require('../src/services/tariffs');

test('active warehouse by default, explicit carrier, previous link and exclusions',()=>{
  const rows=[{id:1,active:false},{id:2,defaultForCity:true},{id:3,originCarrier:'باربری الف'}].map(r=>({...r,city:'کرمان',province:'کرمان'}));
  const p={destinationHub:'کرمان - کرمان'};
  assert.equal(choose(rows,p).id,2);
  assert.equal(choose(rows,{...p,carrierName:'باربري الف'}).id,3);
  assert.equal(choose(rows,{...p,unloadingWarehouseId:3}).id,3);
  assert.equal(choose(rows,p,new Set([2,3])),null);
});
test('declared replaces contract once, city receivable reduces debt and direct fare is separate',()=>{
 const p={carrierFreightCost:500,declaredCarrierFreightCost:400,carrierOtherCosts:20,carrierCityCost:80};
 assert.equal(carrierLine(p).amount,340);
 assert.equal(carrierLine(p).difference,-100);
 assert.equal(carrierLine({...p,declaredCarrierFreightCost:null}).amount,440);
 assert.equal(carrierLine({...p,declaredCarrierFreightCost:0}).amount,-60);
 assert.equal(carrierLine({...p,warehouseExitMode:'DIRECT'}).amount,-60);
});
test('unloader uses declared freight and local delivery only',()=>{
 const p={declaredCarrierFreightCost:1250,freightCost:10000,unloadCarryToSite:10,unloadCarryToTrip:100};
 assert.equal(unloadingLine(p,{floorPercent:5}).amount,73);
 assert.equal(unloadingLine({...p,unloadPercent:0},{floorPercent:5}).amount,10);
});
test('sender pays extras once for prepaid and postpaid',()=>{
 const p={freightCost:300,waitingCost:50,outOfCityExtraFreightCost:200,unloadCarryToTrip:60};
 assert.equal(invoiceAmount([p]),610);
 assert.equal(invoiceAmount([{...p,paymentMethod:'POSTPAID'}]),310);
});
test('per product quote agrees with receiver fare and includes quantity',()=>{
 const config={rates:[{goodsName:'الف',destCity:'قم',freight:10},{goodsName:'ب',destCity:'قم',freight:40}]};
 const p={receiverCity:'قم',items:[{title:'الف',quantity:2},{title:'ب',quantity:3}]};
 assert.deepEqual(p.items.map(item=>price({...p,items:[item]},config).freightCost),[20,120]);
 assert.equal(price(p,config).freightCost,140);
});
