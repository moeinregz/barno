const test=require('node:test'),assert=require('node:assert/strict');
const company={id:1,name:'شرکت تست',externalCode:'1',havaleSource:'NONE'};
const customer={name:company.name,code:'1',insuranceNormal:20000,vatPercent:10,extraPerReceiver:9000,routingRules:null};
const rates=[{id:1,destCity:'تهران',goodsName:'یخچال',freight:100000},{id:2,destCity:'تهران',goodsName:'لباسشویی',freight:200000}];
let saved=null;
const fake={partnerCompany:{findUnique:async()=>company},baseCustomer:{findMany:async()=>[customer]},
 baseFreightRate:{groupBy:async()=>[{sender:company.name}],findMany:async()=>rates},freightIncrease:{findFirst:async()=>null},
 unloadingWarehouse:{findMany:async()=>[]},parcel:{findUnique:async()=>null},
 invoice:{findUnique:async()=>null,create:async({data})=>{saved=data;return {id:1,...data,parcels:data.parcels.create};}}};
const id=require.resolve('../src/config/prisma');
require.cache[id]={id,filename:id,loaded:true,exports:fake};
const {createInvoiceInternal}=require('../src/controllers/invoice.controller');
const {invoiceTotals}=require('../src/utils/invoiceTotals');
test('actual invoice registration persists one receiver, both item quantities, exact price and aggregated expenses',async()=>{
 const body={invoiceNumber:'TEST-101',parcels:[{receiverName:'تست',receiverPhone:'09120000000',receiverCity:'تهران - تهران',destinationHub:'TEHRAN',items:[{title:'یخچال',quantity:2,goodsValue:1000000},{title:'لباسشویی',quantity:3,goodsValue:3000000}],paymentMethod:'PREPAID',goodsQuantity:1,insuranceType:'NORMAL',discount:1000}]};
 const invoice=await createInvoiceInternal({body,partnerCompanyId:1,approvalStatus:'APPROVED',createdByUserId:5});
 assert.equal(saved.parcels.create.length,1);const p=invoice.parcels[0];
 assert.equal(JSON.parse(p.items).length,2);assert.equal(p.goodsQuantity,5);assert.equal(p.goodsValue,4000000);
 assert.equal(p.freightCost,800000);assert.equal(p.vatCost,80000);assert.equal(p.extraFreightCost,9000);assert.equal(p.insuranceCost,1600);
 assert.equal(invoiceTotals(invoice.parcels).totalAmount,889600);
});
test('actual registration refuses partial tariff without manually supplied total, no saved invoice',async()=>{
 saved=null;
 const body={invoiceNumber:'TEST-102',parcels:[{receiverName:'تست',receiverPhone:'09120000000',receiverCity:'تهران - تهران',destinationHub:'TEHRAN',items:[{title:'یخچال',quantity:2},{title:'بدون تعرفه',quantity:3}],paymentMethod:'PREPAID'}]};
 await assert.rejects(createInvoiceInternal({body,partnerCompanyId:1,approvalStatus:'APPROVED',createdByUserId:5}),{status:400});
 assert.equal(saved,null);
});
test('registration refuses a new empty row before any write',async()=>{
 saved=null;
 const body={invoiceNumber:'TEST-103',parcels:[{receiverName:'تست',receiverPhone:'09120000000',receiverCity:'تهران',destinationHub:'TEHRAN',items:[{title:'یخچال',quantity:1},{title:'',quantity:1}]}]};
 await assert.rejects(createInvoiceInternal({body,partnerCompanyId:1,approvalStatus:'APPROVED',createdByUserId:5}),{status:400});
 assert.equal(saved,null);
});
