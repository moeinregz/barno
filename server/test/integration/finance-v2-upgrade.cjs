// Explicit disposable test; only accepts local database named barno_finance_v2_test.
// Never loads dotenv. Requires MySQL 8 or compatible local MariaDB and an empty database.
const assert=require("node:assert/strict");
const {PrismaClient}=require("@prisma/client");
const upgrade=require("../../scripts/finance-v2-upgrade");
const url=new URL(process.env.FINANCE_V2_TEST_URL||"mysql://invalid");
if(url.protocol!=="mysql:"||!["127.0.0.1","localhost"].includes(url.hostname)||url.pathname!=="/barno_finance_v2_test")throw Error("Disposable localhost test URL required");
const a=new PrismaClient({datasources:{db:{url:url.href}}}),b=new PrismaClient({datasources:{db:{url:url.href}}});
(async()=>{
 const existing=await a.$queryRawUnsafe("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");
 assert.equal(existing.length,0,"test requires empty database");
 // Existing minimal schema incl signed INT and actual code collation.
 for(const sql of [
  "CREATE TABLE Parcel (id INT PRIMARY KEY, carrierFreightCost INT, damageAmount INT) ENGINE=InnoDB",
  "CREATE TABLE BasePerson (id INT PRIMARY KEY) ENGINE=InnoDB",
  "CREATE TABLE BaseCarrier (id INT PRIMARY KEY, code VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL UNIQUE) ENGINE=InnoDB",
  "CREATE TABLE UnloadingWarehouse (id INT PRIMARY KEY, personId INT NULL, defaultCarrierCode VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL) ENGINE=InnoDB",
  "CREATE TABLE AppSettings (id INT PRIMARY KEY) ENGINE=InnoDB",
  "CREATE TABLE BaseLedgerEntry (id INT PRIMARY KEY, amount INT NOT NULL) ENGINE=InnoDB",
  "INSERT INTO Parcel VALUES (1,765432,12345)",
  "INSERT INTO BaseLedgerEntry VALUES (1,222333)",
  "INSERT INTO BasePerson VALUES (1),(2)",
  "INSERT INTO BaseCarrier VALUES (1,'010'),(2,'020')",
  "INSERT INTO UnloadingWarehouse VALUES (1,1,'010'),(2,NULL,NULL)",
  "INSERT INTO AppSettings VALUES (1)"
 ])await a.$executeRawUnsafe(sql);
 await Promise.all([upgrade(a),upgrade(b)]);
 const [parcel]=await a.$queryRawUnsafe("SELECT * FROM Parcel");
 assert.equal(parcel.carrierFreightCost,765432);
 assert.equal(parcel.damageAmount,12345);
 assert.equal(parcel.unloadingOperatorPersonId,null);
 assert.equal(parcel.assignedCarrierCode,null);
 assert.equal(parcel.assignedCarrierId,null);
 assert.equal(Number(parcel.receiverConsentedDeliveryFee),0);
 assert.equal(Number(parcel.receiverConsentedUnloadingFee),0);
 assert.equal((await a.$queryRawUnsafe("SELECT amount FROM BaseLedgerEntry"))[0].amount,222333);
 const verify=async()=>{
  const operators=await a.$queryRawUnsafe("SELECT * FROM WarehouseOperatorAssignment ORDER BY warehouseId,personId");
  const carriers=await a.$queryRawUnsafe("SELECT * FROM WarehouseCarrierAssignment ORDER BY warehouseId,carrierCode");
  assert.deepEqual(operators,[{warehouseId:1,personId:1},{warehouseId:1,personId:2}]);
  assert.deepEqual(carriers,[{warehouseId:1,carrierCode:"010"},{warehouseId:1,carrierCode:"020"}]);
 };
 await a.$executeRawUnsafe("INSERT INTO WarehouseOperatorAssignment VALUES(1,2)");
 await a.$executeRawUnsafe("INSERT INTO WarehouseCarrierAssignment VALUES(1,'020')");
 await a.$executeRawUnsafe("UPDATE Parcel SET receiverConsentedDeliveryFee=1 WHERE id=1");
 await Promise.all([upgrade(a),upgrade(b)]);
 await verify();
 assert.equal(Number((await a.$queryRawUnsafe("SELECT receiverConsentedDeliveryFee FROM Parcel"))[0].receiverConsentedDeliveryFee),1);
 // Existing incompatible column must fail preflight, not be changed automatically.
 await a.$executeRawUnsafe("ALTER TABLE Parcel MODIFY assignedCarrierId VARCHAR(12) NULL");
 await assert.rejects(upgrade(a),/Parcel.assignedCarrierId/);
 console.log("Disposable MySQL finance-v2 migration PASS");
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>Promise.all([a.$disconnect(),b.$disconnect()]));
