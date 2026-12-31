import test from "node:test";
import assert from "node:assert/strict";
import { emptyReminderStack, addReminder, dismissReminder, readReminderStack, saveReminderStack } from "../src/utils/reminderStack.js";

const reminder=(id)=>({id,kind:"PARCEL_REMINDER",title:"تست "+id,link:"/tasks?id="+id});
test("new alerts stack above older alerts and duplicate events cannot replace or dismiss them",()=>{
  let state=emptyReminderStack();
  state=addReminder(state,reminder(1));
  state=addReminder(state,reminder(2));
  assert.deepEqual(state.items.map(x=>x.id),["2","1"]);
  assert.equal(addReminder(state,reminder(1)),state);
  assert.equal(addReminder(state,{id:3,kind:"OTHER"}),state);
  state=dismissReminder(state,2);
  assert.deepEqual(state.items.map(x=>x.id),["1"]);
  assert.equal(addReminder(state,reminder(2)),state);
  state=addReminder(state,reminder(3));
  assert.deepEqual(state.items.map(x=>x.id),["3","1"]);
});
test("unclosed alerts survive reload and stay scoped to the logged-in user",()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const original=addReminder(addReminder(emptyReminderStack(),reminder(1)),reminder(2));
  saveReminderStack(storage,14,original);
  assert.deepEqual(readReminderStack(storage,14),original);
  assert.deepEqual(readReminderStack(storage,15),emptyReminderStack());
  const next=dismissReminder(readReminderStack(storage,14),1);
  saveReminderStack(storage,14,next);
  assert.deepEqual(readReminderStack(storage,14).items.map(x=>x.id),["2"]);
});

test("legacy reminders without a database ID can still be stacked using a distinct transport ID",()=>{
  const legacy={kind:"PARCEL_REMINDER",title:"یادآوری تسک",link:"/tasks?id=1"};
  const first=addReminder(emptyReminderStack(),legacy,"legacy:1");
  const second=addReminder(first,legacy,"legacy:2");
  assert.deepEqual(second.items.map(r=>r.id),["legacy:2","legacy:1"]);
});

import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {JSDOM} from "jsdom";
import React,{act} from "react";

test("corner stack renders newest on top, keeps cards after opening details, and closes only clicked card", async()=>{
  const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:"https://example.test/tasks"});
  const prior=new Map();
  const set=(k,v)=>{prior.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});};
  set("window",dom.window);set("document",dom.window.document);set("navigator",dom.window.navigator);set("localStorage",dom.window.localStorage);set("IS_REACT_ACT_ENVIRONMENT",true);
  let root;
  try {
    const fixture={name:"socket-fixture",setup(b){
      b.onResolve({filter:/\/hooks\/useLiveRefresh$/},()=>({path:"socket",namespace:"fixture"}));
      b.onLoad({filter:/^socket$/,namespace:"fixture"},()=>({contents:"export function useSocketEvent(name,handler){globalThis.__reminderSocket=handler}"}));
    }};
    const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/components/ReminderStack.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",plugins:[fixture]});
    const require=createRequire(import.meta.url),mod={exports:{}};
    new Function("require","module","exports",compiled.outputFiles[0].text)(require,mod,mod.exports);
    const Stack=mod.exports.default;
    const {MemoryRouter,useLocation}=require("react-router-dom");
    const {createRoot}=require("react-dom/client");
    function Location(){let loc=useLocation();return React.createElement("span",{"data-route":"true"},loc.pathname+loc.search);}
    const element=(key)=>React.createElement(MemoryRouter,{initialEntries:["/tasks"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(React.Fragment,null,React.createElement(Stack,{key,userId:7}),React.createElement(Location)));
    root=createRoot(document.getElementById("root"));
    await act(async()=>root.render(element("initial")));
    await act(async()=>{globalThis.__reminderSocket(reminder(1));globalThis.__reminderSocket(reminder(2));});
    const ids=()=>[...document.querySelectorAll("[data-reminder-id]")].map(el=>el.dataset.reminderId);
    assert.deepEqual(ids(),["2","1"]);
    await act(async()=>[...document.querySelectorAll('[data-reminder-id="2"] button')].find(el=>el.textContent.includes("باز کردن")).click());
    assert.equal(document.querySelector("[data-route]").textContent,"/tasks?id=2");
    assert.deepEqual(ids(),["2","1"]);
    await act(async()=>document.querySelector('[data-reminder-id="2"] button[aria-label="بستن یادآوری"]').click());
    assert.deepEqual(ids(),["1"]);
    await act(async()=>root.render(element("remount")));
    assert.deepEqual(ids(),["1"]);
    await act(async()=>globalThis.__reminderSocket(reminder(3)));
    assert.deepEqual(ids(),["3","1"]);
  } finally {
    if(root)await act(async()=>root.unmount());
    dom.window.close();
    delete globalThis.__reminderSocket;
    for(const [k,v] of prior)v?Object.defineProperty(globalThis,k,v):delete globalThis[k];
  }
});
