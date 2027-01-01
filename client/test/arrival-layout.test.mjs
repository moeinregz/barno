import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import postcss from "postcss";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../src/pages/ArrivalStatus.jsx");
const app = read("../src/App.jsx");
const css = postcss.parse(read("../src/styles/arrival-details.css"));

function layoutRule(media) {
  const container = media ? css.nodes.find(node => node.type === "atrule" && node.name === "media" && node.params === media) : css;
  const rule = container.nodes.find(node => node.type === "rule" && node.selector === ".arrival-details .arrival-detail-grid");
  return Object.fromEntries(rule.nodes.filter(node => node.type === "decl").map(node => [node.prop, node.value]));
}

test("expanded ArrivalStatus at its protected entry point has seven semantically named cards in a single equal-track desktop grid", () => {
  assert.match(app, /path="\/arrival-status"[\s\S]{0,160}<ArrivalStatus/);
  assert.match(page, /role="region" aria-label="جزئیات گیرنده"/);
  assert.deepEqual([...page.matchAll(/<ArrivalDetailColumn title="([^"]+)"/g)].map(m => m[1]), ["وضعیت و تحویل", "اطلاعات بار", "انبار و متصدی", "هزینه‌های جانبی", "کرایه باربری", "هزینه تخلیه", "اطلاعات سفیر"]);
  assert.equal(layoutRule().display, "grid");
  assert.equal(layoutRule()["grid-template-columns"], "repeat(7, minmax(0, 1fr))");
  assert.equal(layoutRule()["align-items"], "stretch");
  assert.doesNotMatch(page,/arrival-detail-banner|arrival-column-heading/);
  assert.match(page,/section className="recipient-column arrival-detail-column" aria-label=\{title\}/);
});

test("arrival columns remain equal height and grow with content instead of scrolling or clipping", () => {
  const shared = postcss.parse(read("../src/styles/compact-recipient.css"));
  const relevant = css.toString() + shared.toString();
  assert.doesNotMatch(relevant, /overflow-y:\s*(auto|scroll)|height:\s*var\(--recipient-compact-height\)|overflow-x:\s*hidden/);
  assert.match(relevant, /recipient-readonly-inline[\s\S]*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\)/);
  assert.match(relevant, /white-space: pre-line/);
  assert.match(relevant, /overflow-wrap: anywhere/);
  assert.ok(shared.toString().includes("flex: 0 0 auto"));
});

test("responsive cards break into equal 4, 2 and single column layouts before controls become too narrow", () => {
  assert.equal(layoutRule("(max-width: 1279px)")["grid-template-columns"], "repeat(4, minmax(0, 1fr))");
  assert.equal(layoutRule("(max-width: 899px)")["grid-template-columns"], "repeat(2, minmax(0, 1fr))");
  assert.equal(layoutRule("(max-width: 529px)")["grid-template-columns"], "minmax(0, 1fr)");
});

test("reorganization preserves arrival, proof, reminder, financial and ambassador editing controls", () => {
  for (const key of ["outOfCityExtraFreightCost", "waitingCost", "unloadCarryToTrip", "carrierFreightCost", "carrierOtherCosts", "declaredCarrierFreightCost", "carrierCityCost", "unloadPercent", "unloadFee", "unloadCarryToSite", "ambassadorCost"]) assert.ok(page.includes(`field("${key}"`), key);
  assert.match(page, /<DeliveryProof[\s\S]{0,130}onTick=\{patch=>tickFlags\(r,patch\)\}/);
  assert.match(page, /className="arrival-reminder-strip"[\s\S]{0,180}<RecipientReminder key=\{r.id\} parcelId=\{r.id\}/);
  assert.match(page, /className="recipient-details arrival-details" onSubmit=\{save\}/);
  assert.match(page, /type="submit"[^>]+disabled=\{saving \|\| !changed.length\}/);
  assert.match(page, /data-ambassador-dirty=\{changed \? "true" : undefined\}[^>]+onClick=\{saveNotes\}/);
  assert.ok(page.includes('api.put(`/crm/parcels/${detail.id}/arrival-expense`'));
  assert.ok(page.includes('api.put(`/crm/parcels/${detail.id}/arrival-notes`'));
  assert.match(page, /onClick=\{\(\) => setCallsFor\(r.id\)\}/);
});

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import React,{act} from "react";

