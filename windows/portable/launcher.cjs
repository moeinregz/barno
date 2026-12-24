'use strict';
const fs = require('node:fs'), path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const readline = require('node:readline/promises');
const root = path.dirname(__dirname);
process.chdir(__dirname);
const cfg = path.join(root,'private','local.json');
const loginFile = path.join(root,'private','03-login.sql');
function privateIP(ip){
  return net.isIPv4(ip) && /^(127\.0\.0\.1$|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip);
}
async function configure(){
  if(fs.existsSync(cfg)||fs.existsSync(loginFile)) throw Error('Configuration exists. Do not overwrite credentials. See guide.');
  const rl = readline.createInterface({input:process.stdin,output:process.stdout});
  let port,host;
  try {
    port = Number((await rl.question('SQL Server TCP port on this machine [1433]: ')).trim()||1433);
    host = (await rl.question('Private IPv4 of this PC [127.0.0.1 for local only]: ')).trim()||'127.0.0.1';
  } finally {rl.close()}
  if(!Number.isInteger(port)||port<1||port>65535||port===4000||!privateIP(host)) throw Error('Invalid port or private IPv4 address');
  const password = 'Bx7!'+crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(path.dirname(cfg),{recursive:true});
  fs.writeFileSync(cfg, JSON.stringify({port,host,password,secret:crypto.randomBytes(48).toString('hex')},null,2),{flag:'wx',mode:0o600});
  fs.writeFileSync(loginFile, `USE [BarnoTest];
SET XACT_ABORT ON;
IF DB_NAME() <> N'BarnoTest' OR OBJECT_ID(N'barno.User', N'U') IS NULL OR OBJECT_ID(N'barno.DeliveryOtp', N'U') IS NULL
 THROW 51000, 'Incorrect target. Check step 2.', 1;
IF SUSER_ID(N'BarnoLabApp') IS NOT NULL OR USER_ID(N'BarnoLabApp') IS NOT NULL
 THROW 51000, 'Existing account. Stop and review.', 1;
BEGIN TRY
 BEGIN TRAN;
 CREATE LOGIN [BarnoLabApp] WITH PASSWORD=N'${password}', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF, DEFAULT_DATABASE=[BarnoTest];
 CREATE USER [BarnoLabApp] FOR LOGIN [BarnoLabApp] WITH DEFAULT_SCHEMA=[barno];
 GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::[barno] TO [BarnoLabApp];
 COMMIT TRAN;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT > 0 ROLLBACK TRAN;
 THROW;
END CATCH;
`,{flag:'wx',mode:0o600});
  console.log('Ready. Run SQL files 01, 02, then private/03-login.sql in SSMS as documented. Keep private/ confidential.');
}
async function launch(action){
  const {port,host,password,secret}=JSON.parse(fs.readFileSync(cfg,'utf8'));
  if(!privateIP(host)||!Number.isInteger(port)||port<1||port>65535||!/^Bx7![a-f0-9]{48}$/.test(password)||!/^[a-f0-9]{96}$/.test(secret)) throw Error('Invalid local.json');
  const origin='http://'+host+':4000';
  if(process.platform==='win32')process.env.PRISMA_QUERY_ENGINE_LIBRARY=path.join(__dirname,'node_modules','.prisma','client','query_engine-windows.dll.node');
  Object.assign(process.env,{
    NODE_ENV:'production', PORT:'4000', BARNO_BIND:host, CLIENT_ORIGIN:origin, PUBLIC_BASE_URL:origin,
    DATABASE_URL:`sqlserver://127.0.0.1:${port};database=BarnoTest;schema=barno;user=BarnoLabApp;password=${password};encrypt=true;trustServerCertificate=true;connection_limit=8`,
    JWT_SECRET:secret, UPLOADS_DIR:path.join(root,'uploads'), SMS_ENABLED:'false', PAKSHOMA_ENABLED:'false', SYNC_PROVISION_SECRET:''
  });
  const db=require('./src/config/prisma');
  try {
    const [meta]=await db.$queryRaw`SELECT DB_NAME() AS dbname, USER_NAME() AS loginname, COUNT(*) AS qty FROM sys.tables t WHERE t.schema_id=SCHEMA_ID('barno')`;
    if(meta.dbname!=='BarnoTest'||meta.loginname!=='BarnoLabApp'||Number(meta.qty)!==48) throw Error('Expected BarnoTest, BarnoLabApp and 48 tables.');
    const n=await db.user.count();
    await db.baseCustomer.findFirst({select:{deliveryProofMethods:true}});
    await db.deliveryOtp.count();
    await db.freightIncrease.count();
    await db.pettyCashAccount.count();
    console.log('SQL OK: BarnoTest / barno / 48 tables.');
    if(action==='check')return;
    if(action==='admin'){
      if(n)throw Error('Users exist. No password changed.');
      const pwd='Ba7!'+crypto.randomBytes(12).toString('hex');
      await db.user.create({data:{name:'مدیر آزمایشی',username:'barnoadmin',password:await require('bcryptjs').hash(pwd,12),role:'ADMIN'}});
      console.log('Save this password now. It is shown only once.\nUser: barnoadmin\nPassword: '+pwd);
      return;
    }
    if(!n)throw Error('Run 05-admin.cmd first.');
    console.log('Test server: '+origin+'/login');
    require('./src/index');
  } finally {if(action!=='start')await db.$disconnect()}
}
const action=process.argv[2];
if(!['configure','admin','check','start'].includes(action))throw Error('Use supplied CMD files');
(action==='configure'?configure():launch(action)).catch(e=>{
  const msg=e.message||'Startup failed';
  console.error(e.errorCode||e.code||'ERROR',msg.replace(/Bx7![a-f0-9]{48}/gi,'***').replace(/sqlserver:\/\/[^\s]+/gi,'[protected]'));
  process.exit(1);
});
