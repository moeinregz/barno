const test = require("node:test");
const assert = require("node:assert/strict");
const {saveJson,readJson,lockParcel}=require("../src/utils/sqlDialect");
const {receiptRangeFilter}=require("../src/utils/shipmentFilters");
test("SQL Server and MySQL use their own locks, receipt range and schedule storage",async()=>{
 const original=process.env.DATABASE_URL;
 try {
   for(const sql of [true,false]){
     process.env.DATABASE_URL=sql?"sqlserver://localhost":"mysql://localhost";
     const calls=[];
     const db={$queryRaw:(parts,...args)=>{calls.push([parts.join("?"),args]);return [{id:12}]}};
     await lockParcel(db,12);
     assert.match(calls[0][0],sql?/UPDLOCK, HOLDLOCK/:/FOR UPDATE/);
     assert.deepEqual(calls[0][1],[12]);
     const rows=await receiptRangeFilter(db,{receiptFrom:"۱۲",receiptTo:"۲۲"});
     assert.deepEqual(rows,[{OR:[{id:{in:[12]}}]}]);
     assert.match(calls[1][0],sql?/TRY_CONVERT/:/REGEXP/);
     assert.deepEqual(calls[1][1],[12,22]);
     const data=[{pelak:"تهران",dateKhoroj:"1405/01/01"}];
     assert.deepEqual(readJson(saveJson(data)),data);
     assert.equal(typeof saveJson(data),sql?"string":"object");
     assert.equal(saveJson(null),null);
   }
 } finally {
   if(original===undefined)delete process.env.DATABASE_URL;
   else process.env.DATABASE_URL=original;
 }
});
