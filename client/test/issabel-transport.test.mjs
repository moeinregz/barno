import test from "node:test";
import assert from "node:assert/strict";
import JsSIP from "jssip";
import { createPhone, endpoint } from "../src/phone/issabel.js";

test("actual JsSIP REGISTER advertises WSS contact on the secure socket", async () => {
  const requests=[];
  let state, resolveRegistered, resolveUnregistered;
  const registered=new Promise(resolve=>{resolveRegistered=resolve;});
  const unregistered=new Promise(resolve=>{resolveUnregistered=resolve;});
  class Socket {
    constructor(url){this.url=url;this.via_transport="WSS";this.sip_uri="sip:192.168.20.2:8089;transport=ws";assert.equal(url,endpoint);}
    connect(){queueMicrotask(()=>this.onconnect());}
    disconnect(){this.ondisconnect?.(false,1000,"");}
    send(request){
      requests.push(request);
      if (request.startsWith("REGISTER ")) {
        const header=name=>request.split("\r\n").find(line=>line.toLowerCase().startsWith(name.toLowerCase()+":"));
        const expires=header("Expires")?.match(/:\s*(\d+)/)?.[1];
        const response=["SIP/2.0 200 OK",header("Via"),header("From"),header("To")+";tag=test",header("Call-ID"),header("CSeq"),header("Contact"),"Content-Length: 0","", ""].join("\r\n");
        queueMicrotask(()=>{this.ondata?.(response);if(expires==="0")resolveUnregistered();});
      }
      return true;
    }
  }
  const phone=createPhone({...JsSIP,WebSocketInterface:Socket},{extension:"1001",username:"1001-web",password:"test-password"},{pause(){}},patch=>{state={...state,...patch};if(state.registered)resolveRegistered();});
  try {
    await Promise.race([registered,new Promise((_,reject)=>{const id=setTimeout(()=>reject(new Error("registration not accepted")),1000);id.unref();})]);
    const request=requests[0];
    assert.match(request,/^REGISTER sip:192\.168\.20\.2 SIP\/2\.0/);
    assert.match(request,/^Via: SIP\/2\.0\/WSS /mi);
    assert.match(request,/^From: .*sip:1001-web@192\.168\.20\.2/mi);
    assert.match(request,/^Contact: <sip:[a-f0-9]{20}@[a-f0-9]{20}\.invalid;transport=wss>/mi);
    assert.equal(state.registered,true);
  } finally {
    phone.dispose();
    await Promise.race([unregistered,new Promise(resolve=>setTimeout(resolve,100))]);
  }
});
