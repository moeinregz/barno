import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import { JSDOM } from "jsdom";
import React, { act } from "react";

const cssPath = new URL("../src/styles/crm-detail-panel.css", import.meta.url);
test("CRM layout keeps equal desktop columns and responsive single/two-column fallbacks", () => {
  const css = postcss.parse(readFileSync(cssPath, "utf8"));
  const tracks = [];
  css.walkRules(".crm-detail-panel .crm-detail-grid", rule => {
    const col = rule.nodes.find(n => n.prop === "grid-template-columns");
    if (col) tracks.push([rule.parent.type === "atrule" ? rule.parent.params : "base", col.value]);
    if (rule.parent.type !== "atrule") assert.equal(rule.nodes.find(n => n.prop === "align-items")?.value, "stretch");
  });
  const shared = readFileSync(new URL("../src/styles/compact-recipient.css", import.meta.url), "utf8");
  assert.doesNotMatch(css.toString()+shared, /overflow-y:\s*(auto|scroll)|height:\s*var\(--recipient-compact-height\)/);
  // The visible white card must be the stretched grid item, not a short
  // inner box that stops after its last field. Both layouts share this rule.
  const common = postcss.parse(shared);
  const section = common.nodes.find(n => n.type === "rule" && n.selector.includes(":is(.arrival-detail-column, .crm-detail-section)"));
  assert.equal(section.nodes.find(n=>n.prop==="display").value,"flex");
  assert.equal(section.nodes.find(n=>n.prop==="background").value,"white");
  assert.equal(section.nodes.find(n=>n.prop==="border").value,"1px solid #d9e5ef");
  const body = common.nodes.find(n => n.type === "rule" && n.selector.endsWith(":is(.arrival-column-content, .crm-detail-section-body)"));
  assert.equal(body.nodes.find(n=>n.prop==="flex").value,"1 1 auto");
  const middle = css.nodes.find(n=>n.type==="atrule" && n.params==="(min-width: 69rem)").nodes
    .find(n=>n.type==="rule" && n.selector.includes(":nth-child(n+2):nth-child(-n+4)"));
  assert.match(middle.selector, / > \.recipient-readonly-inline$/);
  assert.equal(middle.nodes.find(n=>n.prop==="flex").value,"1 0 auto");
  assert.equal(middle.nodes.find(n=>n.prop==="align-items").value,"center");
  css.walkRules(rule=>{
    if (!rule.selector.includes(".crm-detail-section") || rule === middle) return;
    assert.ok(!rule.nodes.some(n=>n.type==="decl" && ["height","min-height","max-height","align-self","flex","background","border"].includes(n.prop)),
      "CRM must not override shared natural-height card styling: "+rule.selector);
  });

  assert.deepEqual(tracks, [
    ["base", "minmax(0, 1fr)"],
    ["(min-width: 33rem)", "repeat(2, minmax(0, 1fr))"],
    ["(min-width: 69rem)", "repeat(5, minmax(0, 1fr))"],
  ]);
});

