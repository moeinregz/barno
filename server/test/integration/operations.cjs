// Run explicitly against an empty, disposable local schema with catalog-upgrade applied.
// Creates fixtures, including an administrator. Never run against production.
const local=require('module').createRequire(require.resolve('../../package.json'))
if(!/^mysql:\/\/[^/]+@127\.0\.0\.1:\d+\/barno_ops$/.test(process.env.DATABASE_URL||''))throw Error('Requires local scratch database barno_ops')
process.env.JWT_SECRET=require('crypto').randomUUID()
process.env.SMS_ENABLED='false'
const db=local('./src/config/prisma'),app=local('./src/app'),assert=require('node:assert/strict')
let token,calls=0
const api=async(path,body,code=200,method=body?'PUT':'GET')=>{
 const r=await fetch('http://127.0.0.1:'+srv.address().port+'/api/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const value=await r.json();calls++
 if(code!==r.status)throw Error(path+' '+r.status+JSON.stringify(value).slice(0,200))
 return value
}
const srv=app.listen(0,'127.0.0.1',async()=>{
try{
const key=Date.now()+'',name='شرکت '+key,carrier='باربری'+key,city='شهر'+key,province='تهران'
const u=await db.user.create({data:{username:key,password:'none',name:'tester',role:'ADMIN'}})
token=local('jsonwebtoken').sign({id:u.id,role:u.role,name:u.name},process.env.JWT_SECRET)
const partner=await db.partnerCompany.create({data:{name,apiKey:key}})
await db.baseCustomer.create({data:{code:key,name,notes:'نمونه',address:'نشانی'}})
const c=await db.baseCarrier.create({data:{code:key,name:carrier,cityName:city}})
const inv=await db.invoice.create({data:{invoiceNumber:key,senderName:name,companyName:name,partnerCompanyId:partner.id,approvalStatus:'APPROVED',pendingFoxproEntry:false}})
const w=await db.unloadingWarehouse.create({data:{city,province,defaultCarrierCode:key,floorPercent:7,unloadOperatorName:'متصدی',phone:'123',defaultForCity:true}})
await db.unloadingWarehouse.create({data:{city,province,originCarrier:'پشتیبان',floorPercent:33}})
const p=await db.parcel.create({data:{invoiceId:inv.id,isReturnLoad:true,trackingCode:key,receiverCity:city,receiverName:'test',carrierName:carrier,carrierReceiptUrl:'/uploads/sample.jpg',stage:1,receiverPhone:'09120000000',carrierFreightCost:3000,declaredCarrierFreightCost:4000,carrierCityCost:600,unloadCarryToSite:40,paymentMethod:'POSTPAID',freightCost:50000}})
const url='crm/parcels/'+p.id
const flags=(body,code)=>api(url+'/flags',{...body,sendSms:false},code)
const exit=async leg=>(await api('parcels/warehouse-exit/pending?search='+key+'&leg='+leg)).items
const stock=async()=>JSON.stringify(await api('overview/warehouse-stock?search='+key)).includes(key)
assert.equal((await exit('incoming')).length,0);assert.equal(await stock(),false)
const d=(await api(url)).parcel
assert.equal(d.operatorContact,'متصدی · 123');assert.equal(d.defaultUnloadPercent,7);assert.equal(d.senderNote,'نمونه')
assert.equal(d.postDue,50000)
await api('operations/parcels/'+p.id+'/arrival-issue',{resolved:false})
await api('operations/parcels/'+p.id+'/arrival-issue',{resolved:true},400)
assert((await api('arrivals?arrivalIssues=1')).rows.some(r=>r.id===p.id))
assert.equal((await flags({receivedFromReceiver:true})).row.stage,2)
assert.equal((await flags({isSend:true})).row.stage,3)
assert.equal((await flags({arrivedAtDestination:true})).row.stage,4)
await flags({isTahvil:true},409)
assert.equal((await exit('incoming'))[0].carrierReceiptUrl,'/uploads/sample.jpg')
assert.equal(await stock(),false)
let request='operations/warehouse-exits/'+p.id+'/item-correction'
await api(request,{description:'test'},201,'POST')
assert((await api(request,{description:'test'},201,'POST')).duplicate)
await api('operations/warehouse-exits/'+p.id+'/receive',{driver:'الف',mode:'CARRIER'})
assert.equal(await stock(),true);assert.equal((await exit('stored')).length,1)
await api('operations/warehouse-exits',{ids:[p.id],driver:'ب',mode:'CARRIER'},200,'POST')
assert.equal((await exit('stored')).length,0)
assert.equal((await flags({isTahvil:true})).row.stage,5)
const account=async(kind,k)=>(await api('admin/finance/'+kind)).rows.find(x=>x.key===k)
assert.equal((await account('carriers','k:'+c.id)).debt,3400)
assert.equal((await account('unloadings','w:'+w.id)).debt,320)
const received=await api('parcels/warehouse-exit/registered?leg=returns&search='+key)
assert.equal(received.items[0].returnSenderDriver,'ب')
assert.equal(received.items[0].returnDriver,'الف')
const damage={blames:['CARRIER'],causes:['DAMAGED'],damageAmount:'300',problem:true}
await api('parcel-calls/'+p.id+'/info',damage)
await api('parcel-calls/'+p.id+'/info',damage)
assert.equal((await account('carriers','k:'+c.id)).debt,3100)
await api('parcel-calls/'+p.id+'/info',{...damage,resolved:true},422)
await db.parcel.update({where:{id:p.id},data:{notes:'رسید تست'}})
await api('operations/parcels/'+p.id+'/arrival-issue',{resolved:true})
await api('parcel-calls/'+p.id+'/info',{...damage,resolved:true})
await api('admin/finance/ledger?kind=carriers&partyKey=k:'+c.id)
const newW=(await api('admin/base-tables/unloadingWarehouses',{province,city,active:true,defaultForCity:true,unloadName:'زاپاس'},201,'POST')).row
assert.equal((await db.unloadingWarehouse.findUnique({where:{id:w.id}})).defaultForCity,false)
const route=()=>local('./src/services/tariffs').exactRoute(db,city+' - '+province,'AT_TERMINAL',name)
assert.equal((await route()).id,newW.id)
await api('admin/base-tables/unloadingWarehouses/'+newW.id,{province,city,active:false,unloadName:'زاپاس'})
assert.notEqual((await route()).id,newW.id)
const normal=await db.parcel.create({data:{invoiceId:inv.id,trackingCode:'r'+key,receiverCity:city,receiverName:'test',stage:1,receiverPhone:'09120000000'}})
await api('operations/warehouse-exits/'+normal.id+'/carrier',{carrier})
assert.equal((await db.parcel.findUnique({where:{id:normal.id}})).unloadingWarehouseId,w.id)
await api('parcel-calls/'+normal.id+'/calls',{text:'مرجوعی آزمایشی',result:'ANSWERED',hasRefund:true},201,'POST')
const refund=await db.parcel.findUnique({where:{id:normal.id}})
assert.equal(refund.isReturnLoad,true);assert.equal(refund.stage,1)
assert.equal((await exit('incoming')).length,0)
assert((await api('arrivals?returnLoad=1&sent=0')).rows.some(r=>r.id===normal.id))
console.log('OK',calls)
}catch(e){console.error(e);process.exitCode=1}finally{srv.close();await db.$disconnect()}
})
