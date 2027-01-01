import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import { createPhone } from "../src/phone/issabel.js";
import { callerLookupNumber, safePeer, historyKey, recentCalls, readHistory, writeHistory } from "../src/phone/history.js";
test("caller lookup number normalizes exact variants, preserves inbound numbers and removes outbound CRM access digit only",()=>{
 for(const n of ["09123456789","+989123456789","00989123456789","۰۹۱۲-۳۴۵-۶۷۸۹","٩١٢٣٤٥٦٧٨٩"])assert.equal(callerLookupNumber(n,"incoming"),"09123456789");
 assert.equal(callerLookupNumber("909123456789","outgoing"),"09123456789");
 assert.equal(callerLookupNumber("909123456789","incoming"),null);
 assert.equal(callerLookupNumber("902112345678","outgoing"),"02112345678");
 assert.equal(callerLookupNumber("1001","incoming"),null);
 assert.equal(callerLookupNumber("09123456789/09122222222","incoming"),null);
 assert.equal(safePeer("anonymous"),"");
});
test("history is per account, newest-first, expires after 30 days, capped and deduplicates sessions",()=>{
 const now=Date.now();
 const data=new Map();
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const first=historyKey(1),second=historyKey(2);
 const sample=Array.from({length:105},(_,i)=>({id:"test"+i,peer:"09123456789",direction:"incoming",result:"answered",startedAt:now-i,idUnused:"private",name:"گیرنده نمونه"}));
 sample.push({...sample[0]},{...sample[0],id:"expired",startedAt:now-31*86400000});
 writeHistory(storage,first,sample,now);
 assert.equal(readHistory(storage,first,now).length,100);
 assert.equal(readHistory(storage,first,now)[0].id,"test0");
 assert.ok(!readHistory(storage,first,now).some(x=>x.id==="expired"||x.idUnused));
 assert.deepEqual(readHistory(storage,second,now),[]);
 assert.equal(historyKey(undefined),null);
 assert.equal(recentCalls([{...sample[0],peer:"<script>" }],now)[0].peer,"");
});
test("actual JsSIP lifecycle captures incoming missed, declined, private, answered, busy, outgoing and deduplicates events",async t=>{
 const prev={navigator:Object.getOwnPropertyDescriptor(globalThis,"navigator"),MediaStream:Object.getOwnPropertyDescriptor(globalThis,"MediaStream")};
 t.after(()=>{for(const[k,d]of Object.entries(prev))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];});
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[]})}}});
 Object.defineProperty(globalThis,"MediaStream",{configurable:true,value:class{getTracks(){return []}}});
 let ua, state = {},calls=[],outgoing;
 class Session extends EventEmitter {
   constructor(peer,direction="incoming"){super();this.direction=direction;this.remote_identity={uri:{user:peer}};}
   terminate(){this.terminated=true;this.emit("failed",{cause:"Canceled"});}
   isEnded(){return false;}
   answer(){this.answered=true;}
 }
 class UA extends EventEmitter {
   constructor(){super();ua=this;}
   start(){}
   stop(){}
   isRegistered(){return true;}
   call(target){outgoing=new Session(target.split(":")[1].split("@")[0],"outgoing");this.emit("newRTCSession",{session:outgoing,originator:"local"});}
 }
 const phone=createPhone({UA,WebSocketInterface:class{}},{extension:"1001"},{pause(){}},p=>{state={...state,...p};},null,e=>calls.push(e));
 const send=(session)=>ua.emit("newRTCSession",{session,originator:"remote"});
 const missed=new Session("+989123456789"); send(missed); send(missed); missed.emit("failed",{cause:"Canceled"}); missed.emit("ended");
 assert.equal(calls.filter(x=>x.type==="completed").length,1);
 assert.equal(calls.find(x=>x.type==="completed").result,"missed");
 const declined=new Session("09123456789"); send(declined); phone.hangup();
 const privateCaller=new Session("anonymous"); send(privateCaller); assert.equal(state.peer,"");
 assert.ok(state.callId);
 await phone.answer(); assert.ok(privateCaller.answered); privateCaller.emit("confirmed"); phone.hangup();
 const answered=new Session("09123456789"); send(answered); await phone.answer();
 answered.emit("accepted"); answered.emit("confirmed");
 const busy=new Session("09122222222"); send(busy); assert.ok(busy.terminated);
 answered.emit("ended");
 await phone.makeCall("909123456789"); outgoing.emit("failed",{cause:"No Answer"});
 await phone.makeCall("909123456789"); outgoing.emit("confirmed"); phone.hangup();
 const interrupted=new Session("09123456789"); send(interrupted); phone.dispose();
 const results=calls.filter(x=>x.type==="completed");
 assert.deepEqual(results.map(x=>x.result),["missed","declined","answered","missed","answered","unanswered","answered","interrupted"]);
 assert.equal(results[2].peer,"");
 assert.equal(results[5].direction,"outgoing"); assert.equal(results[5].peer,"909123456789");
 assert.equal(new Set(results.map(x=>x.id)).size,results.length);
 assert.equal(calls.filter(x=>x.type==="started").length,results.length);
});