test("actual arrival drawer opens with seven compact title-free columns and all controls mounted", async()=>{
  const row={id:71,invoiceNumber:"12345",sender:"فرستنده نمونه",receiverName:"گیرنده نمونه",trackingCode:"TEST-71",phone:"09120000000",city:"تبریز",destinationHub:"تبریز",carrierName:"باربری تست",stage:3,stageLabel:"رسیده به مقصد",isSend:true,arrivedAtDestination:true,isReturnLoad:true,receivedFromReceiver:true,arrivedDate:"2026-12-31",dispatchDate:"2026-12-30",paymentMethod:"POSTPAID"};
  const longUnloadNote="توضیحات کامل و طولانی تخلیه ".repeat(20);
  const detail={...row,unloadNote:longUnloadNote,postDue:200000,arrivalShowPickupTrip:true,outOfCityExtraFreightCost:10000,waitingCost:2000,carrierFreightCost:300000,carrierOtherCosts:1000,declaredCarrierFreightCost:320000,carrierCityCost:500,unloadPercent:2,unloadCarryToSite:1000,unloadCarryToTrip:4000,ambassador:"سفیر نمونه",ambassadorNote:"شرح",ambassadorCost:100,deliveryPolicy:{allowed:["MANUAL","RECEIPT","CODE"],pakshoma:false},receiptNote:"رسید آزمایشی",senderAddress:"نشانی فرستنده",senderNote:"توضیح فرستنده",issueNotes:["ایراد نمونه"],operatorContact:"متصدی نمونه",tehranContact:"متصدی تهران"};
  const calls=[];
  globalThis.__arrivalFixture={get:async url=>{
    if(url==="/arrivals")return {data:{rows:[row],total:1,pageSize:50,summary:null}};
    if(url==="/crm/parcels/71")return {data:{parcel:detail}};
    if(url==="/crm/ambassadors")return {data:{rows:[]}};
    if(url.endsWith("/reminder"))return {data:{reminder:null}};
    return {data:{items:[],rows:[],tasks:[],total:0,summary:{},unreadCount:0}};
  },put:async (url,body)=>{calls.push([url,body]);if(url.endsWith("/receiver-payment-consent")){Object.assign(detail,body);return {data:{receiverConsentedDeliveryFee:!!detail.receiverConsentedDeliveryFee,receiverConsentedUnloadingFee:!!detail.receiverConsentedUnloadingFee}};}return {data:{reminder:{nextAt:"2026-12-31T23:00:00Z",intervalMinutes:0}}}}};
  const dom=new JSDOM('<!doctype html><html dir="rtl"><body><div id="root"></div></body></html>',{url:"https://example.test/arrival-status"});
  const prior=new Map();
  const set=(k,v)=>{prior.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});};
  set("window",dom.window);set("document",dom.window.document);set("navigator",dom.window.navigator);set("localStorage",dom.window.localStorage);set("IS_REACT_ACT_ENVIRONMENT",true);
  let root;
  try {
    const plugin={name:"arrival-fixture",setup(b){
      b.onResolve({filter:/\/api\/axios(?:\.js)?$/},()=>({path:"api",namespace:"fixture"}));
      b.onLoad({filter:/^api$/,namespace:"fixture"},()=>({contents:"export default globalThis.__arrivalFixture"}));
      b.onResolve({filter:/\/context\/AuthContext(?:\.jsx)?$/},()=>({path:"auth",namespace:"fixture"}));
      b.onLoad({filter:/^auth$/,namespace:"fixture"},()=>({contents:"export function useAuth(){return {user:{id:1,role:'ADMIN',name:'آزمایشی'},logout(){}}}"}));
    }};
    const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/pages/ArrivalStatus.jsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},loader:{".css":"empty"},plugins:[plugin]});
    const require=createRequire(import.meta.url),mod={exports:{}};
    new Function("require","module","exports",compiled.outputFiles[0].text)(require,mod,mod.exports);
    const {MemoryRouter}=require("react-router-dom");
    const {createRoot}=require("react-dom/client");
    root=createRoot(document.getElementById("root"));
    await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:["/arrival-status"],future:{v7_startTransition:true,v7_relativeSplatPath:true}},React.createElement(mod.exports.default))));
    const button=document.querySelector('button[aria-label="جزئیات گیرنده نمونه"]');
    assert.ok(button);
    await act(async()=>{button.click();await new Promise(r=>setTimeout(r,250));});
    const panel=document.querySelector(".arrival-details");
    assert.ok(panel);
    assert.equal(panel.querySelectorAll(".arrival-detail-grid > .arrival-detail-column").length,7);
    assert.equal(panel.querySelectorAll(".arrival-detail-banner,.arrival-detail-column h3").length,0);
    const labels=[...panel.querySelectorAll(".recipient-label")].map(x=>x.textContent);
    for(const name of ["بار برگشتی","ارسال برگشتی","رسیده به باربری","تحویل به فرستنده","مبلغ وصول پس‌کرایه (ریال)","توضیحات رسید","کالا","آدرس گیرنده","انبار تخلیه","نام و شماره متصدی","توضیح هزینه‌ها","کرایه قراردادی باربری (ریال)","درصد کف تخلیه","هزینه تخلیه بار (ریال)","هزینه سفیر (ریال)"])assert.ok(labels.includes(name),name);
    const warehouse = panel.querySelector('section[aria-label="انبار و متصدی"]');
    const warehouseFields = [...warehouse.querySelectorAll(".recipient-readonly-inline")];
    assert.equal(warehouseFields.length, 7);
    assert.ok(warehouse.textContent.includes(longUnloadNote));
    const disclosure = warehouse.querySelector(".recipient-long-value");
    assert.ok(disclosure);
    assert.equal(disclosure.open,false);
    assert.equal(disclosure.querySelector(".recipient-note-full").textContent,longUnloadNote);
    await act(async()=>disclosure.querySelector("summary").click());
    assert.equal(disclosure.open,true);
    const delivery=panel.querySelector('input[name="receiverConsentedDeliveryFee"]');
    const unload=panel.querySelector('input[name="receiverConsentedUnloadingFee"]');
    assert.ok(delivery&&unload);
    assert.equal(delivery.checked,false);assert.equal(unload.checked,false);
    const waitCost=panel.querySelector('input[aria-label="هزینه معطلی"]');
    await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(waitCost,"12345");waitCost.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
    const dirtyValue=waitCost.value;
    await act(async()=>delivery.click());assert.equal(delivery.checked,true);assert.equal(unload.checked,false);
    await act(async()=>unload.click());assert.equal(delivery.checked,true);assert.equal(unload.checked,true);
    await act(async()=>delivery.click());assert.equal(delivery.checked,false);assert.equal(unload.checked,true);
    assert.equal(waitCost.value,dirtyValue);
    assert.deepEqual(calls.filter(([url])=>url.endsWith("/receiver-payment-consent")).map(([,body])=>body),[
      {receiverConsentedDeliveryFee:true},{receiverConsentedUnloadingFee:true},{receiverConsentedDeliveryFee:false}]);
    assert.ok(!calls.some(([url])=>url.endsWith("/arrival-expense")));
    assert.ok(panel.querySelector(".arrival-reminder-strip input[type=time]"));
    const quick=[...panel.querySelectorAll(".arrival-reminder-strip button")].find(x=>x.textContent==="۱۰ دقیقه");
    await act(async()=>quick.click());
    const activate=[...panel.querySelectorAll(".arrival-reminder-strip button")].find(x=>x.textContent==="فعال کردن");
    assert.equal(activate.disabled,false);
    await act(async()=>activate.click());
    assert.ok(calls.some(([url,body])=>url==="/crm/parcels/71/reminder" && typeof body.startAt==="string"));
    assert.ok([...panel.querySelectorAll("button")].some(x=>x.textContent.includes("ذخیره هزینه‌ها")));
    assert.ok([...panel.querySelectorAll("button")].some(x=>x.textContent.includes("ذخیره سفیر")));
  }finally{
    if(root)await act(async()=>root.unmount());dom.window.close();delete globalThis.__arrivalFixture;
    for(const [k,v] of prior)v?Object.defineProperty(globalThis,k,v):delete globalThis[k];
  }
});
