import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { panelNavGroups } from "../src/panelNavGroups.js";

const visible = (role, counts) => Object.fromEntries(panelNavGroups(role, counts).flatMap(g => g.items.map(i => [i.to, {group:g.key,...i}])));
test("all staff menu changes are correctly grouped, with existing badges", () => {
  const admin = visible("ADMIN", {pendingCount:8,paymentRequestCount:2});
  assert.equal(admin["/pickup-contracts"].group,"settings");
  assert.equal(admin["/invoices/pending"].group,"reports");
  assert.equal(admin["/invoices/pending"].badge,8);
  assert.equal(admin["/call-reports"].group,"reports");
  assert.equal(admin["/route-finder"].group,"support");
  assert.equal(admin["/finance-entry"].badge,2);
  for (const role of ["ADMIN","EMPLOYEE","COMPANY","WAREHOUSE"]) {
    const menu = visible(role);
    for (const removed of ["/invoices/pending-foxpro","/delivery-codes","/track","/notifications"]) assert.equal(menu[removed],undefined);
    const items = panelNavGroups(role).flatMap(g=>g.items);
    assert.equal(new Set(items.map(i=>i.to)).size,items.length);
  }
});
test("group changes preserve access for each role rather than granting admin permissions", () => {
  const employee = visible("EMPLOYEE");
  assert.equal(employee["/invoices/pending"].group,"reports");
  assert.equal(employee["/route-finder"].group,"support");
  for (const role of ["EMPLOYEE","COMPANY","WAREHOUSE"]) {
    const links = visible(role);
    assert.equal(links["/call-reports"],undefined);
    assert.equal(links["/pickup-contracts"],undefined);
  }
  for (const role of ["COMPANY","WAREHOUSE"]) {
    const links = visible(role);
    assert.equal(links["/invoices/pending"],undefined);
    assert.equal(links["/route-finder"],undefined);
  }
});
test("public tracking, driver delivery and reminder links survive, retired pages redirect", () => {
  const app = readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
  const layout = readFileSync(new URL("../src/components/Layout.jsx",import.meta.url),"utf8");
  const staff = readFileSync(new URL("../src/components/StaffOverview.jsx",import.meta.url),"utf8");
  const home = readFileSync(new URL("../src/pages/Home.jsx",import.meta.url),"utf8");
  assert.match(app,/path="\/track" element={<TrackPublic \/>}/);
  assert.match(app,/path="\/driver" element={<DriverDelivery \/>}/);
  assert.match(home,/to="\/track"/);
  assert.match(app,/path="\/invoices\/pending-foxpro"[\s\S]*?<Navigate to="\/shipments" replace \/>/);
  assert.match(app,/path="\/delivery-codes"[\s\S]*?<Navigate to="\/crm" replace \/>/);
  assert.match(layout,/to="\/notifications"/);
  assert.equal((layout.match(/\{reminderLink\}/g)||[]).length,2);
  assert.doesNotMatch(staff,/to="\/invoices\/pending-foxpro"/);
});
