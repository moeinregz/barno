'use strict';
// Local CLI. Run while application, scheduled writes and sync agents are stopped.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash,randomBytes}=require('node:crypto');
const {createRequire}=require('node:module');
const prompt=require('node:readline/promises');
process.umask(0o077);
const remove=('DeliveryOtp PasswordResetOtp ParcelReminder TicketReminder Notification TicketMessage Ticket ParcelCall ParcelIssue ParcelStatusHistory FundTransaction PettyCashEntry PettyCashAccount BaseLedgerEntry BaseCallReport TaskEvent TeamTask FundSettlement PartnershipLead PakshomaLoadSchedule Parcel Invoice ReceiverProfile FreightIncrease BaseFreightRate BaseCityContract BaseProvinceContract BaseCustomer BaseGoods BaseCarrier BasePerson ProviderReading').split(' ');
const retained='UnloadingWarehouse BaseUnloading DestinationHub BaseCity BaseCarrierContract PickupContract PakshomaProduct DeadlineRule SmsSettings AppSettings'.split(' ');
const all=[...remove,...retained,...'User PartnerCompany SmsTemplate TaskMember StaffReward PakshomaDeliverySettings'.split(' ')];
const check=(ok,message)=>{if(!ok)throw Error(message)};
const quote=v=>String.fromCharCode(96)+v+String.fromCharCode(96);
const hash=v=>createHash('sha256').update(v).digest('hex');
const serialize=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x);
function run(cmd,args,opts={}){
 const r=spawnSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],...opts});
 check(r.status===0,cmd+' failed. '+(r.error?.code||'Check local permissions, space and database tools.'));
 return r.stdout?.trim();
}
function tool(names){
 const name=names.find(n=>spawnSync(n,['--version'],{stdio:'ignore'}).status===0);
 check(name,'Missing '+names.join(' / '));return name;
}
async function counts(db){
 const rows=await db.$queryRawUnsafe(all.map(t=>"SELECT '"+t+"' AS tbl, COUNT(*) AS n FROM "+quote(t)).join(' UNION ALL '));
 const data=Object.fromEntries(rows.map(r=>[r.tbl,Number(r.n)]));
 return Object.fromEntries(all.map(t=>[t,data[t]]));
}
async function keepDigest(db){
 const result={};
 for(const t of retained){
  const rows=await db.$queryRawUnsafe('SELECT * FROM '+quote(t));
  const values=rows.map(r=>{
   if(['UnloadingWarehouse','BaseUnloading','BaseCarrierContract'].includes(t))delete r.personId;
   if(['UnloadingWarehouse','BaseUnloading'].includes(t))delete r.defaultCarrierCode;
   return serialize(r);
  });
  result[t]=hash(JSON.stringify(values.sort()));
 }
 return result;
}
async function clear(tx,id,before,digest,box,oldSecret,newSecret){
 check(serialize(await counts(tx))===serialize(before),'Row counts changed. Stop writers and back up again.');
 const admins=await tx.$queryRawUnsafe("SELECT id FROM User WHERE id=? AND isActive=1 AND role='ADMIN' AND partnerCompanyId IS NULL FOR UPDATE",id);
 check(admins.length===1,'Selected admin not found.');
 for(const t of ['UnloadingWarehouse','BaseUnloading'])
  await tx.$executeRawUnsafe('UPDATE '+quote(t)+' SET personId=NULL,defaultCarrierCode=NULL WHERE personId IS NOT NULL OR defaultCarrierCode IS NOT NULL');
 await tx.$executeRawUnsafe('UPDATE BaseCarrierContract SET personId=NULL WHERE personId IS NOT NULL');
 for(const t of remove)await tx.$executeRawUnsafe('DELETE FROM '+quote(t));
 for(const t of ['StaffReward','TaskMember'])await tx.$executeRawUnsafe('DELETE FROM '+quote(t)+' WHERE userId<>?',id);
 await tx.$executeRawUnsafe('DELETE FROM SmsTemplate WHERE partnerCompanyId IS NOT NULL');
 await tx.$executeRawUnsafe('DELETE FROM User WHERE id<>?',id);
 await tx.$executeRawUnsafe('DELETE FROM PartnerCompany');
 // Revoke previous JWT sessions without losing the saved provider password.
 for(const row of await tx.$queryRawUnsafe("SELECT id,passwordEnc FROM PakshomaDeliverySettings WHERE passwordEnc IS NOT NULL AND passwordEnc<>''")){
  try {
   process.env.JWT_SECRET=oldSecret;
   const value=box.decryptSecret(row.passwordEnc);
   process.env.JWT_SECRET=newSecret;
   const enc=box.encryptSecret(value);
   check(box.decryptSecret(enc)===value,'Could not verify encrypted settings');
   await tx.$executeRawUnsafe('UPDATE PakshomaDeliverySettings SET passwordEnc=? WHERE id=?',enc,row.id);
  } finally {process.env.JWT_SECRET=oldSecret}
 }
 const after=await counts(tx);
 check(after.User===1 && after.PartnerCompany===0 && remove.every(t=>after[t]===0),'Reset verification failed');
 check(serialize(await keepDigest(tx))===serialize(digest),'Protected data changed. Rolling back.');
}
async function main(){
 const app=process.cwd(),local=createRequire(path.join(app,'package.json'));
 const user=os.userInfo();
 check(user.username==='barnoexpress' && app==='/home/barnoexpress/cargo-server','Use barnoexpress in /home/barnoexpress/cargo-server');
 const action=process.argv[2]||'backup';
 check(['backup','reset'].includes(action),'Use backup or reset');
 const envFile=path.join(app,'.env');
 check(fs.lstatSync(envFile).isFile(),'.env must be a regular file');
 const original=fs.readFileSync(envFile,'utf8'), env=local('dotenv').parse(original);
 check(env.DATABASE_URL && (!process.env.DATABASE_URL||process.env.DATABASE_URL===env.DATABASE_URL),'Database config mismatch');
 const url=new URL(env.DATABASE_URL), name=decodeURIComponent(url.pathname.slice(1));
 check(url.protocol==='mysql:'&&/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(name)&&['localhost','127.0.0.1'].includes(url.hostname),'Expected local MySQL database');
 check(!process.env.UPLOADS_DIR || process.env.UPLOADS_DIR===env.UPLOADS_DIR,'Check external UPLOADS_DIR');
 const upload=path.resolve(env.UPLOADS_DIR||'uploads');
 check(upload===path.join(app,'uploads')&&fs.realpathSync(upload)===upload,'Review custom or missing UPLOADS_DIR first');
 const root=path.join(user.homedir,'.barno-backups');
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 check(fs.realpathSync(root)===root && fs.statSync(root).uid===user.uid,'Unsafe backup directory');
 fs.chmodSync(root,0o700);
 const db=new (local('@prisma/client').PrismaClient)({datasources:{db:{url:env.DATABASE_URL}}});
 const dump=tool(['mariadb-dump','mysqldump']);
 const cred=fs.mkdtempSync(path.join(root,'.tmp-')),cnf=path.join(cred,'client.cnf');
 const fmt=x=>JSON.stringify(x);
 const socket=url.searchParams.get('socket');
 try{
  fs.writeFileSync(cnf,'[client]\nuser='+fmt(decodeURIComponent(url.username))+'\npassword='+fmt(decodeURIComponent(url.password))+'\n'+(socket?'socket='+fmt(socket)+'\nprotocol=socket':'host=127.0.0.1\nprotocol=tcp\nport='+(url.port||3306))+'\n');
  const tables=await db.$queryRawUnsafe('SELECT TABLE_NAME AS tbl, ENGINE AS eng FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  const names=tables.map(t=>t.tbl);
  check(all.every(t=>names.includes(t)),'Missing table(s): '+all.filter(t=>!names.includes(t)).join(', '));
  const before=await counts(db);
  const digest=await keepDigest(db);
  const admins=await db.$queryRawUnsafe("SELECT id,username FROM User WHERE role='ADMIN' AND isActive=1 AND partnerCompanyId IS NULL");
  const opts=['--defaults-file='+cnf,'--single-transaction','--quick','--no-tablespaces','--hex-blob','--skip-comments','--skip-dump-date','--order-by-primary','--default-character-set=utf8mb4'];
  if(!/mariadb/i.test(run(dump,['--version'])))opts.push('--set-gtid-purged=OFF');
  function dumpTo(f){
   const fd=fs.openSync(f,'wx',0o600);
   try{run(dump,[...opts,name],{stdio:['ignore',fd,'pipe']});fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   check(fs.statSync(f).size>0,'Empty backup');
   return run('sha256sum',[f]).split(' ')[0];
  }
  console.log('Database:',name,'Warehouses:',before.UnloadingWarehouse,'Routes:',before.BaseUnloading,'Admins:',admins.length);
  if(action==='backup'){
   const dir=fs.mkdtempSync(path.join(root,'snapshot-'));
   console.log('Private folder:',dir);
   const sql=path.join(dir,'site.sql'),tar=path.join(dir,'uploads.tar.gz');
   const sqlHash=dumpTo(sql);
   const creates=run('grep',['-a','^CREATE TABLE ',sql]).split('\n');
   check(all.every(t=>creates.some(line=>line.startsWith('CREATE TABLE '+quote(t)+' '))),'Incomplete SQL schema');
   check(serialize(before)===serialize(await counts(db)),'Row counts changed during export');
   run('tar',['-czf',tar,'-C',app,'uploads']);
   run('tar',['-dzf',tar,'-C',app]);
   fs.writeFileSync(path.join(dir,'server.env'),original);
   const manifest={name,sqlHash,counts:before,digest,created:new Date().toISOString()};
   fs.writeFileSync(path.join(dir,'manifest.json'),serialize(manifest));
   const files=['site.sql','server.env','uploads.tar.gz','manifest.json'];
   fs.writeFileSync(path.join(dir,'SHA256SUMS'),run('sha256sum',files,{cwd:dir})+'\n');
   run('sha256sum',['--check','SHA256SUMS'],{cwd:dir});
   console.log('BACKUP OK',path.basename(dir),'SQL bytes:',fs.statSync(sql).size,'Uploads:',fs.readdirSync(upload).length);
   console.log('No rows deleted. Keep a second private copy of this folder.');
   return;
  }
  const key=process.argv[3]||'';
  check(/^snapshot-[A-Za-z0-9]{6}$/.test(key),'Provide snapshot ID');
  const dir=path.join(root,key);
  check(fs.realpathSync(dir)===dir,'Invalid snapshot');
  run('sha256sum',['--check','SHA256SUMS'],{cwd:dir});
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  check(m.name===name&&serialize(before)===serialize(m.counts)&&serialize(digest)===serialize(m.digest)&&original===fs.readFileSync(path.join(dir,'server.env'),'utf8'),'Backup mismatch');
  check(before.UnloadingWarehouse>0&&admins.length,'Expected existing warehouse and active admin');
  check(tables.every(t=>t.eng==='InnoDB'&&(all.includes(t.tbl)||t.tbl==='_prisma_migrations')),'Unexpected table or engine; inspect before reset');
  check((await db.$queryRawUnsafe('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()')).length===0,'Review DB triggers before reset');
  check(env.JWT_SECRET&&(!process.env.JWT_SECRET||process.env.JWT_SECRET===env.JWT_SECRET)&&original.match(/^[ \t]*JWT_SECRET[ \t]*=.*$/gm)?.length===1,'Review JWT_SECRET configuration');
  check(!fs.existsSync(path.join(dir,'original-uploads')),'Backup already used');
  const list=()=>fs.readdirSync(upload).sort();
  const files=list();
  check(files.every(f=>fs.lstatSync(path.join(upload,f)).isFile()&&/^[\w.-]+\.(jpg|jpeg|gif|webp|png|pdf)$/i.test(f)),'Unexpected upload files; inspect before reset');
  const rl=prompt.createInterface({input:process.stdin,output:process.stdout});
  let id;
  try{
   console.table(admins);
   id=Number(await rl.question('ID of the ONE active admin to KEEP: '));
   check(admins.some(a=>a.id===id),'Invalid admin');
   console.table([...remove,'PartnerCompany'].map(t=>({delete:t,rows:before[t]})));
   console.log('Also delete ALL other users:',before.User-1,'and their memberships/rewards, company SMS templates, and archive uploads:',files.length);
   console.log('KEEP warehouses, routes, cities, carrier/driver contracts, Pakshoma products, global settings and admin',id);
   console.log('Stop app and sync writers first. Check your independent backup and restore test.');
   check(await rl.question('Confirm your warehouse count (enter number): ')===String(before.UnloadingWarehouse),'Warehouse count mismatch');
   const token='RESET '+name+' KEEP '+id;
   check(await rl.question('To confirm type '+token+' : ')===token,'Cancelled');
  }finally{rl.close()}
  check(dumpTo(path.join(cred,'compare.sql'))===m.sqlHash,'Database changed. Take a new backup.');
  check(serialize(files)===serialize(list())&&run('tar',['-tzf',path.join(dir,'uploads.tar.gz')]).split('\n').sort().join('\n')===['uploads/',...files.map(f=>'uploads/'+f)].sort().join('\n'),'Uploads changed');
  run('tar',['-dzf',path.join(dir,'uploads.tar.gz'),'-C',app]);
  const secret=randomBytes(48).toString('hex');
  const updated=original.replace(/^[ \t]*JWT_SECRET[ \t]*=.*$/m,'JWT_SECRET='+secret);
  check(local('dotenv').parse(updated).JWT_SECRET===secret,'Invalid JWT_SECRET line');
  const archive=path.join(dir,'original-uploads'),swap=path.join(cred,'new.env');
  fs.writeFileSync(swap,updated);
  let moved=false,rotated=false;
  try{
   await db.$transaction(async tx=>{
    await clear(tx,id,before,digest,local('./src/utils/secretBox'),env.JWT_SECRET,secret);
    check(fs.readFileSync(envFile,'utf8')===original,'Config changed');
    fs.renameSync(upload,archive);moved=true;
    fs.mkdirSync(upload,{mode:0o755});
    fs.renameSync(swap,envFile);rotated=true;
   },{timeout:600000,isolationLevel:'Serializable'});
  }catch(e){
   if(moved){
    const state=await counts(db);
    if(serialize(state)===serialize(before)){
     if(rotated){fs.writeFileSync(swap,original);fs.renameSync(swap,envFile)}
     if(fs.existsSync(upload))fs.rmdirSync(upload);
     fs.renameSync(archive,upload);
    }else console.error('Uncertain commit. Keep application stopped and inspect database and files.');
   }
   throw e;
  }
  console.log('RESET OK. Admin ID:',id,'Warehouses:',before.UnloadingWarehouse,'Backup:',dir);
 }finally{
  for(const f of ['client.cnf','compare.sql','new.env'])fs.rmSync(path.join(cred,f),{force:true});
  fs.rmdirSync(cred);
  await db.$disconnect();
 }
}
main().catch(e=>{console.error('STOP:',e.code||e.errorCode||(e.name==='Error'?e.message:'Check database and file permissions'));process.exitCode=1});
