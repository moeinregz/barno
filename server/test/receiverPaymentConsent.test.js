const test = require("node:test");
const assert = require("node:assert/strict");
const { updateReceiverPaymentConsent, values } = require("../src/services/receiverPaymentConsent");
const { protect } = require("../src/services/manualFields");
const fieldA="receiverConsentedDeliveryFee",fieldB="receiverConsentedUnloadingFee";
const user={id:1,role:"EMPLOYEE"};
function fake({role=user.role,active=true}={}) {
  const state={id:7,updatedAt:new Date("2026-01-01"),manualFields:null,[fieldA]:false,[fieldB]:false,waitingCost:123,unloadCarryToSite:456};
  const updates=[];
  const db={
    user:{findUnique:async()=>({role,isActive:active})},
    parcel:{
      findUnique:async({where})=>where.id===7?{...state}:null,
      updateMany:async({where,data})=>{
        if (where.updatedAt!==state.updatedAt || where.manualFields!==state.manualFields) return {count:0};
        updates.push(data);Object.assign(state,data,{updatedAt:new Date(+state.updatedAt+1)});return {count:1};
      }
    }
  };
  return {state,db,updates};
}
test("two independent CRM/arrival consent toggles persist true/false without touching money",async()=>{
  const {state,db,updates}=fake();
  assert.deepEqual(values(state),{[fieldA]:false,[fieldB]:false});
  assert.deepEqual(await updateReceiverPaymentConsent(db,7,{[fieldA]:true},user),{[fieldA]:true,[fieldB]:false});
  assert.deepEqual(await updateReceiverPaymentConsent(db,7,{[fieldB]:true},user),{[fieldA]:true,[fieldB]:true});
  assert.deepEqual(await updateReceiverPaymentConsent(db,7,{[fieldA]:false},user),{[fieldA]:false,[fieldB]:true});
  assert.equal(state.waitingCost,123);assert.equal(state.unloadCarryToSite,456);
  assert.ok(updates.every(row=>Object.keys(row).filter(key=>key!=="manualFields").length===1));
  assert.ok(JSON.parse(state.manualFields).includes(fieldA));assert.ok(JSON.parse(state.manualFields).includes(fieldB));
  assert.deepEqual(protect(state,{[fieldA]:true,[fieldB]:false,receiverName:"تست"}),{receiverName:"تست"});
});
test("strict booleans and active staff role; invalid input and blocked employees make no writes",async()=>{
  const {db,updates}=fake();
  for(const body of [{},{[fieldA]:"true"},{[fieldA]:null},{[fieldA]:1},{[fieldA]:true,waitingCost:20}])
    await assert.rejects(updateReceiverPaymentConsent(db,7,body,user),{status:400});
  await assert.rejects(updateReceiverPaymentConsent(db,8,{[fieldA]:true},user),{status:404});
  await assert.rejects(updateReceiverPaymentConsent(db,7,{[fieldA]:true},{id:2,role:"COMPANY"}),{status:403});
  await assert.rejects(updateReceiverPaymentConsent(fake({active:false}).db,7,{[fieldA]:true},user),{status:403});
  await assert.rejects(updateReceiverPaymentConsent(fake({role:"WAREHOUSE"}).db,7,{[fieldA]:true},user),{status:403});
  assert.equal(updates.length,0);
});
test("concurrent independent updates retry stale write and retain other field/manual metadata",async()=>{
  const {state,db}=fake();
  await Promise.all([updateReceiverPaymentConsent(db,7,{[fieldA]:true},user),updateReceiverPaymentConsent(db,7,{[fieldB]:true},user)]);
  assert.equal(state[fieldA],true);assert.equal(state[fieldB],true);
  assert.deepEqual(new Set(JSON.parse(state.manualFields)),new Set([fieldA,fieldB]));
});
