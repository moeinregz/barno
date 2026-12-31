import test from "node:test";
import assert from "node:assert/strict";
import { emptyReminderStack, addReminder, dismissReminder, readReminderStack, saveReminderStack } from "../src/utils/reminderStack.js";

const reminder=(id)=>({id,kind:"PARCEL_REMINDER",title:"تست "+id,link:"/tasks?id="+id});
test("new alerts stack above older alerts and duplicate events cannot replace or dismiss them",()=>{
  let state=emptyReminderStack();
  state=addReminder(state,reminder(1));
  state=addReminder(state,reminder(2));
  assert.deepEqual(state.items.map(x=>x.id),["2","1"]);
  assert.equal(addReminder(state,reminder(1)),state);
  assert.equal(addReminder(state,{id:3,kind:"OTHER"}),state);
  state=dismissReminder(state,2);
  assert.deepEqual(state.items.map(x=>x.id),["1"]);
  assert.equal(addReminder(state,reminder(2)),state);
  state=addReminder(state,reminder(3));
  assert.deepEqual(state.items.map(x=>x.id),["3","1"]);
});
test("unclosed alerts survive reload and stay scoped to the logged-in user",()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const original=addReminder(addReminder(emptyReminderStack(),reminder(1)),reminder(2));
  saveReminderStack(storage,14,original);
  assert.deepEqual(readReminderStack(storage,14),original);
  assert.deepEqual(readReminderStack(storage,15),emptyReminderStack());
  const next=dismissReminder(readReminderStack(storage,14),1);
  saveReminderStack(storage,14,next);
  assert.deepEqual(readReminderStack(storage,14).items.map(x=>x.id),["2"]);
});
