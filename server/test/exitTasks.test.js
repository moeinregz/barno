const test = require("node:test");
const assert = require("node:assert/strict");
const {prepare,unpack,canPrintPending} = require("../src/services/exitReports");
const {transition} = require("../src/services/teamTasks");
const {returnFields} = require("../src/utils/returnType");
const p = {id:1,trackingCode:"123",warehouseExitMode:"DIRECT",items:[{title:"یخچال ۲"},{title:"اجاق"}]};
const body = {plate:"12",waybill:"4",truckFare:"90",rows:[{id:1,...unpack(p),fares:["20","70"]}]};
test("direct printing sets warehouse values only on print",()=>{
  assert.equal(prepare([p],body,false)[0].data.receiptNumber,undefined);
  const input = JSON.parse(JSON.stringify(body).replace("۲","2"));
  const {data} = prepare([p],input,true)[0];
  assert.equal(data.carrierFreightCost,90);
  assert.equal(data.receiptNumber,"123");
  assert.equal(data.carrierName,"دربستی");
  assert.throws(()=>prepare([{...p,...data}],body,true));
  assert.equal(prepare([{...p,warehouseExitMode:"CARRIER"}],body,true)[0].data.carrierName,undefined);
});
test("reject missing fares or changed items",()=>{
  for(const fare of ["",0,-2,"1.1"]) assert.throws(()=>prepare([p],{...body,rows:[{...body.rows[0],fares:[1,fare]}]},true));
  assert.throws(()=>prepare([{...p,items:[...p.items].reverse()}],body,true));
  assert.equal(canPrintPending({...p,carrierFreightCost:90}),false);
  assert.equal(canPrintPending({carrierFreightCost:90}),true);
});
test("distribution team completes, only sender approves or returns",()=>{
  const t={senderId:1,toTeam:"DISTRIBUTION",status:"OPEN"};
  const a={id:1,teams:[]}, b={id:2,teams:["DISTRIBUTION"]};
  assert.throws(()=>transition(t,{id:3,role:"ADMIN",teams:[]},"DONE"));
  assert.equal(transition(t,b,"COMMENT","ok"),"OPEN");
  t.status=transition(t,b,"DONE");
  assert.equal(t.status,"REVIEW");
  assert.throws(()=>transition(t,b,"APPROVE"));
  assert.equal(transition(t,a,"REOPEN","fix"),"OPEN");
  assert.equal(transition(t,a,"APPROVE"),"CLOSED");
});
test("return details required",()=>{
  assert.throws(()=>returnFields({returnKind:"EXCHANGE"}));
  assert.throws(()=>returnFields({returnKind:"WRONG_CITY",receiverCity:"قم",returnDetail:"قم"}));
  for (const returnKind of ["EXTERNAL","RETURN","EXCHANGE","WRONG_CITY"])
    assert.equal(returnFields({returnKind,receiverCity:"قم",returnDetail:"تهران"}).isReturnLoad,true);
});
