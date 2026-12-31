const test = require('node:test');
const assert = require('node:assert/strict');
const realtime = require.resolve('../src/realtime');
const events = [];
const payloads = [];
require.cache[realtime] = { exports: {emitTopics(){}, emitToUser(id,name,payload){ events.push(id); payloads.push(payload); }} };
const { alarms, statement, dueFilter } = require('../src/services/work');
const { transition, access } = require('../src/services/teamTasks');

test('one driver, two senders, nine recipients, category overrides base unit', () => {
  const c = {unit:100000, rates:'[{"name":"کارتن","rate":150000}]'};
  const parcels = Array.from({length:9}, (_,i)=>({
    pickupSender:i<4?'احمدی':'رضایی',receiverName:String(i),
    items:JSON.stringify([{title:'کالا',quantity:2,pickupCategory:i<4?'کارتن':null}])
  }));
  const result = statement(c,parcels);
  assert.equal(result.lines.length,9);
  assert.equal(result.lines[4].sender,'رضایی');
  assert.equal(result.total,2200000);
  assert.equal(statement({...c,unit:0},parcels).total,null);
  assert.equal(statement(c,[...parcels,{items:null}]).total,null);
  assert.equal(statement(c,[{items:[{title:'کالا',quantity:null}]}]).total,null);
});

test('warehouse threshold at 08:00 Tehran is two calendar days ahead',()=>{
  const rule = {team:'WAREHOUSE',days:2,clock:'08:00'};
  const where = dueFilter(rule,new Date('2026-01-31T04:30:00Z'));
  assert.equal(+where.promisedDeliveryDate.lt,Date.parse('2026-02-03T00:00:00+03:30'));
  assert.equal(where.isSend,false);
  assert.equal(where.isTahvil,false);
  assert.equal(dueFilter({...rule,team:'SUPPORT'},new Date()).isSend,undefined);
});

test('personal completion closes while delegated work requires review',()=>{
  const owner={id:1,teams:[]}, colleague={id:2,teams:['SUPPORT']};
  const task={senderId:1,assigneeId:1,toTeam:'PERSONAL',status:'OPEN'};
  assert.equal(transition(task,owner,'DONE'),'CLOSED');
  assert.equal(access(task,colleague).visible,false);
  const delegated={...task,toTeam:'SUPPORT',assigneeId:2};
  assert.equal(transition(delegated,colleague,'DONE'),'REVIEW');
  assert.equal(transition({...delegated,status:'REVIEW'},owner,'APPROVE'),'CLOSED');
});

test('task alarm delivered to designated person once per interval, stops in review',async()=>{
  const now=new Date();
  const task={id:4,senderId:1,assigneeId:2,toTeam:'SUPPORT',status:'OPEN',nextAlarm:now,repeatMinutes:20};
  const db={
    $transaction:fn=>fn(db),
    user:{findMany:()=>[1,2,3].map(id=>({id,role:'EMPLOYEE'}))},
    taskMember:{findMany:()=>[2,3].map(userId=>({userId,team:'SUPPORT'}))},
    deadlineRule:{findMany:()=>[]},
    notification:{createMany(){}},
    teamTask:{
      findMany:({where})=>task.status===where.status&&task.nextAlarm<=where.nextAlarm.lte?[{...task}]:[],
      updateMany:({where,data})=>{
        if(where.nextAlarm!==task.nextAlarm||where.status!==task.status)return {count:0};
        Object.assign(task,data);
        return {count:1};
      }
    }
  };
  await Promise.all([alarms(db,now),alarms(db,now)]);
  assert.deepEqual(events,[2]);
  assert.equal(+task.nextAlarm,+now+1200000);
  await alarms(db,task.nextAlarm);
  task.status='REVIEW';
  await alarms(db,task.nextAlarm);
  assert.deepEqual(events,[2,2]);
  assert.equal(payloads.length,2);
  assert.match(payloads[0].id,/^work:/);
  assert.notEqual(payloads[0].id,payloads[1].id);
  assert.equal(payloads[0].link,"/tasks?id=4");
});
