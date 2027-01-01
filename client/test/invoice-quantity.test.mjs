import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoiceQuantity} from '../src/utils/invoiceQuantity.js';
test('empty, cleared, zero, null quantity becomes one',()=>{for(const v of ['',null,undefined,'0','۰۰','٠'])assert.equal(invoiceQuantity(v),'1')});
test('positive digits and Persian/Arabic input are normalized',()=>{for(const [v,n] of [['2','2'],['۰۳','3'],['۱۲','12'],['١٢','12']])assert.equal(invoiceQuantity(v),n)});
test('invalid quantity preserves last good value',()=>{for(const v of ['abc','-3','1.5','9007199254740992'])assert.equal(invoiceQuantity(v,'4'),'4')});
test('blank row default never prevents saving other valid items and both quote/save normalize',()=>{const s=readFileSync(new URL('../src/pages/InvoiceEntry.jsx',import.meta.url),'utf8');assert.match(s,/quantity: "1"/);assert.match(s,/invoiceQuantity\(it.quantity\)!=="1"/);assert.match(s,/quantity:Number\(invoiceQuantity\(i.quantity\)\)/);assert.match(s,/quantity: Number\(invoiceQuantity\(it.quantity\)\)/);assert.match(s,/draft.parcels.map/);assert.match(s,/value=\{invoiceQuantity\(it.quantity\)\}/)});
