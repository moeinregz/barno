import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {EventEmitter} from "node:events";
import {build} from "esbuild";
import React,{act} from "react";
import {renderToStaticMarkup} from "react-dom/server";
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL("../",import.meta.url));
const shared={bundle:true,write:false,platform:"node",format:"cjs",packages:"external",jsx:"automatic",absWorkingDir:root};
function load(compiled){const mod={exports:{}};new Function("require","module","exports",compiled.outputFiles[0].text)(require,mod,mod.exports);return mod.exports;}
test("history and caller UI render name prominently, number secondary, privacy scope, missed status and anonymous fallback",async()=>{
 const {default:History,CallerIdentity}=load(await build({...shared,entryPoints:["src/components/PhoneHistory.jsx"]}));
 const html=renderToStaticMarkup(React.createElement(History,{rows:[{id:"a",name:"گیرنده آزمایشی",peer:"09123456789",direction:"incoming",result:"missed",startedAt:Date.now(),duration:0},{id:"b",peer:"",direction:"outgoing",result:"failed",startedAt:Date.now(),duration:0}]}));
 assert.match(html,/تاریخچه تماس این مرورگر/);
 assert.match(html,/گیرنده آزمایشی/);
 assert.match(html,/۰?۹۱۲|09123456789/);
 assert.match(html,/از دست رفته/);
 assert.match(html,/شماره نامشخص/);
 assert.match(html,/حداکثر ۳۰ روز/);
 const identity=renderToStaticMarkup(React.createElement(CallerIdentity,{name:"گیرنده آزمایشی",peer:"09123456789"}));
 assert.ok(identity.indexOf("گیرنده آزمایشی")<identity.indexOf("09123456789"));
 const ambiguous=renderToStaticMarkup(React.createElement(CallerIdentity,{peer:"09123456789",ambiguous:true}));
 assert.match(ambiguous,/چند گیرنده/);
});
let JSDOM;
try{({JSDOM}=process.env.BARNO_TEST_JSDOM ? createRequire(process.env.BARNO_TEST_JSDOM)("jsdom") : require("jsdom"));}catch{}
test("actual phone panel: incoming lookup, late reply cannot replace next caller, history persists by account", {skip:!JSDOM&&"Install optional jsdom or set BARNO_TEST_JSDOM to a dependency directory package.json to run DOM integration"}, async t=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:"https://local.test/crm"});
 const prior=new Map();
 const save=(key,value)=>{prior.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});};
 save("window",dom.window);save("document",dom.window.document);save("navigator",dom.window.navigator);save("FormData",dom.window.FormData);save("IS_REACT_ACT_ENVIRONMENT",true);
 Object.defineProperty(dom.window,"isSecureContext",{value:true});
 dom.window.RTCPeerConnection=class{};
 dom.window.HTMLMediaElement.prototype.pause=function(){};
 dom.window.HTMLMediaElement.prototype.play=function(){return Promise.resolve();};
 Object.defineProperty(dom.window.navigator,"mediaDevices",{value:{getUserMedia:async()=>({getTracks:()=>[]})}});
 save("MediaStream",class {getTracks(){return []}});
 const requests=[];
 save("__barnoMockApi",{post(path,body,opts){
   assert.equal(path,"/receivers/caller-name");assert.ok(opts.signal);
   return new Promise((resolve,reject)=>requests.push({body,resolve,reject}));
 }});
 let ua;
 class UA extends EventEmitter{constructor(){super();ua=this;} start(){this.emit("registered");}stop(){}isRegistered(){return true;}}
 save("__barnoMockJsSIP",{UA,WebSocketInterface:class{}});
 const mock={name:"mock-phone-transport",setup(b){
   b.onResolve({filter:/^jssip$/},()=>({path:"sip",namespace:"mock"}));
   b.onResolve({filter:/^\.\.\/api\/axios$/},()=>({path:"api",namespace:"mock"}));
   b.onLoad({filter:/^sip$/,namespace:"mock"},()=>({contents:"export default globalThis.__barnoMockJsSIP"}));
   b.onLoad({filter:/^api$/,namespace:"mock"},()=>({contents:"export default globalThis.__barnoMockApi"}));
 }};
 const Phone=load(await build({...shared,entryPoints:["src/components/WebRTCPhone.jsx"],plugins:[mock]})).default;
 const {createRoot}=require("react-dom/client");
 let r=createRoot(document.querySelector("#root"));
 const findButton=(phrase)=>[...document.querySelectorAll("button")].find(x=>x.textContent.includes(phrase));
 const flush=async fn=>act(async()=>{fn?.();await new Promise(resolve=>setImmediate(resolve));});
 class Session extends EventEmitter{
   constructor(peer){super();this.direction="incoming";this.remote_identity={uri:{user:peer}};}
   isEnded(){return false;}terminate(){this.emit("failed",{cause:"Canceled"})}answer(){this.answered=true;}
 }
 try {
   await flush(()=>r.render(React.createElement(Phone,{userId:7})));
   await flush(()=>findButton("تلفن داخلی").click());
   assert.match(document.body.textContent,/تاریخچه تماس این مرورگر/);
   await flush(()=>document.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
   assert.ok(ua);
   const first=new Session("+989123456789");
   await flush(()=>ua.emit("newRTCSession",{session:first,originator:"remote"}));
   assert.match(document.body.textContent,/\+989123456789/);assert.equal(requests[0].body.phone,"09123456789");
   await flush(()=>first.emit("failed",{cause:"Canceled"}));
   const second=new Session("09122222222");
   await flush(()=>ua.emit("newRTCSession",{session:second,originator:"remote"}));
   await flush(()=>requests[0].resolve({data:{name:"گیرنده قبلی",ambiguous:false}}));
   assert.doesNotMatch(document.body.textContent,/گیرنده قبلی/);
   assert.match(document.body.textContent,/09122222222/);
   await flush(()=>requests[1].resolve({data:{name:"گیرنده فعلی",ambiguous:false}}));
   assert.match(document.body.textContent,/گیرنده فعلی/);
   assert.match(document.body.textContent,/09122222222/);
   await flush(()=>findButton("پاسخ").click());
   assert.ok(second.answered);
   await flush(()=>second.emit("confirmed"));
   await flush(()=>second.emit("ended"));
   assert.match(document.body.textContent,/گیرنده قبلی/);
   assert.match(document.body.textContent,/گیرنده فعلی/);
   assert.match(document.body.textContent,/از دست رفته/);
   assert.match(document.body.textContent,/پاسخ داده شد/);
   const records=JSON.parse(window.localStorage.getItem("barno:phone-history:v1:user:7"));
   assert.equal(records.length,2);
   assert.ok(records.some(x=>x.name==="گیرنده قبلی"&&x.result==="missed"));
   assert.ok(records.some(x=>x.name==="گیرنده فعلی"&&x.result==="answered"));
   await flush(()=>r.unmount());
   r=createRoot(document.querySelector("#root"));
   await flush(()=>r.render(React.createElement(Phone,{userId:8})));
   await flush(()=>findButton("تلفن داخلی").click());
   assert.doesNotMatch(document.body.textContent,/گیرنده قبلی|گیرنده فعلی/);
   assert.match(document.body.textContent,/هنوز تماسی ثبت نشده است/);
 }finally{
  await act(async()=>r.unmount());
  dom.window.close();
  for(const [key,descriptor]of prior)descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key];
 }
});
