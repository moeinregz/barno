import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import React,{act} from "react";
import {JSDOM} from "jsdom";
test("finance group drilldown and receive/payment use scoped receipt version and persistent payment request key",async()=>{
 const require=createRequire(import.meta.url),dom=new JSDOM('<!doctype html><html dir="rtl"><body><div id="root"></div></body></html>',{url:"https://example.test/finance/carriers"}),prior=new Map();
 for(const [k,v] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,location:dom.window.location,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true})){
  prior.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});
 }
 const group={key:"p:8",name:"شخص نمونه",personId:8,cityCount:2,cities:["تهران","شیراز"],accounts:[{key:"k:1",name:"باربری نمونه",cityName:"تهران"}],accrual:200,payments:0,damage:30,deposits:0,receiverCollections:25,debt:170,claim:0};
 let row={parcelId:10,partyKey:"k:1",partyName:"باربری نمونه",receiptNo:"R-10",trackingCode:"T-10",entryDate:"2027-01-01",cityName:"تهران",version:"v1",contract:180,declared:200,difference:20,cityClaim:0,damage:30,damageAmount:30,paid:0,received:0,receiverCollections:25,remaining:170,canPay:true,canEditDamage:true,receiverConsentedDeliveryFee:true,receiverConsentedUnloadingFee:false};
 const calls=[];let first=true;
 globalThis.__partyFixture={get:async(url,opts)=>{calls.push(["get",url,opts?.params]);return {data:url.endsWith("/groups")?{rows:[group]}:url.endsWith("/receipts")?{rows:[{...row}]}:{rows:[]}}},patch:async(url,body)=>{calls.push(["patch",url,body]);row={...row,damageAmount:body.damageAmount,damage:body.damageAmount,version:"v2",remaining:150};return{data:{ok:true}}},post:async(url,body)=>{calls.push(["post",url,body]);if(first){first=false;throw Error("uncertain test transport");}row={...row,paid:body.amount,remaining:0,canPay:false};return{data:{ok:true}}}};
 let root;
 try{
  const plugin={name:"finance-fixture",setup(b){b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"fixture"}));b.onLoad({filter:/^api$/,namespace:"fixture"},()=>({contents:"export default globalThis.__partyFixture"}));b.onResolve({filter:/^\.\/Layout$/},()=>({path:"layout",namespace:"fixture"}));b.onLoad({filter:/^layout$/,namespace:"fixture"},()=>({contents:"export default function Layout({children}){return children;}"}));}};
  async function moduleOf(file){const compiled=await build({entryPoints:[fileURLToPath(new URL(file,import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},plugins:[plugin]});const m={exports:{}};new Function("require","module","exports",compiled.outputFiles[0].text)(require,m,m.exports);return m.exports.default;}
  const {createRoot}=require("react-dom/client"),{MemoryRouter,Routes,Route}=require("react-router-dom");
  root=createRoot(document.getElementById("root"));
  const Page=await moduleOf("../src/pages/FinanceLedger.jsx");
  await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/finance/carriers"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(Routes,null,React.createElement(Route,{path:"/finance/:kind",element:React.createElement(Page)})))));
  assert.ok(document.body.textContent.includes("شخص نمونه"));assert.ok(document.body.textContent.includes("شیراز"));
  const click=async(text)=>act(async()=>[...document.querySelectorAll("button")].find(b=>b.textContent.includes(text)).click());
  await click("ریز رسیدها");assert.ok(document.body.textContent.includes("R-10"));
  assert.ok(calls.some(([m,u,p])=>m==="get"&&u.endsWith("/receipts")&&p.groupKey==="p:8"));
  await click("ویرایش خسارت");
  const form=document.querySelector('form[aria-label="ویرایش خسارت رسید"]'),input=form.querySelector('[aria-label="مبلغ کل خسارت"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(input,"50");input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
  await act(async()=>form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
  assert.deepEqual(calls.find(x=>x[0]==="patch"),["patch","/admin/finance/carriers/receipts/10",{partyKey:"k:1",version:"v1",damageAmount:50}]);
  await click("ثبت پرداخت");
  const payment=document.querySelector('form[aria-label="ثبت پرداخت رسید"]');
  await act(async()=>payment.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
  assert.ok(document.querySelector('form[aria-label="ثبت پرداخت رسید"]'));
  await act(async()=>payment.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
  const posts=calls.filter(x=>x[0]==="post");assert.equal(posts.length,2);assert.equal(posts[0][1],"/admin/finance/carriers/receipts/10/payment");
  assert.equal(posts[0][2].partyKey,"k:1");assert.equal(posts[0][2].version,"v2");assert.equal(posts[0][2].amount,150);assert.equal(posts[0][2].requestKey,posts[1][2].requestKey);assert.match(posts[0][2].requestKey,/^[a-f0-9-]{36}$/);
  await act(async()=>root.unmount());root=createRoot(document.getElementById("root"));
  const Entry=await moduleOf("../src/pages/FinanceEntry.jsx");
  await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/finance-entry?kind=carriers&partyKey=p%3A8"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(Entry))));
  assert.equal(document.querySelector('[aria-label="طرف حساب رسیدها"]').value,"p:8");
  assert.ok(document.body.textContent.includes("R-10"));
 }finally{if(root)await act(async()=>root.unmount());delete globalThis.__partyFixture;for(const [k,d] of prior){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}dom.window.close();}
});
