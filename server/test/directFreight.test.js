const test = require("node:test");
const assert = require("node:assert/strict");
const {syncDirectFreight,registerDriver} = require("../src/services/directFreight");
test("one truck fare per direct batch and one driver on repeated saves", async () => {
  const people=[], ledger=[];
  const db={
    basePerson:{findFirst:async({where})=>people.find(p=>p.name===where.name),create:async({data})=>people.push(data)},
    baseCarrier:{findUnique:async({where})=>where.code==="58"?{id:756,name:"دربستی"}:null},
    baseLedgerEntry:{
      findFirst:async({where})=>ledger.find(e=>e.receiptNo===where.receiptNo),
      create:async({data})=>ledger.push({id:ledger.length,...data}),
      update:async({where,data})=>Object.assign(ledger[where.id],data),
    }
  };
  const first={id:1,warehouseExitMode:"DIRECT",warehouseExitDriver:"علی احمدی",warehouseExitBatch:"a",warehouseExitAt:new Date("2026-02-01T22:00Z")};
  await syncDirectFreight(db,{...first,warehouseExitMode:"CARRIER"},{truckFare:100},1);
  assert.equal(people.length+ledger.length,0);
  await registerDriver(db,"علی  احمدی");
  for (const truckFare of [100,100,150]) await syncDirectFreight(db,first,{truckFare,fares:[1,2]},1);
  assert.equal(ledger.length,1);
  assert.equal(ledger[0].partyKey,"k:756");
  assert.equal(ledger[0].amount,150);
  assert.equal(ledger[0].entryDate,"2026-02-02");
  await syncDirectFreight(db,{...first,warehouseExitBatch:"b"},{truckFare:150},1);
  assert.equal(ledger.length,2);
  assert.equal(people.length,1);
  assert.equal(people[0].role,"راننده");
});
