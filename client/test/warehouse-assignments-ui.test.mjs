import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import React,{act} from "react";
import {JSDOM} from "jsdom";
test("actual warehouses page loads multiple operators/carriers and saves one default of each",async()=>{
 const require=createRequire(import.meta.url),dom=new JSDOM('<!doctype html><html dir="rtl"><body><div id="root"></div></body></html>',{url:"https://example.test/warehouses"}),prior=new Map();
 for(const [k,v] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,location:dom.window.location,IS_REACT_ACT_ENVIRONMENT:true})){
 prior.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});}
 const ops=[{id:1,name:"متصدی اول"},{id:2,name:"متصدی دوم"}],carriers=[{code:"A",name:"باربری الف"},{code:"B",name:"باربری ب"}],calls=[];
 const row={operators:[ops[0]],carriers:[carriers[0]],defaultOperatorId:1,defaultCarrierCode:"A"};
 globalThis.__warehouseFixture={get:async url=>({data:url==="/warehouses"?{warehouses:[{id:7,province:"تهران",city:"تهران",isMain:true,person:{name:ops[0].name},lat:35.7,lng:51.4}]}:url.endsWith("foxpro-auto-route")?{enabled:false,from:"2026-10-01"}:url.endsWith("assignment-options")?{operators:ops,carriers}:row}),put:async(url,body)=>{calls.push([url,body]);return {data:{operators:ops,carriers,defaultOperatorId:2,defaultCarrierCode:"B"}}}};
 let root;
 try{
 const plugin={name:"warehouse-fixture",setup(b){b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"fixture"}));b.onLoad({filter:/^api$/,namespace:"fixture"},()=>({contents:"export default globalThis.__warehouseFixture"}));b.onResolve({filter:/\/components\/Layout$/},()=>({path:"layout",namespace:"fixture"}));b.onLoad({filter:/^layout$/,namespace:"fixture"},()=>({contents:"export default function Layout({children}){return children;}"}));b.onResolve({filter:/\/context\/AuthContext(?:\.jsx)?$/},()=>({path:"auth",namespace:"fixture"}));b.onLoad({filter:/^auth$/,namespace:"fixture"},()=>({contents:"export function useAuth(){return {user:{id:1,role:'ADMIN'}}}"}));}};
 const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/pages/WarehousesAdmin.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},plugins:[plugin]});
 const m={exports:{}};new Function("require","module","exports",compiled.outputFiles[0].text)(require,m,m.exports);
 const {createRoot}=require("react-dom/client"),{MemoryRouter}=require("react-router-dom");root=createRoot(document.getElementById("root"));
 await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/warehouses"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(m.exports.default))));
 const button=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("متصدیان و باربری‌های انبار"));assert.ok(button);
 await act(async()=>button.click());
 const add=async(label,value)=>{
  const select=document.querySelector(`[aria-label="${label}"]`);
  await act(async()=>{select.value=value;select.dispatchEvent(new dom.window.Event("change",{bubbles:true}));});
  await act(async()=>select.parentElement.querySelector("button").click());
 };
 await add("انتخاب از متصدیان تخلیه","2");await add("انتخاب از باربری‌ها","B");
 for(const suffix of ["operators","carriers"]){const radios=document.querySelectorAll(`input[name="warehouse-7-${suffix}"]`);assert.equal(radios.length,2);await act(async()=>radios[1].click());}
 await act(async()=>[...document.querySelectorAll("button")].find(b=>b.textContent.includes("ذخیرهٔ تخصیص‌ها")).click());
 assert.deepEqual(calls,[["/warehouses/7/assignments",{operatorIds:[1,2],carrierCodes:["A","B"],defaultOperatorId:2,defaultCarrierCode:"B"}]]);
 assert.ok(document.body.textContent.includes("تخصیص‌ها ذخیره شد"));
 }finally{if(root)await act(async()=>root.unmount());delete globalThis.__warehouseFixture;for(const [k,d] of prior){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}dom.window.close();}
});
