// Generate a script for a disposable database. Never connects to a database.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
require("./schema.cjs");
const cli = require.resolve("prisma/build/index.js", {paths:[path.join(__dirname,"../server")]});
const schema = path.resolve(__dirname, "../server/prisma/windows.prisma");
const run = args => execFileSync(process.execPath,[cli,...args],{
  env:{...process.env,DATABASE_URL:"sqlserver://localhost:1433;database=BarnoTest;schema=barno;encrypt=true"},
  encoding:"utf8"
});
run(["validate","--schema",schema]);
let sql = run(["migrate","diff","--from-empty","--to-schema-datamodel",schema,"--script"]);
if (!sql.includes("BEGIN TRAN;") || !sql.includes("COMMIT TRAN;") ||
    !sql.includes("CREATE TABLE [barno].[Parcel]") || /\b(dbo|DROP|TRUNCATE)\b/i.test(sql))
  throw Error("Unexpected database script");
sql=sql.replace("BEGIN TRAN;",`IF DB_NAME() <> N'BarnoTest' OR SCHEMA_ID(N'barno') IS NOT NULL OR EXISTS (SELECT 1 FROM sys.tables WHERE is_ms_shipped=0)
  THROW 51000, 'Use an empty BarnoTest database only.', 1;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
BEGIN TRAN;
EXEC(N'CREATE SCHEMA [barno]');`);
// NULLs in unique indexes must allow multiple unlinked records.
const indexes=[];
for(const [table,column] of [["PartnerCompany","externalCode"],["ReceiverProfile","phone"],["Parcel","foxproRowId"],["PettyCashEntry","requestKey"]]){
 const name=`[${table}_${column}_key]`;
 const clause=`,\n    CONSTRAINT ${name} UNIQUE NONCLUSTERED ([${column}])\n)`;
 if(!sql.includes(clause))throw Error("Check unique index "+name);
 sql=sql.replace(clause,"\n)");
 indexes.push(`CREATE UNIQUE INDEX ${name} ON [barno].[${table}] ([${column}]) WHERE [${column}] IS NOT NULL;`);
}
sql=sql.replace("COMMIT TRAN;",indexes.join("\n")+"\nCOMMIT TRAN;");
fs.writeFileSync(path.join(__dirname,"BarnoTest.generated.sql"),sql);
console.log("Test DDL generated. No connection or database changes.");
