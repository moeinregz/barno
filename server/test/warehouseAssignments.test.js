const test = require("node:test");
const assert = require("node:assert/strict");
const { parseAssignments, read } = require("../src/services/warehouseAssignments");

const good = { operatorIds: [3, 7], carrierCodes: ["2", "70"], defaultOperatorId: 7, defaultCarrierCode: "2" };
test("each configured role has exactly one default from its selected members", () => {
  assert.deepEqual(parseAssignments(good), good);
  assert.deepEqual(parseAssignments({ operatorIds: [], carrierCodes: [], defaultOperatorId: null, defaultCarrierCode: null }).carrierCodes, []);
  for (const patch of [{operatorIds: [7,7]}, {defaultOperatorId: 2}, {defaultCarrierCode: null}, {operatorIds: ["7"]}, {carrierCodes: [" 2"]}]) {
    assert.throws(() => parseAssignments({...good, ...patch}), {status: 400});
  }
});
test("legacy defaults remain visible without assignment rows and person IDs remain stable", async () => {
  const person = {id:7,name:"نام"}, carrier = {code:"2",name:"باربری",personId:7};
  const data = await read({unloadingWarehouse: {findUnique: async () => ({
    operatorAssignments: [], carrierAssignments: [], person, personId: 7, defaultCarrier: carrier, defaultCarrierCode:"2",
  })}}, 1);
  assert.deepEqual(data, {operators: [person], carriers: [carrier], defaultOperatorId: 7, defaultCarrierCode:"2"});
});

test("saving both roles is atomic and does not write to historical parcels", async () => {
  const { save } = require("../src/services/warehouseAssignments");
  const calls = [];
  let row = { operatorAssignments: [], carrierAssignments: [], person: null, personId: null, defaultCarrier:null, defaultCarrierCode:null };
  const assignments = label => ({
    deleteMany: async arg => { calls.push([label, "clear", arg.where]); },
    createMany: async arg => { calls.push([label, "create", arg.data]); },
  });
  const tx = {
    unloadingWarehouse: {
      findUnique: async () => row,
      update: async ({ data }) => { row = { ...row, ...data }; calls.push(["defaults", data]); },
    },
    basePerson: { count: async () => 2 },
    baseCarrier: { findMany: async () => [{code:"2"},{code:"70"}] },
    warehouseOperatorAssignment: assignments("operator"),
    warehouseCarrierAssignment: assignments("carrier"),
  };
  const result = await save({ $transaction: async (cb, options) => {
    assert.equal(options.isolationLevel,"Serializable"); return cb(tx);
  } }, 11, good);
  assert.deepEqual(calls[0], ["defaults", {personId:7, defaultCarrierCode:"2"}]);
  assert.deepEqual(calls[3], ["operator","create", [{warehouseId:11,personId:3},{warehouseId:11,personId:7}]]);
  assert.deepEqual(calls[4], ["carrier","create", [{warehouseId:11,carrierCode:"2"},{warehouseId:11,carrierCode:"70"}]]);
  assert.equal(result.defaultOperatorId,7);
});
