import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { build } from "esbuild";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../src/pages/WorkHome.jsx");
const app = read("../src/App.jsx");
const layout = read("../src/components/Layout.jsx");
const css = postcss.parse(read("../src/styles/work-home.css"));
const desktop = css.nodes.find(node => node.type === "atrule" && node.params === "(min-width: 1024px)");
const selector = (container,name) => Object.fromEntries(container.nodes.find(node=>node.type==="rule" && node.selector===name).nodes.filter(node=>node.type==="decl").map(node=>[node.prop,node.value]));

test("staff dashboard fits the desktop viewport including the existing global navigation and padding", () => {
  assert.match(app, /path="\/dashboard"[\s\S]{0,220}user\?\.role === "COMPANY" \? <Dashboard \/> : <WorkHome \/>/);
  assert.match(layout, /md:flex h-14/);
  assert.match(layout, /<main className="w-full max-w-none p-3 md:px-5 md:py-4"/);
  const screen = selector(desktop,".work-home-screen");
  assert.equal(screen.height,"calc(100dvh - 5.5rem)");
  assert.equal(screen["overflow-y"],"auto");
  assert.equal(selector(desktop,".work-home-grid-admin")["grid-template-columns"],"repeat(3, minmax(0, 1fr))");
  assert.equal(selector(desktop,".work-home-grid")["grid-template-rows"],"repeat(2, minmax(0, 1fr))");
  assert.equal(selector(css,".work-home-screen").height,undefined,"mobile must retain natural flow");
  assert.equal(selector(desktop,".work-home-list")["max-height"],"none");
  assert.match(page,/work-home-list max-h-80 overflow-y-auto[^>]+tabIndex=\{0\}/);
});

