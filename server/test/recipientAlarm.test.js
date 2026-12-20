const test = require('node:test');
const assert = require('node:assert/strict');
const now = new Date();
const schedules = new Map();
const sent = [];
const db = {
  $transaction: fn => fn(db),
  parcelReminder: {
    findMany: () => [...schedules.values()].filter(r => r.nextAt <= now),
    deleteMany: ({where}) => ({count: Number(schedules.delete(where.parcelId))}),
    updateMany: ({where, data}) => {
      Object.assign(schedules.get(where.parcelId), data);
      return {count: 1};
    }
  },
  notification: {create: ({data}) => { sent.push(data); return data; }}
};
require.cache[require.resolve('../src/config/prisma')] = {exports:db};
require.cache[require.resolve('../src/realtime')] = {exports:{emitTopics(){},emitToUser(){}}};
const { processDueParcelReminders } = require('../src/services/parcelReminders.service');
test('one-off reminders fire once and existing recurring schedules retain their interval',async()=>{
  for (const [parcelId,intervalMinutes] of [[1,0],[2,15]]) {
    schedules.set(parcelId,{parcelId,intervalMinutes,userId:1,nextAt:now,parcel:{receiverName:'test',trackingCode:parcelId}});
  }
  await processDueParcelReminders(now);
  await processDueParcelReminders(now);
  assert.equal(sent.length,2);
  assert.equal(schedules.has(1),false);
  assert.equal(+schedules.get(2).nextAt,+now+900000);
});
