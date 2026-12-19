const test = require("node:test");
const assert = require("node:assert/strict");
const { list, cityDefault } = require("../src/services/ambassadorFund");
const { updateExpenses } = require("../src/services/pettyCash.service");

test("ambassador costs use existing cash entries and preserve the city assignment", async () => {
  const p = { id: 8, receiverName: "گیرنده", receiverCity: "کرج", trackingCode: "18", invoice: {invoiceNumber:"100"} };
  const city = { name: "كرج", ambassador: "احمدی" };
  const payments = [];
  const db = {
    $queryRaw: async () => [],
    baseCity: { findMany: async () => [city] },
    parcel: { findUnique: async () => p, update: async ({data}) => Object.assign(p,data), findMany: async () => [p] },
    pettyCashAccount: { updateMany: async () => ({ count: 1 }) },
    pettyCashEntry: {
      create: async ({data}) => payments.push({...data, account:{name:"تنخواه"}, createdAt:new Date()}),
      groupBy: async () => [{accountId:1, _sum:{amount:payments.reduce((sum,e)=>sum+e.amount,0)}}],
      findMany: async () => payments,
    },
  };
  const save = n => updateExpenses(db, 8, {ambassadorCost:n}, 1, 7, undefined, { required:true });
  await save(1000);
  city.ambassador = "جدید";
  await save(1000);
  await save(1200);
  await save(800);
  const [row] = await list(db);
  assert.equal(row.name,"احمدی");
  assert.equal(row.amount,800);
  assert.deepEqual(row.payments.map(e=>e.amount), [1000,200,-400]);
  assert.equal(payments.length,3);
  assert.equal(cityDefault([{name:"کرج - الف"},{name:"کرج - ب"}],"کرج"), null);
});