test("only the dashboard provider balance card is removed; original role checks, filters and controls stay available", () => {
  assert.doesNotMatch(page,/ProviderBalances|\/accounting\/providers/);
  assert.match(read("../src/components/ProviderBalances.jsx"),/accounting\/providers/);
  assert.match(page,/admin=user.role==="ADMIN",wh=user.role==="WAREHOUSE"/);
  assert.match(page,/admin&&d.postPending>0&&<Link to="\/postpaid\?pending=1"/);
  assert.match(page,/!wh && <SenderTickets\/>/);
  assert.match(page,/admin&&<section[^>]+work-home-trend/);
  assert.match(page,/aria-label="تیم پیگیری" value=\{team\} onChange=\{e=>setParams/);
  assert.match(page,/onClick=\{\(\)=>setParams\(\{team,page:page\+1\}\)\}/);
  assert.match(page,/admin&&<details[^>]+work-home-rules/);
  assert.match(page,/api.put\("\/work\/rules",r\)/);
});

// Exercise the real protected page with a synthetic, in-memory API fixture.
// JSDOM is already installed through client/package-lock.json.
test("dashboard renders and retains live data, navigation, pagination and role controls", async () => {
  const cases = ["ADMIN", "EMPLOYEE", "WAREHOUSE"];
  const data = {
    tickets:[{id:1,ticketId:321,remindAt:"2027-01-02T05:00:00Z"}], teams:{A:"عملیات"},mine:["A"],
    settings:[{team:"A",enabled:true,days:1,clock:"09:00",minutes:30}], tasks:[{id:11,title:"آزمایش تسک",status:"OPEN",toTeam:"A",dueAt:"2027-01-02T12:00:00Z",senderId:1,nextAlarm:"2027-01-02T05:00:00Z"}],
    problems:[{id:22,receiverName:"بار نمونه",receiverCity:"اصفهان",trackingCode:"A22",warehouseIssue:true}],
    dueRows:[{id:33,receiverName:"موعد نمونه",receiverCity:"تهران",trackingCode:"B33",promisedDeliveryDate:"2027-01-02T05:00:00Z"}],
    counts:[10,20,1,41], reminders:[{parcelId:33,parcel:{receiverName:"گیرنده یادآوری",trackingCode:"B33"},nextAt:"2027-01-02T05:00:00Z"}],
    trend:[{date:"2026-12-30T00:00:00Z",count:5,parcels:10}],postPending:3,active:[{team:"A"}]
  };
  const calls = [];
  const dom = new JSDOM('<!doctype html><html dir="rtl" lang="fa"><body><div id="root"></div></body></html>', {url:"https://example.test/dashboard"});
  const prior = new Map();
  function setGlobal(key,value){prior.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
  setGlobal("window",dom.window);setGlobal("document",dom.window.document);setGlobal("navigator",dom.window.navigator);setGlobal("localStorage",dom.window.localStorage);setGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  globalThis.__workHomeUser = {id:1,name:"مدیر نمونه",role:"ADMIN"};
  globalThis.__workHomeApi = {
    get:async(url,opts)=>{
      calls.push(["get",url,opts]);
      if(url==="/work")return {data};
      if(url==="/tickets"&&opts?.params?.summary)return {data:{total:3,open:1,urgent:1}};
      return {data:{items:[],tasks:[],total:0,unreadCount:0}};
    },
    put:async(url,body)=>{calls.push(["put",url,body]);return {data:{}};}
  };
  let root;
  try {
    const mockPlugin = {name:"work-home-fixture",setup(b){
      b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"work-home-fixture"}));
      b.onLoad({filter:/^api$/,namespace:"work-home-fixture"},()=>({contents:"export default globalThis.__workHomeApi"}));
      b.onResolve({filter:/\/context\/AuthContext(?:\.jsx)?$/},()=>({path:"auth",namespace:"work-home-fixture"}));
      b.onLoad({filter:/^auth$/,namespace:"work-home-fixture"},()=>({contents:"export const useAuth=()=>({user:globalThis.__workHomeUser,logout(){}})"}));
    }};
    const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/pages/WorkHome.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},loader:{".css":"empty"},plugins:[mockPlugin]});
    const require=createRequire(import.meta.url),module={exports:{}};
    new Function("require","module","exports",compiled.outputFiles[0].text)(require,module,module.exports);
    const Page=module.exports.default,{MemoryRouter}=require("react-router-dom"),{createRoot}=require("react-dom/client");
    for(const role of cases){
      globalThis.__workHomeUser={id:1,name:"کاربر نمونه",role};
      root=createRoot(document.getElementById("root"));
      await act(async()=>{root.render(React.createElement(MemoryRouter,{initialEntries:["/dashboard"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(Page)))});
      const screen=document.querySelector(".work-home-screen");
      assert.ok(screen,role);
      assert.equal(screen.querySelectorAll(".work-home-metrics > a").length,role==="WAREHOUSE"?4:6);
      assert.equal(screen.querySelectorAll(".work-home-panel").length,4);
      assert.equal(!!screen.querySelector(".work-home-trend"),role==="ADMIN");
      assert.equal(!!screen.querySelector("#rules"),role==="ADMIN");
      assert.equal(!!screen.querySelector('a[href="/postpaid?pending=1"]'),role==="ADMIN");
      assert.equal(!!screen.querySelector('a[href="/tickets?origin=sender"]'),role!=="WAREHOUSE");
      assert.ok(screen.querySelector('a[href="/tasks?id=11"]'));
      assert.ok(screen.querySelector('a[href="/warehouse-exit"]') || screen.querySelector('a[href="/shipments"]'));
      assert.ok(screen.textContent.includes("موعد نمونه"));
      assert.ok(screen.textContent.includes("گیرنده یادآوری"));
      if(role==="ADMIN"){
        const filter=screen.querySelector('[aria-label="تیم پیگیری"]');
        await act(async()=>{filter.value="A";filter.dispatchEvent(new dom.window.Event("change",{bubbles:true}))});
        assert.ok(calls.some(([method,url,opts])=>method==="get"&&url==="/work"&&opts?.params?.team==="A"));
        const next=[...screen.querySelectorAll("#due button")].find(btn=>btn.textContent==="بعدی");
        await act(async()=>{next.click()});
        assert.ok(calls.some(([method,url,opts])=>method==="get"&&url==="/work"&&opts?.params?.page===2));
        const form=screen.querySelector("#rules form");
        await act(async()=>{form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}))});
        assert.ok(calls.some(([method,url,body])=>method==="put"&&url==="/work/rules"&&body.team==="A"));
      }
      await act(async()=>{root.unmount()});root=null;
    }
    assert.ok(!calls.some(([,url])=>url==="/accounting/providers"));
  }finally{
    if(root)await act(async()=>{root.unmount()});
    dom.window.close();delete globalThis.__workHomeApi;delete globalThis.__workHomeUser;
    for(const [key,descriptor] of prior)descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key];
  }
});
