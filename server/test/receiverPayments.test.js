const test = require("node:test");
const assert = require("node:assert/strict");
const { balance, reconcile, list } = require("../src/services/receiverPayments");

test("receiver entries are isolated by parcel, deduplicated and corrected by difference", async () => {
  const entries = [];
  const db = {
    baseLedgerEntry: {
      findMany: async ({ where }) => entries.filter(e => e.kind === where.kind && (!where.partyKey || where.partyKey === e.partyKey)),
      create: async ({ data }) => entries.push(data),
    },
    parcel: { findMany: async () => [{ id: 1, receiverPhone: "0912", content: "کالا", issues: [{ text: "پرداخت" }] }] },
  };
  const p = { id: 1, trackingCode: "1", receiverName: "آزمایشی" };
  await reconcile(db, p, 1000, 7, 0);
  await reconcile(db, p, 1000, 7, 0);
  assert.equal(entries.length, 1);
  await assert.rejects(reconcile(db, p, 1200, 7, 0), { status: 422 });
  await reconcile(db, p, 1500, 7, 1000);
  await reconcile(db, p, 900, 7, 1500);
  await reconcile(db, { ...p, id: 2, trackingCode: "2" }, 700, 7, 0);
  assert.equal(await balance(db, 1), 900);
  await reconcile(db, p, 0, 7, 900);
  assert.equal(await balance(db, 1), 0);
  assert.equal(await balance(db, 2), 700);
  const rows = await list(db);
  assert.deepEqual(rows.map(e => e.amount), [1000, 500, -600, 700, -900]);
  assert.equal(rows[0].issues, "پرداخت");
});
