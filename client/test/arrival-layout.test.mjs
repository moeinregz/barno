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
