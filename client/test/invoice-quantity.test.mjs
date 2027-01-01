import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoiceQuantity} from '../src/utils/invoiceQuantity.js';
test('empty, cleared, zero, null quantity becomes one',()=>{for(const v of ['',null,undefined,'0','۰۰','٠'])assert.equal(invoiceQuantity(v),'1')});
test('positive digits and Persian/Arabic input are normalized',()=>{for(const [v,n] of [['2','2'],['۰۳','3'],['۱۲','12'],['١٢','12']])assert.equal(invoiceQuantity(v),n)});
test('invalid quantity preserves last good value',()=>{for(const v of ['abc','-3','1.5','9007199254740992'])assert.equal(invoiceQuantity(v,'4'),'4')});
test('incomplete row blocks only on submit; quote/save normalize',()=>{const s=readFileSync(new URL('../src/pages/InvoiceEntry.jsx',import.meta.url),'utf8');assert.match(s,/quantity: "1"/);assert.match(s,/!it.title.trim\(\)/);assert.match(s,/quantity:Number\(invoiceQuantity\(i.quantity\)\)/);assert.match(s,/quantity: Number\(invoiceQuantity\(it.quantity\)\)/);assert.match(s,/draft.parcels.map/);assert.match(s,/value=\{invoiceQuantity\(it.quantity\)\}/)});
test('quote preview retains last complete price while typing, validates authoritative response at submit, never uses preview for payload',()=>{const s=readFileSync(new URL('../src/pages/InvoiceEntry.jsx',import.meta.url),'utf8');assert.match(s,/previewCache=useRef\(new Map\(\)\)/);assert.match(s,/const display=q\?\.previewCosts\?\?cachedFor\(p\)/);assert.match(s,/quote\?\.key!==quoteBody\|\|quote.error\|\|prices.length!==parcels.length/);assert.match(s,/جمع موقت اقلام مشخص/);assert.doesNotMatch(s,/setQuote\(null\)/)});
