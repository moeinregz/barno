const test=require("node:test"), assert=require("node:assert/strict");
const hubs=[{id:1,city:"نور",province:"مازندران",lat:36,lng:51},{id:2,city:"رشت",province:"گیلان",lat:37,lng:49}];
const invoice={companyName:"سرا",approvalStatus:"APPROVED"};
let config={};
const db={
  appSettings:{findUnique:async()=>null},
  baseCustomer:{findMany:async({where})=>where.name==="سرا"?[config]:[]},
  unloadingWarehouse:{findMany:async()=>hubs,findUnique:async({where})=>hubs.find(w=>w.id===where.id)}
};
require.cache[require.resolve("../src/config/prisma")]={exports:db};
const {resolveNearestWarehouse:resolve}=require("../src/controllers/warehouse.controller");
const proof=require("../src/services/deliveryProof");
test("Customer exclusions override local hits, preferred city routes and GPS, isolated by customer",async()=>{
  const args={city:"نور",company:"سرا"};
  config.routingRules=JSON.stringify({routes:[{city:"نور",id:1}],excluded:[1]});
  assert.equal((await resolve(args)).warehouse?.id,2);
  assert.equal((await resolve({...args,lat:36,lng:51})).warehouse.id,2);
  assert.equal((await resolve({...args,company:"دیگر"})).warehouse.id,1);
  config.routingRules=JSON.stringify({routes:[],excluded:[1,2]});
  assert.equal((await resolve(args)).warehouse,null);
  config.routingRules=JSON.stringify([{city:"نور",id:2}]);
  assert.equal((await resolve(args)).warehouse.id,2);
});
test("Policy enforces company methods and receipt file on disk",async t=>{
  assert.deepEqual((await proof.policy(db,{senderName:"پاکشوما"})).allowed,["RECEIPT"]);
  config.deliveryProofMethods="RECEIPT";
  const check=body=>proof.validateProof(db,{invoice},body,{},dir);
  const fs=require("node:fs"),dir=fs.mkdtempSync("/tmp/proof-test-");
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  await assert.rejects(check({proofMethod:"MANUAL"}),{status:400});
  const data={deliveryProofPhotoUrl:"/uploads/test.pdf"};
  await assert.rejects(check(data),{status:400});
  fs.writeFileSync(dir+"/test.pdf","%PDF-1.4");
  assert.deepEqual(await check(data),data);
});
test("OTP is bound to phone, throttled, expiring and single use",async()=>{
  process.env.JWT_SECRET="test-only";
  let otp,code;
  const p={id:8,invoice,receiverPhone:"09121234567",trackingCode:"A"};
  db.$transaction=fn=>fn(db);
  db.deliveryOtp={findUnique:async()=>otp,upsert:async({create})=>{otp=create},
    deleteMany:async()=>{otp=null;return {count:1}},updateMany:async()=>({count:++otp.attempts})};
  const send=async(phone,msg)=>{code=msg.match(/[0-9]{6}/)[0];return {sent:true}};
  await proof.issue(db,p,send);
  await assert.rejects(proof.issue(db,p,send),{status:429});
  await assert.rejects(proof.verifyOtp(db,{...p,receiverPhone:"09121234568"},code));
  await assert.rejects(proof.verifyOtp(db,p,code==="000000"?"111111":"000000"));
  assert.equal(otp.attempts,1);
  await proof.verifyOtp(db,p,code);
  await assert.rejects(proof.verifyOtp(db,p,code));
  await proof.issue(db,p,send);
  otp.sentAt=new Date(Date.now()-310000);
  await assert.rejects(proof.verifyOtp(db,p,code));
});
test("Manual confirmation reaches final stage for ordinary and return parcels",async()=>{
  const {applyFlags}=require("../src/controllers/crm.controller");
  config.deliveryProofMethods="MANUAL";
  for(const isReturnLoad of [false,true]){
    const p={id:8,invoice,isReturnLoad,isTahvil:false,stage:isReturnLoad?4:3,isSend:true,arrivedAtDestination:isReturnLoad};
    db.parcel={findUnique:async()=>p,update:async({data})=>({...p,...data})};
    if(isReturnLoad){
      assert.equal((await applyFlags(8,{isTahvil:true,sendSms:false},{name:"کارمند"})).status,409);
      p.returnWarehouseAt=new Date();
    }
    const result=await applyFlags(8,{isTahvil:true,sendSms:false},{name:"کارمند"});
    assert.equal(result.body.row.stage,isReturnLoad?5:4);
  }
});

test("staff delivery leaves SMS open and a denial is recorded once before eventual confirmation",async()=>{
  const {postConfirm}=require("../src/controllers/publicConfirm.controller");
  const {signParcel}=require("../src/utils/confirmLink");
  const date=new Date("2026-01-01");
  const parcel={id:100,trackingCode:"sample",invoice,stage:4,isTahvil:true,actualDeliveryDate:date};
  let problems=0;
  db.parcel={findUnique:async()=>parcel,update:async({data})=>{
    if(data.issues)problems++;
    assert.equal(data.stage,undefined);
    assert.equal(data.actualDeliveryDate,undefined);
    return Object.assign(parcel,data);
  }};
  const respond=async received=>{
    let result;
    await postConfirm({headers:{},params:{code:parcel.trackingCode,sig:signParcel(parcel)},body:{received}},{json:v=>{result=v}});
    return result;
  };
  assert.ok((await respond(false)).parcel.deniedAt);
  assert.equal((await respond(false)).already,true);
  assert.equal(problems,1);
  assert.equal(parcel.hasIssue,true);
  assert.ok((await respond(true)).parcel.confirmedAt);
  assert.equal((await respond(true)).already,true);
  assert.equal(parcel.actualDeliveryDate,date);
});
