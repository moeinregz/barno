const test = require("node:test");
const assert = require("node:assert/strict");
const {defaultCarrierName} = require("../src/services/defaultCarrier");
test("warehouse overrides route, ambiguous routes fall back to general setting", async () => {
  const warehouse = {city:"قم", defaultCarrier:{name:"الف"}};
  const routes = [{defaultCarrier:{name:"ب"},defaultForCity:true},{defaultCarrier:{name:"ج"}}];
  const db = {
    unloadingWarehouse:{findMany:async()=>[warehouse]},
    baseUnloading:{findMany:async({where})=>where.destCity==="قم"?routes:[]},
    appSettings:{findUnique:async()=>({defaultCarrierName:"عمومی"})}
  };
  const parcel = {destinationHub:"قم - قم"};
  assert.equal(await defaultCarrierName(db,parcel),"الف");
  warehouse.defaultCarrier=null;
  assert.equal(await defaultCarrierName(db,parcel),"ب");
  routes[0].defaultForCity=false;
  assert.equal(await defaultCarrierName(db,parcel),"عمومی");
});
