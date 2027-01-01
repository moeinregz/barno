import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import React,{act} from "react";
import {JSDOM} from "jsdom";
test("actual city report filters receipts and saves explicit revisioned cost edits",async()=>{
 const requires=createRequire(import.meta.url),dom=new JSDOM('<!doctype html><html lang="fa" dir="rtl"><body><div id="root"></div></body></html>',{url:"https://example.test/finance/cities"}),prior=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,location:dom.window.location,IS_REACT_ACT_ENVIRONMENT:true})){
 prior.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}
 let root;const calls=[],revision="2027-01-01T00:00:00.000Z";
 const row=(id,city)=>({id,invoiceId:id,invoice:"IN-"+id,date:"2027-01-01",company:"نمونه",receiver:"گیرنده "+id,city,carrierName:"باربری نمونه",hub:city,receipt:"R-"+id,tracking:"T-"+id,missing:0,fare:1000,insurance:0,vat:0,carrier:1000,unload:100,extra:0,tax:0,clearance:0,revenue:1000,expense:100,profit:900,cityReceipt:{revision,carrierName:"باربری نمونه",carrierFreightCost:500,declaredCarrierFreightCost:1000,carrierCityCost:0,unloadPercent:10,unloadFee:100,receiverConsentedUnloadingFee:true}});
 const data={rows:[row(1,"تهران"),row(2,"شیراز")],staff:[],plans:[],provinces:[]};
 globalThis.__cityFixture={get:async(url,opts)=>{calls.push(["get",url,opts]);return {data:url==="/accounting/report"?data:url==="/accounting/city-receipts/carriers"?["باربری نمونه"]:[]}},put:async(url,body)=>{calls.push(["put",url,body]);return {data:{}}}};
 try{
 const plugin={name:"city-accounting-fixture",setup(b){b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"fixture"}));b.onLoad({filter:/^api$/,namespace:"fixture"},()=>({contents:"export default globalThis.__cityFixture"}));b.onResolve({filter:/^\.\/Layout$/},()=>({path:"layout",namespace:"fixture"}));b.onLoad({filter:/^layout$/,namespace:"fixture"},()=>({contents:"export default function Layout({children}){return children;}"}));}};
 const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/components/Accounts.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},plugins:[plugin]});
 const m={exports:{}};new Function("require","module","exports",compiled.outputFiles[0].text)(requires,m,m.exports);
 const {createRoot}=requires("react-dom/client"),{MemoryRouter}=requires("react-router-dom");root=createRoot(document.getElementById("root"));
 await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/finance/cities"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(m.exports.default,{view:"city"}))));
 assert.ok(document.querySelector('[aria-label="ویرایش رسید R-1"]'));assert.ok(document.querySelector('[aria-label="ویرایش رسید R-2"]'));
 const filter=document.querySelector('[aria-label="فیلتر شهر"]');assert.equal(filter.value,"");
 await act(async()=>{filter.value="تهران";filter.dispatchEvent(new dom.window.Event("change",{bubbles:true}))});
 assert.ok(!document.querySelector('[aria-label="ویرایش رسید R-2"]'));
 await act(async()=>document.querySelector('[aria-label="ویرایش رسید R-1"]').click());
 const form=document.querySelector('[role="dialog"][aria-label="ویرایش رسید شهر"] form'),input=form.querySelector('[aria-label="طلب خرج شهری از باربری"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(input,"123");input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
 await act(async()=>form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
 assert.deepEqual(calls.find(x=>x[0]==="put"),["put","/accounting/city-receipts/1",{revision,changes:{carrierCityCost:123},pettyCashAccountId:null}]);
 assert.equal(document.querySelector('[aria-label="فیلتر شهر"]').value,"تهران");
 assert.ok(calls.filter(x=>x[1]==="/accounting/report").length>=2);
 }finally{if(root)await act(async()=>root.unmount());delete globalThis.__cityFixture;for(const [key,d] of prior){if(d)Object.defineProperty(globalThis,key,d);else delete globalThis[key];}dom.window.close();}
});
