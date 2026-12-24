const test = require("node:test");
const assert = require("node:assert/strict");
const { post, updateExpenses } = require("../src/services/pettyCash.service");

function ledger(balance = 0) {
  const entries = [];
  const parcel = { id: 8, trackingCode: "TK8", receiverName: "گیرنده" };
  const db = {
    $queryRaw: async () => [],
    parcel: { findUnique: async () => parcel, update: async ({data}) => Object.assign(parcel, data) },
    pettyCashAccount: {
      updateMany: async ({where, data}) => {
        if (where.id !== 1 || balance < where.balance?.gte) return {count:0};
        balance += data.balance.increment;
        return {count:1};
      }
    },
    pettyCashEntry: {
      create: async ({data}) => { entries.push(data); return data; },
      groupBy: async ({where}) => [{accountId:1, _sum:{amount: entries.filter(e=>e.source===where.source).reduce((sum,e)=>sum+e.amount,0)}}]
    }
  };
  return { db, entries, balance:()=>balance };
}

test("Manual expenses can overdraw zero cash; partial and excess deposits post only once each", async () => {
  const {db, balance, entries} = ledger();
  for (const [amount, expected] of [[-500,-500],[-100,-600],[200,-400],[400,0],[-250,-250],[700,450]]) {
    await post(db,1,amount,{title:amount>0?"شارژ":"هزینه"});
    assert.equal(balance(),expected);
  }
  assert.deepEqual(entries.map(e=>e.amount),[-500,-100,200,400,-250,700]);
});

test("Warehouse and arrival costs preserve source, ignore unchanged saves and credit corrections against debt",async()=>{
  const {db, balance, entries} = ledger(100);
  const save = data => updateExpenses(db,8,data,1,7,undefined,{required:true});
  await save({carrierOtherCosts:400});
  await save({carrierOtherCosts:400});
  await save({waitingCost:150});
  assert.equal(balance(),-450);
  await save({carrierOtherCosts:200});
  assert.equal(balance(),-250);
  await post(db,1,300,{title:"شارژ"});
  assert.equal(balance(),50);
  assert.deepEqual(entries.map(e=>e.amount),[-400,-150,200,300]);
  assert.equal(entries[0].source,entries[2].source);
  assert.equal(entries[1].source,"PARCEL:8:waitingCost");
});

test("Missing, invalid or unselected required funds still reject without an entry", async()=>{
  const {db,entries} = ledger();
  for (const id of [null,0,2]) {
    await assert.rejects(updateExpenses(db,8,{waitingCost:30},id,7,undefined,{required:true}),{status:400});
  }
  assert.equal(entries.length,0);
});
