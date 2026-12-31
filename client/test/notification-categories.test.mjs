import test from "node:test";
import assert from "node:assert/strict";
import {notificationCategory,groupNotifications} from "../src/utils/notificationCategories.js";

test("notification grouping uses actual task, ticket, delivery and warehouse destinations", ()=>{
  const entries=[
    {id:1,link:"/tickets/8",title:"یادآوری تیکت"},
    {id:2,link:"/crm?recipient=85",title:"یادآوری پیگیری گیرنده"},
    {id:3,link:"/arrival-status?q=34",title:"رسیدن به مقصد"},
    {id:4,link:"/warehouse-exit",title:"رسید خروج"},
    {id:5,link:"/invoices/92",title:"اصلاح کالای گیرنده 8"},
    {id:6,link:"/dashboard?team=WAREHOUSE",title:"مهلت ارسال · ۳ مرسوله"},
    {id:7,link:"/dashboard?team=SUPPORT",title:"موعود تحویل"},
    {id:8,link:"/tasks?id=4",title:"تسک جدید"},
    {id:9,link:"/invoices/3",title:"فاکتور"},
    {id:10,link:"/tickets-malicious",title:"سایر"},
  ];
  const groups=groupNotifications(entries);
  assert.deepEqual(groups.tickets.map(n=>n.id),[1]);
  assert.deepEqual(groups.delivery.map(n=>n.id),[2,3,7]);
  assert.deepEqual(groups.warehouse.map(n=>n.id),[4,5,6]);
  assert.deepEqual(groups.tasks.map(n=>n.id),[8]);
  assert.deepEqual(groups.other.map(n=>n.id),[9,10]);
  assert.equal(Object.values(groups).flat().length,entries.length);
  assert.equal(notificationCategory({link:"https://example.org/tasks"}),"other");
});

import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {JSDOM} from "jsdom";
import React,{act} from "react";

test("notification page renders separate sections, filters, marks read, and follows the original link", async()=>{
  const entries=[
    {id:1,title:"تیکت آزمایشی",body:"پاسخ",link:"/tickets/8",createdAt:"2026-12-31T12:00:00Z",isRead:false},
    {id:2,title:"تحویل آزمایشی",body:"پیگیری",link:"/crm?recipient=85",isRead:false},
    {id:3,title:"انبار آزمایشی",link:"/warehouse-exit",isRead:true},
    {id:4,title:"تسک آزمایشی",link:"/tasks?id=4",isRead:false},
    {id:5,title:"اعلان آزمایشی",link:"/invoices/3",isRead:true},
  ];
  const calls=[];
  globalThis.__notificationTestApi={
    get:async url=>({data:url==="/notifications"?{items:entries,unreadCount:3}:{items:[],tasks:[],total:0}}),
    patch:async url=>{calls.push(url);return {data:{ok:true}}}
  };
  const dom=new JSDOM('<!doctype html><html dir="rtl"><body><div id="root"></div></body></html>',{url:"https://example.test/notifications"});
  const previous=new Map();
  const set=(k,v)=>{previous.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});};
  set("window",dom.window);set("document",dom.window.document);set("navigator",dom.window.navigator);set("localStorage",dom.window.localStorage);set("IS_REACT_ACT_ENVIRONMENT",true);
  let root;
  try {
    const plugin={name:"fixture",setup(b){
      b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"fixture"}));
      b.onLoad({filter:/^api$/,namespace:"fixture"},()=>({contents:"export default globalThis.__notificationTestApi"}));
      b.onResolve({filter:/\/context\/AuthContext(?:\.jsx)?$/},()=>({path:"auth",namespace:"fixture"}));
      b.onLoad({filter:/^auth$/,namespace:"fixture"},()=>({contents:"export function useAuth(){return {user:{id:1,role:'ADMIN',name:'آزمایشی'},logout(){}}}"}));
    }};
    const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/pages/Notifications.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},loader:{".css":"empty"},plugins:[plugin]});
    const require=createRequire(import.meta.url),module={exports:{}};
    new Function("require","module","exports",compiled.outputFiles[0].text)(require,module,module.exports);
    const Page=module.exports.default;
    const {MemoryRouter,useLocation}=require("react-router-dom");
    const {createRoot}=require("react-dom/client");
    function Location(){const loc=useLocation();return React.createElement("span",{"data-route":"true"},loc.pathname+loc.search);}
    root=createRoot(document.getElementById("root"));
    await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/notifications"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(React.Fragment,null,React.createElement(Page),React.createElement(Location)))));
    for(const label of ["تیکت‌ها","CRM / ERM و رسیدن به مقصد","رسیدهای خروج از انبار","تسک‌ها","سایر یادآوری‌ها"])assert.ok(document.querySelector('section[aria-label="'+label+'"]'),label);
    const openSection=title=>[...document.querySelectorAll('nav[aria-label="دسته‌بندی یادآوری‌ها"] button')].find(el=>el.textContent.includes(title));
    const click=async el=>{assert.ok(el);await act(async()=>el.click());};
    await click(openSection("تسک‌ها"));
    assert.equal(document.querySelectorAll("section[aria-label]").length,1);
    assert.ok(document.querySelector('section[aria-label="تسک‌ها"]').textContent.includes("تسک آزمایشی"));
    await click([...document.querySelectorAll('section[aria-label="تسک‌ها"] button')].find(el=>el.textContent.includes("تسک آزمایشی")));
    assert.ok(calls.includes("/notifications/4/read"));
    assert.equal(document.querySelector("[data-route]").textContent,"/tasks?id=4");
    await click(openSection("همه یادآوری‌ها"));
    await click([...document.querySelectorAll("button")].find(x=>x.textContent==="فقط خوانده‌نشده"));
    assert.ok(!document.querySelector('section[aria-label="رسیدهای خروج از انبار"]').textContent.includes("انبار آزمایشی"));
    await click([...document.querySelectorAll("button")].find(x=>x.textContent.includes("همه خوانده شد")));
    assert.ok(calls.includes("/notifications/read-all"));
  } finally {
    if(root)await act(async()=>root.unmount());
    dom.window.close();
    delete globalThis.__notificationTestApi;
    for(const [k,v] of previous)v?Object.defineProperty(globalThis,k,v):delete globalThis[k];
  }
});
