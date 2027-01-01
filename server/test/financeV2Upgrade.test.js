const test=require("node:test");
const assert=require("node:assert/strict");
const upgrade=require("../scripts/finance-v2-upgrade");
test("shape preflight rejects missing database prerequisites before writes",async()=>{
 const db={$queryRawUnsafe:async()=>[], $executeRawUnsafe:async()=>{throw Error("unexpected mutation")}};
 await assert.rejects(upgrade(db),/Parcel missing or not InnoDB/);
});
test("schema upgrade is in existing startup gate and source is additive only",()=>{
 const fs=require("node:fs"),path=require("node:path");
 const src=fs.readFileSync(path.resolve(__dirname,"../scripts/finance-v2-upgrade.js"),"utf8");
 assert.doesNotMatch(src,/DROP\s+(TABLE|COLUMN|INDEX)|TRUNCATE\s+TABLE|DELETE\s+FROM|UPDATE\s+Parcel\s+SET/i);
 const upgradeSrc=fs.readFileSync(path.resolve(__dirname,"../scripts/catalog-upgrade.js"),"utf8");
 assert.match(upgradeSrc,/await require\("\.\/finance-v2-upgrade"\)\(db\)/);
});
