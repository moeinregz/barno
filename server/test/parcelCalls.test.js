const test = require("node:test");
const assert = require("node:assert/strict");
const db = {
  parcel: {findUnique: async () => ({id:7,carrierName:"الف",receiverCity:"قم",issues:[],calls:[]}),
    update: async () => ({id:7,invoice:{invoiceNumber:"100"}})},
  baseLedgerEntry: {findMany:async ({where}) => where.kind==="RECEIVER"
    ? [{amount:200,entryType:"EXTRA_PAYMENT"}] : [{kind:"CARRIER",partyKey:"k:3",id:9}],deleteMany:async()=>{}},
  baseCarrier:{findMany: async()=>[{id:3,name:"الف",cityName:"قم"}]},
  unloadingWarehouse:{findMany: async()=>[{id:5,city:"قم",province:"قم"}]},
  fundTransaction:{findFirst:async()=>null,deleteMany:async()=>{}},
  parcelCall:{create:async ({data})=>data},
  $transaction:cb=>cb(db)
};
require.cache[require.resolve("../src/config/prisma")]={exports:db};
const controller=require("../src/controllers/parcelCalls.controller");
const req={params:{parcelId:"7"},user:{id:1},body:{text:"تماس",causes:["EXTRA_PAYMENT"],extraPayment:200,previousExtraPayment:200}};
function response(){return {code:200,status(n){this.code=n;return this},json(data){this.body=data}}}
test("create call then reload accounts and receiver balance", async()=>{
  const created=response();
  await controller.addCall(req,created);
  assert.equal(created.code,201);
  for(const handler of [controller.get,controller.saveInfo]){
    const res=response();
    await handler(req,res);
    assert.equal(res.code,200);
    const info=res.body.info;
    assert.equal(info.extraPayment,200);
    assert.equal(info.accounts.CARRIER[0].key,"k:3");
    assert.equal(info.accounts.UNLOADER[0].key,"w:5");
    assert.equal(info.damageAccounts.CARRIER,"k:3");
  }
});
