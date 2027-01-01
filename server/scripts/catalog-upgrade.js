require("dotenv").config();
const db = require("../src/config/prisma");
const additions = {
  "UnloadingWarehouse": { "unloadOperatorMobile":"VARCHAR(191) NULL","defaultForCity":"BOOLEAN NOT NULL DEFAULT FALSE","active":"BOOLEAN NOT NULL DEFAULT TRUE" },
  "BaseCity": {
    "province": "VARCHAR(191) NULL",
    "provincePhone": "VARCHAR(191) NULL",
    "ambassadorsJson": "TEXT NULL"
  },
  "BaseGoods": {
    "categoryCode": "VARCHAR(191) NULL"
  },
  "BaseCustomer": {
    "registrationNote": "TEXT NULL",
    "financeNote": "TEXT NULL",
    "supportNote": "TEXT NULL",
    "operationsNote": "TEXT NULL"
  },
  "AppSettings": {
    "catalogReady":"BOOLEAN NOT NULL DEFAULT FALSE",
    "syncRevision": "VARCHAR(191) NULL",
    "shipmentRevision": "VARCHAR(191) NULL",
    "routingEnabled": "BOOLEAN NOT NULL DEFAULT TRUE"
  },
  "Parcel": {
    "arrivalIssue":"BOOLEAN NOT NULL DEFAULT FALSE","returnSentAt":"DATETIME(3) NULL","returnSenderDriver":"VARCHAR(191) NULL","returnSenderMode":"VARCHAR(191) NULL","returnWarehouseAt":"DATETIME(3) NULL","returnDriver":"VARCHAR(191) NULL","returnMode":"VARCHAR(191) NULL","unloadingWarehouseId":"INT NULL",
    "receiverDeniedAt": "DATETIME(3) NULL",
    "manualFields": "TEXT NULL"
  }
};
async function upgrade(){
 for(const [table,fields] of Object.entries(additions)){
  const columns = await db.$queryRawUnsafe("SHOW COLUMNS FROM `"+table+"`");
  const pending=Object.entries(fields).filter(([field])=>!columns.some(c=>c.Field===field));
  if(pending.length)try{await db.$executeRawUnsafe("ALTER TABLE `"+table+"` "+pending.map(([key,type])=>"ADD COLUMN `"+key+"` "+type).join(", "));
  }catch(e){
    // Concurrent Passenger workers may be starting the same release.
    const current=await db.$queryRawUnsafe("SHOW COLUMNS FROM `"+table+"`");
    if(pending.some(([key])=>!current.some(c=>c.Field===key)))throw e;
  }
  if(pending.length)console.log(table,pending.length,"added");
 }
 const indexes=await db.$queryRawUnsafe("SHOW INDEX FROM UnloadingWarehouse");
 if(indexes.some(i=>i.Key_name==="UnloadingWarehouse_province_city_key")){
   try{await db.$executeRawUnsafe("ALTER TABLE UnloadingWarehouse DROP INDEX UnloadingWarehouse_province_city_key, ADD INDEX UnloadingWarehouse_province_city_idx(province,city)");}
   catch(e){if((await db.$queryRawUnsafe("SHOW INDEX FROM UnloadingWarehouse")).some(i=>i.Key_name==="UnloadingWarehouse_province_city_key"))throw e;}
 }
 // Compatible with the previous generated client until cPanel deploys the new schema.
 const norm=v=>String(v??"").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\s‌]/g,"");
 await db.$executeRaw`INSERT INTO AppSettings (id) VALUES (1) ON DUPLICATE KEY UPDATE id=1`;
 await db.$transaction(async tx=>{
   const [settings]=await tx.$queryRaw`SELECT catalogReady FROM AppSettings WHERE id=1 FOR UPDATE`;
   if(Number(settings.catalogReady)===1)return;
   const names=new Set((await tx.partnerCompany.findMany({select:{name:true}})).map(c=>norm(c.name)));
   for(const c of await tx.baseCustomer.findMany({select:{name:true,mobile:true,phone:true}})){
     if(!norm(c.name)||names.has(norm(c.name)))continue;
     await tx.partnerCompany.create({data:{name:c.name,contactPhone:c.mobile||c.phone||null,
       apiKey:require("../src/utils/apiKey").generateApiKey()},select:{id:true}});
     names.add(norm(c.name));
   }
   const rows=await tx.$queryRawUnsafe("SELECT id, category, categoryCode FROM BaseGoods ORDER BY id");
   const index=new Map(rows.filter(r=>r.categoryCode).map(r=>[norm(r.category),r.categoryCode]));
   let next=1n;
   for(const r of rows)if(/^\d+$/.test(r.categoryCode)&&BigInt(r.categoryCode)>=next)next=BigInt(r.categoryCode)+1n;
   for(const r of rows){
     const key=norm(r.category);
     if(!key||r.categoryCode)continue;
     if(!index.has(key))index.set(key,String(next++));
     await tx.$executeRaw`UPDATE BaseGoods SET categoryCode=${index.get(key)} WHERE id=${r.id} AND categoryCode IS NULL`;
   }
   await tx.$executeRaw`UPDATE AppSettings SET catalogReady=1 WHERE id=1`;
 },{timeout:120000,isolationLevel:"Serializable"});
 await require("./finance-v2-upgrade")(db);
 console.log("Catalog upgrade complete");
}
module.exports=upgrade;
if(require.main===module)upgrade().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
