const test = require('node:test');
const assert = require('node:assert/strict');
const groups = [
  ['HIGH','OPEN',2],['HIGH','IN_PROGRESS',1],['HIGH','CLOSED',5],['MEDIUM','OPEN',4],
].map(([priority,status,n])=>({priority,status,_count:{_all:n}}));
let filter;
const db = {
  $queryRaw: async () => [{ticketId:7}],
  ticket: {
    groupBy: async () => groups,
    findMany: async ({where}) => {filter = where; return [];},
    count: async () => 0
  }
};
for (const [path, exports] of [['config/prisma',db],['services/sms.service',{}],['realtime',{}]]) {
  require.cache[require.resolve('../src/'+path)] = {exports};
}
const {listTickets} = require('../src/controllers/ticket.controller');
test('sender dashboard counts open across priorities and only actionable high priority tickets',async()=>{
  const user={role:'ADMIN'};
  let result;
  const res={json:data=>{result=data;}};
  await listTickets({user,query:{origin:'sender',summary:'1'}},res);
  assert.deepEqual(result,{total:12,open:6,urgent:3});
  await listTickets({user,query:{origin:'sender',followup:'urgent'}},res);
  assert.deepEqual(filter.AND,[{priority:'HIGH',status:{in:['OPEN','IN_PROGRESS']}},{id:{in:[7]}}]);
});
