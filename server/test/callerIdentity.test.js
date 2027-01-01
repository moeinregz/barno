const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeCallerPhone, exactPhoneVariants, lookupCallerIdentity } = require("../src/services/callerIdentity");

test("Iranian phone normalization is exact and recognizes country prefix and Persian/Arabic digits",()=>{
  for (const n of ["09123456789","+989123456789","00989123456789","989123456789","9123456789","۰۹۱۲-۳۴۵-۶۷۸۹","+۹۸ ٩١٢ ٣٤٥ ٦٧٨٩"]) assert.equal(normalizeCallerPhone(n),"09123456789");
  assert.equal(normalizeCallerPhone("+982112345678"),"02112345678");
  for(const n of ["1001","0912345","a09123456789","09123456789/09122222222","9809123456789","+123456789012","anonymous"]) assert.equal(normalizeCallerPhone(n),null,n);
  const variants=exactPhoneVariants("09123456789");
  assert.ok(variants.length<200);
  for (const value of variants) assert.equal(normalizeCallerPhone(value),"09123456789");
  for(const n of ["+989123456789","00989123456789","۰۹۱۲-۳۴۵-۶۷۸۹"])assert.ok(variants.includes(n),n);
});
function fakeDb({role="EMPLOYEE",active=true,parcels=[],profiles=[]}={}){
  const calls=[];
  return { calls, user:{findUnique:async(args)=>{calls.push(["user",args]);return {role,isActive:active};}},
    parcel:{groupBy:async(args)=>{calls.push(["parcel",args]);return parcels.map(receiverName=>({receiverName}));}},
    receiverProfile:{groupBy:async(args)=>{calls.push(["profile",args]);return profiles.map(name=>({name}));}}
  };
}
const user={id:3,role:"EMPLOYEE"};
test("strict current account authorization denies companies, disabled employees and stale roles without looking up PII",async()=>{
  for (const [db,u] of [[fakeDb(),{id:3,role:"COMPANY"}],[fakeDb({active:false}),user],[fakeDb({role:"COMPANY"}),user],[fakeDb({role:"ADMIN"}),user],[fakeDb(),{id:"3",role:"EMPLOYEE"}]]) {
    assert.equal((await lookupCallerIdentity(db,u,"09123456789")).status,403);
    assert.ok(!db.calls.some(([table])=>table!=="user"));
  }
});
test("exact bounded queries return only unambiguous minimal name, never phone, shipment, city, address or record ID",async()=>{
  const db=fakeDb({parcels:["نام نمونه"],profiles:[" نام نمونه "]});
  const result=await lookupCallerIdentity(db,user,"+989123456789");
  assert.deepEqual(result,{status:200,body:{name:"نام نمونه",ambiguous:false}});
  const [,parcel]=db.calls.find(([table])=>table==="parcel");
  assert.equal(parcel.take,3);
  assert.deepEqual(parcel.by,["receiverName"]);
  assert.ok(parcel.where.OR.every(field=>Object.values(field).every(q=>Array.isArray(q.in)&&q.in.every(n=>normalizeCallerPhone(n)==="09123456789"))));
  for (const d of [fakeDb({parcels:["گیرنده اول","گیرنده دوم"]}),fakeDb({parcels:["گیرنده اول"],profiles:["گیرنده دوم"]}),fakeDb({parcels:[" نام ","نام ","نام"]})]) {
    assert.deepEqual((await lookupCallerIdentity(d,user,"09123456789")).body,{name:null,ambiguous:true});
  }
  assert.deepEqual((await lookupCallerIdentity(fakeDb(),user,"09123456789")).body,{name:null,ambiguous:false});
  const d=fakeDb();
  assert.deepEqual((await lookupCallerIdentity(d,user,"1001")).body,{name:null,ambiguous:false});
  assert.ok(!d.calls.some(([table])=>table!=="user"));
});

test("actual receiver route requires token and allowed active account; name responses are private no-store",async t=>{
  const express=require("express");
  const jwt=require("jsonwebtoken");
  const old=process.env.JWT_SECRET;
  process.env.JWT_SECRET="synthetic-caller-test-secret";
  t.after(()=>{if(old===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=old;});
  let role="EMPLOYEE",active=true;
  const db=fakeDb({parcels:["گیرنده آزمایشی"]});
  db.user.findUnique=async()=>({role,isActive:active,partnerCompanyId:4});
  require.cache[require.resolve("../src/config/prisma")]={exports:db};
  const app=express();app.use(express.json());app.use("/api/receivers",require("../src/routes/receiver.routes"));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.once("listening",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/api/receivers/caller-name";
  const request=who=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...(who?{Authorization:"Bearer "+jwt.sign(who,process.env.JWT_SECRET)}:{})},body:JSON.stringify({phone:"09123456789"})});
  assert.equal((await request(null)).status,401);
  role="COMPANY";
  assert.equal((await request({id:4,role:"COMPANY",partnerCompanyId:4})).status,403);
  role="EMPLOYEE";active=false;
  assert.equal((await request({id:3,role:"EMPLOYEE"})).status,403);
  active=true;
  const response=await request({id:3,role:"EMPLOYEE"});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await response.json(),{name:"گیرنده آزمایشی",ambiguous:false});
});