test("CRM / ERM row drawer renders every section, preserves editable fields and save handlers", async () => {
  // Exercise the actual route /crm with a synthetic, in-memory API response.
  // No real backend/network calls are made, and nothing is written to production.
  const row = {
    id: 501, sender: "فرستنده تست", invoiceNumber: "12345", trackingCode: "TEST-501", receiverName: "گیرنده تست",
    city: "اصفهان", destinationHub: "مرکز", receiptNumber: "678", phone: "09120000000", orderDate: "2026-12-01",
    dispatchDate: "2026-12-02", arrivedDate: "2026-12-03", stage: 3, stageLabel: "رسید به مقصد",
    paymentMethod: "POSTPAID", exactAddress: "آدرس دقیق", arrivedAtDestination: true,
  };
  const returned = { ...row, id: 502, isReturnLoad: true, receiverName: "گیرنده برگشتی", trackingCode: "TEST-502" };
  const detail = {
    ...row, paymentMethod: "POSTPAID", deliveryMethod: "AT_TERMINAL", postDue: 98989989, senderAddress: "نشانی فرستنده",
    senderNote: "یادداشت فرستنده", content: "کالای نمونه", goodsQuantity: 2, havaleNumber: "حواله نمونه",
    receiptNote: "توضیحات رسید", tehranContact: "شماره تهران", operatorContact: "متصدی", unloadAddress: "آدرس تخلیه",
    unloadNote: "توضیح تخلیه", promisedDeliveryDate: "2026-12-04", promisedDeliveryNote: "موعد",
    outOfCity: false, waitingCost: 0, waitingNote: "", callsCount: 2, issuesCount: 1,
    deliveryPolicy: { allowed: ["MANUAL", "RECEIPT", "CODE"], pakshoma: false },
  };
  const calls = [];
  globalThis.__crmLayoutMock = {
    get: async (url) => {
      calls.push(["get", url]);
      if (url === "/crm/parcels") return { data: { rows: [row, returned], pageSize: 50, total: 2 } };
      if (url === "/crm/parcels/501" || url === "/crm/parcels/502") return { data: { parcel: detail } };
      if (url.endsWith("/reminder")) return { data: { reminder: null } };
      if (url === "/tickets") return { data: { items: [], total: 0 } };
      return { data: { items: [], tasks: [], total: 0, unreadCount: 0 } };
    },
    put: async (url, body) => {
      calls.push(["put", url, body]);
      if (url === "/crm/parcels/501/info") Object.assign(detail, body);
      if (url.endsWith("/receiver-payment-consent")) { Object.assign(detail, body); return { data: {receiverConsentedDeliveryFee:!!detail.receiverConsentedDeliveryFee,receiverConsentedUnloadingFee:!!detail.receiverConsentedUnloadingFee} }; }
      return { data: { reminder: { intervalMinutes: 0, nextAt: "2026-12-31T22:45:00Z" } } };
    },
    post: async (url, body) => { calls.push(["post", url, body]); return { data: {} }; },
  };
  const dom = new JSDOM('<!doctype html><html lang="fa" dir="rtl"><body><div id="root"></div></body></html>', { url: "https://example.test/crm" });
  const prior = new Map();
  function setGlobal(key, val) {
    prior.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: val });
  }
  setGlobal("window", dom.window);
  setGlobal("document", dom.window.document);
  setGlobal("navigator", dom.window.navigator);
  setGlobal("localStorage", dom.window.localStorage);
  setGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let root;
  try {
    const mockApi = {
      name: "crm-layout-test-api",
      setup(b) {
        b.onResolve({ filter: /\/api\/axios(?:\.js)?$/ }, () => ({ path: "api", namespace: "crm-fixture" }));
        b.onLoad({ filter: /^api$/, namespace: "crm-fixture" }, () => ({ contents: "export default globalThis.__crmLayoutMock" }));
        b.onResolve({ filter: /\/context\/AuthContext(?:\.jsx)?$/ }, () => ({ path: "auth", namespace: "crm-fixture" }));
        b.onLoad({ filter: /^auth$/, namespace: "crm-fixture" }, () => ({ contents: 'const user={id:1,name:"مدیر نمونه",role:"ADMIN"}; export function useAuth(){return {user,logout(){}}}' }));
      },
    };
    const compiled = await build({
      entryPoints: [fileURLToPath(new URL("../src/pages/CrmErm.jsx", import.meta.url))],
      bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic", packages: "external",
      define: { "import.meta.env": "{}" }, loader: { ".css": "empty" }, plugins: [mockApi],
    });
    const require = createRequire(import.meta.url);
    const { MemoryRouter } = require("react-router-dom");
    const module = { exports: {} };
    new Function("require", "module", "exports", compiled.outputFiles[0].text)(require, module, module.exports);
    const Page = module.exports.default;
    const { createRoot } = require("react-dom/client");
    root = createRoot(document.getElementById("root"));
    await act(async () => { root.render(React.createElement(MemoryRouter, { initialEntries: ["/crm"], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, React.createElement(Page))); });
    const click = async node => { assert.ok(node); await act(async () => { node.click(); }); };
    const expand = async name => {
      const tr = [...document.querySelectorAll('tbody tr[title]')].find(el => el.textContent.includes(name));
      assert.ok(tr, name);
      await act(async () => { tr.click(); await new Promise(r => setTimeout(r, 235)); });
      return document.querySelector(".crm-detail-panel");
    };
    const panel = await expand("گیرنده تست");
    assert.ok(panel);
    assert.equal(panel.querySelectorAll(".crm-detail-heading, .crm-detail-section h3").length,0);
    assert.deepEqual([...panel.querySelectorAll(".crm-detail-section")].map(h=>h.getAttribute("aria-label")), [
      "وضعیت مرسوله","فرستنده و موعد تحویل","کالا و اطلاعات ارسال","تخلیه بار","هزینه و کرایه"
    ]);
    for (const label of ["ارسال","رسیده به مقصد","تحویل به گیرنده","مبلغ وصول پس‌کرایه (ریال)","آدرس فرستنده","توضیح فرستنده","پیگیری گیرنده","توضیحات رسید","کالا","ش حواله","کرایه و تحویل","آدرس دقیق","شماره تخلیه بار (تهران)","متصدی تخلیه بار","آدرس تخلیه بار","توضیح تخلیه بار","موعود تحویل","توضیح موعود","خارج شهر","اضافه خارج از شهر (ریال)","هزینه معطلی (ریال)","توضیح معطلی"]) {
      assert.ok([...panel.querySelectorAll(".recipient-label")].some(e=>e.textContent===label), label);
    }
    const field = label => [...panel.querySelectorAll(".recipient-field")].find(el=>el.querySelector(".recipient-label")?.textContent===label);
    assert.equal(field("مرحله"), undefined);
    assert.equal(panel.querySelector(".crm-detail-section .recipient-label").textContent,"پیگیری گیرنده");
    const sections = [...panel.querySelectorAll(".crm-detail-section")];
    for(const [label,index] of [["پیگیری گیرنده",0],["موعود تحویل",1],["توضیح موعود",1],["توضیحات رسید",2]]) {
      assert.ok(sections[index].contains(field(label)), label);
    }
    const reminder = panel.querySelector('.crm-reminder-strip.arrival-reminder-strip[aria-label="یادآوری"]');
    assert.ok(reminder);
    assert.equal(reminder.querySelector("header h3").textContent,"یادآوری");
    assert.ok(reminder.querySelector("input[type=time]"));
    const option = field("خارج شهر").querySelector("select");
    await act(async () => {
      option.value = "1"; option.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    assert.ok(field("اضافه خارج از شهر (ریال)").querySelector("input"));
    await click([...panel.querySelectorAll("button")].find(btn=>btn.textContent === "انصراف"));
    assert.ok(!field("اضافه خارج از شهر (ریال)").querySelector("input"));
    const note = field("توضیح معطلی").querySelector("input");
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(note, "یادداشت جدید");
      note.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    const delivery=panel.querySelector('input[name="receiverConsentedDeliveryFee"]');
    const unload=panel.querySelector('input[name="receiverConsentedUnloadingFee"]');
    assert.ok(delivery&&unload);
    assert.equal(delivery.checked,false);assert.equal(unload.checked,false);
    await click(delivery);assert.equal(delivery.checked,true);assert.equal(unload.checked,false);
    await click(unload);assert.equal(delivery.checked,true);assert.equal(unload.checked,true);
    await click(delivery);assert.equal(delivery.checked,false);assert.equal(unload.checked,true);
    assert.equal(note.value,"یادداشت جدید");
    assert.ok(!calls.some(([verb,url])=>verb==="put"&&url.endsWith("/info")));
    assert.deepEqual(calls.filter(([verb,url])=>verb==="put"&&url.endsWith("/receiver-payment-consent")).map(([, ,body])=>body),[
      {receiverConsentedDeliveryFee:true},{receiverConsentedUnloadingFee:true},{receiverConsentedDeliveryFee:false}]);
    const saveButton = [...panel.querySelectorAll("button")].find(btn=>btn.type === "submit");
    assert.equal(saveButton.disabled, false);
    await click(saveButton);
    assert.ok(calls.some(([verb,url,body])=>verb==="put"&&url==="/crm/parcels/501/info"&&body.waitingNote==="یادداشت جدید"&&body.pettyCashAccountId===null));
    const proof = field("تحویل به گیرنده");
    assert.ok(proof.querySelector('[aria-label="روش تأیید تحویل"]'));
    await click([...reminder.querySelectorAll("button")].find(btn=>btn.textContent==="۱۰ دقیقه"));
    const activate = [...reminder.querySelectorAll("button")].find(btn=>btn.textContent==="فعال کردن");
    assert.equal(activate.disabled,false);
    await click(activate);
    assert.ok(calls.some(([verb,url,body])=>verb==="put"&&url==="/crm/parcels/501/reminder"&&typeof body.startAt==="string"));
    const returnPanel = await expand("گیرنده برگشتی");
    assert.ok(returnPanel.textContent.includes("تحویل از گیرنده"));
    assert.ok(returnPanel.textContent.includes("تحویل به فرستنده"));
    assert.equal(document.querySelectorAll(".crm-detail-section").length,5);
  } finally {
    if (root) await act(async () => { root.unmount(); });
    dom.window.close();
    delete globalThis.__crmLayoutMock;
    for (const [key, descriptor] of prior) descriptor ? Object.defineProperty(globalThis,key,descriptor) : delete globalThis[key];
  }
});
