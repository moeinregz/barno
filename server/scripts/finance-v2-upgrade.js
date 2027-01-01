// Online MySQL/MariaDB only. The offline SQL Server package has its own migrations.
// DDL in MySQL implicitly commits. Each additive operation is resumable and a
// racing Passenger worker must verify the resulting schema before continuing.
const fields = {
  unloadingOperatorPersonId:"INT NULL",
  assignedCarrierCode:"VARCHAR(191) NULL",
  assignedCarrierId:"INT NULL",
  receiverConsentedDeliveryFee:"BOOLEAN NOT NULL DEFAULT FALSE",
  receiverConsentedUnloadingFee:"BOOLEAN NOT NULL DEFAULT FALSE"
};
const indexed = ["unloadingOperatorPersonId","assignedCarrierCode","assignedCarrierId"];
const tables = [
  {name:"WarehouseOperatorAssignment",field:"personId",parent:"BasePerson",ref:"id",type:"INT"},
  {name:"WarehouseCarrierAssignment",field:"carrierCode",parent:"BaseCarrier",ref:"code",type:"VARCHAR(191)"}
];
const ident=x=>"\x60"+x+"\x60"; // all identifiers originate in constants or validated collation metadata
const fail=x=>{throw new Error("Finance v2 schema incompatible: "+x)};
const lower=x=>String(x||"").toLowerCase();
async function columns(db,table){return db.$queryRawUnsafe("SHOW FULL COLUMNS FROM "+ident(table))}
async function indexes(db,table){return db.$queryRawUnsafe("SHOW INDEX FROM "+ident(table))}
function int(c){return /^int(?:\(\d+\))?$/.test(lower(c?.Type))}
function varchar(c){return lower(c?.Type)==="varchar(191)"}
function bool(c){return /^tinyint(?:\(1\))?$/.test(lower(c?.Type))}
function matchIndex(rows,name,fields,unique=false){
 const list=rows.filter(r=>r.Key_name===name).sort((a,b)=>Number(a.Seq_in_index)-Number(b.Seq_in_index));
 return list.length===fields.length&&list.every((r,i)=>r.Column_name===fields[i]&&r.Sub_part==null&&(!unique||Number(r.Non_unique)===0));
}
function verifyField(c,name){
 const isBool=name.startsWith("receiverConsented");
 const typeOk=name==="assignedCarrierCode"?varchar(c):isBool?bool(c):int(c);
 if(!c||!typeOk||c.Null!==(isBool?"NO":"YES")||(isBool&&String(c.Default)!=="0"))fail("Parcel."+name);
}
async function tableSet(db){
 const rows=await db.$queryRawUnsafe("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('Parcel','UnloadingWarehouse','BasePerson','BaseCarrier','AppSettings','WarehouseOperatorAssignment','WarehouseCarrierAssignment')");
 return new Map(rows.map(r=>[r.name,lower(r.engine)]));
}
async function verifyTable(db,t,collation){
 const c=await columns(db,t.name);
 const w=c.find(x=>x.Field==="warehouseId"),other=c.find(x=>x.Field===t.field);
 if(c.length!==2||!int(w)||w.Null!=="NO"||!other||other.Null!=="NO"||
   !(t.field==="personId"?int(other):varchar(other)&&other.Collation===collation))fail(t.name+" columns");
 const i=await indexes(db,t.name);
 if(!matchIndex(i,"PRIMARY",["warehouseId",t.field],true)||!matchIndex(i,t.name+"_"+t.field+"_idx",[t.field]))fail(t.name+" indexes");
 const fks=await db.$queryRawUnsafe("SELECT k.COLUMN_NAME AS col,k.REFERENCED_TABLE_NAME AS parent,k.REFERENCED_COLUMN_NAME AS ref,r.DELETE_RULE AS del,r.UPDATE_RULE AS upd FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_NAME IS NOT NULL",t.name);
 for(const [col,parent,ref] of [["warehouseId","UnloadingWarehouse","id"],[t.field,t.parent,t.ref]]){
   if(!fks.some(f=>f.col===col&&f.parent===parent&&f.ref===ref&&f.del==="CASCADE"&&f.upd==="CASCADE"))fail(t.name+" foreign key "+col);
 }
}
async function preflight(db){
 const all=await tableSet(db);
 for(const name of ["Parcel","UnloadingWarehouse","BasePerson","BaseCarrier","AppSettings"])if(all.get(name)!=="innodb")fail(name+" missing or not InnoDB");
 const [p,w,person,carrier,app]=await Promise.all(["Parcel","UnloadingWarehouse","BasePerson","BaseCarrier","AppSettings"].map(t=>columns(db,t)));
 for(const [cols,name] of [[p,"Parcel"],[w,"UnloadingWarehouse"],[person,"BasePerson"],[carrier,"BaseCarrier"],[app,"AppSettings"]]){
   if(!int(cols.find(c=>c.Field==="id")))fail(name+".id");
   if(!matchIndex(await indexes(db,name),"PRIMARY",["id"],true))fail(name+" primary key");
 }
 const code=carrier.find(c=>c.Field==="code"),defaultCode=w.find(c=>c.Field==="defaultCarrierCode");
 if(!int(w.find(c=>c.Field==="personId"))||!varchar(code)||!varchar(defaultCode)||code.Collation!==defaultCode.Collation||
   !/^[a-zA-Z0-9_]+$/.test(code.Collation||""))fail("warehouse defaults");
 const ci=await indexes(db,"BaseCarrier");
 if(!ci.some(row=>matchIndex(ci,row.Key_name,["code"],true)))fail("BaseCarrier.code unique");
 for(const name of Object.keys(fields)){const c=p.find(x=>x.Field===name);if(c)verifyField(c,name);}
 const pi=await indexes(db,"Parcel");
 for(const field of indexed){const name="Parcel_"+field+"_idx";if(pi.some(x=>x.Key_name===name)&&!matchIndex(pi,name,[field]))fail(name);}
 for(const t of tables)if(all.has(t.name)){
   if(all.get(t.name)!=="innodb")fail(t.name+" engine");
   await verifyTable(db,t,code.Collation);
 }
 return {all,collation:code.Collation};
}
async function ensure(db,sql,verify){
 try{await db.$executeRawUnsafe(sql)}
 catch(e){try{await verify()}catch{throw e}}
 await verify();
}
async function upgradeFinanceV2(db){
 const {all,collation}=await preflight(db);
 const charset=collation.split("_")[0]; // validated metadata, e.g. utf8mb4_unicode_ci
 for(const t of tables){
  if(!all.has(t.name))await ensure(db,
    "CREATE TABLE IF NOT EXISTS "+ident(t.name)+" (warehouseId INT NOT NULL,"+ident(t.field)+" "+t.type+
    (t.field==="carrierCode"?" CHARACTER SET "+charset+" COLLATE "+collation:"")+" NOT NULL, PRIMARY KEY (warehouseId,"+ident(t.field)+"), INDEX "+ident(t.name+"_"+t.field+"_idx")+" ("+ident(t.field)+"), CONSTRAINT "+ident(t.name+"_warehouseId_fkey")+" FOREIGN KEY (warehouseId) REFERENCES UnloadingWarehouse(id) ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "+ident(t.name+"_"+t.field+"_fkey")+" FOREIGN KEY ("+ident(t.field)+") REFERENCES "+ident(t.parent)+"("+ident(t.ref)+") ON DELETE CASCADE ON UPDATE CASCADE) ENGINE=InnoDB",
    ()=>verifyTable(db,t,collation));
 }
 for(const [field,type] of Object.entries(fields)){
  const existing=(await columns(db,"Parcel")).find(c=>c.Field===field);
  if(!existing)await ensure(db,"ALTER TABLE Parcel ADD COLUMN "+ident(field)+" "+type,async()=>verifyField((await columns(db,"Parcel")).find(c=>c.Field===field),field));
  else verifyField(existing,field);
 }
 for(const field of indexed){
  const name="Parcel_"+field+"_idx";
  const i=await indexes(db,"Parcel");
  if(!i.some(r=>r.Key_name===name))await ensure(db,"ALTER TABLE Parcel ADD INDEX "+ident(name)+" ("+ident(field)+")",async()=>{if(!matchIndex(await indexes(db,"Parcel"),name,[field]))fail(name)});
  else if(!matchIndex(i,name,[field]))fail(name);
 }
 await preflight(db);
 // Catalog upgrade already creates AppSettings id=1. Lock it on one transaction
 // connection; only missing existing defaults are inserted. No ledger or Parcel
 // rows are written or historical identities fabricated.
 await db.$transaction(async tx=>{
  const rows=await tx.$queryRawUnsafe("SELECT id FROM AppSettings WHERE id=1 FOR UPDATE");
  if(rows.length!==1)fail("AppSettings(1)");
  await tx.$executeRawUnsafe("INSERT INTO WarehouseOperatorAssignment (warehouseId,personId) SELECT w.id,p.id FROM UnloadingWarehouse w JOIN BasePerson p ON p.id=w.personId LEFT JOIN WarehouseOperatorAssignment a ON a.warehouseId=w.id AND a.personId=p.id WHERE a.warehouseId IS NULL ON DUPLICATE KEY UPDATE warehouseId=WarehouseOperatorAssignment.warehouseId");
  await tx.$executeRawUnsafe("INSERT INTO WarehouseCarrierAssignment (warehouseId,carrierCode) SELECT w.id,c.code FROM UnloadingWarehouse w JOIN BaseCarrier c ON c.code=w.defaultCarrierCode LEFT JOIN WarehouseCarrierAssignment a ON a.warehouseId=w.id AND a.carrierCode=c.code WHERE a.warehouseId IS NULL ON DUPLICATE KEY UPDATE warehouseId=WarehouseCarrierAssignment.warehouseId");
 },{timeout:120000,isolationLevel:"Serializable"});
 console.log("Finance v2 schema ready");
}
module.exports=upgradeFinanceV2;
