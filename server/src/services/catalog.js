const {generateApiKey}=require("../utils/apiKey");
const {norm} = require("./tariffs");
const {provinces,cities} = require("../data/pakshomaGeo.json");
const regions = provinces.map(p=>({name:p.name,cities:cities.filter(c=>c.provinceId===p.id).map(c=>c.name).sort((a,b)=>a.localeCompare(b,"fa"))})).filter(p=>p.cities.length);
const models = ["baseCity","baseGoods","baseCustomer","baseCarrier"];
function next(values){
  let last=0n;
  for(const s of values) if(/^\d+$/.test(s) && BigInt(s)>last) last=BigInt(s);
  return String(last+1n);
}
async function code(db,model){
  return next((await db[model].findMany({select:{code:true}})).map(r=>r.code));
}
async function assignCategories(db){
  const goods=await db.baseGoods.findMany({orderBy:{id:"asc"}});
  const index=new Map(goods.filter(g=>g.categoryCode).map(g=>[norm(g.category),g.categoryCode]));
  let id=BigInt(next(index.values()));
  for(const g of goods){
    const key=norm(g.category);
    if(!key||g.categoryCode)continue;
    if(!index.has(key))index.set(key,String(id++));
    await db.baseGoods.update({where:{id:g.id},data:{categoryCode:index.get(key)}});
  }
}
async function syncCustomers(db,customers){
  const partners=await db.partnerCompany.findMany({select:{name:true,externalCode:true}});
  const names=new Set(partners.map(p=>norm(p.name)));

  for(const c of customers||await db.baseCustomer.findMany()){
    if(!norm(c.name)||names.has(norm(c.name)))continue;
    await db.partnerCompany.create({data:{name:c.name,
      contactPhone:c.mobile||c.phone||null,apiKey:generateApiKey()}});
    names.add(norm(c.name));
  }
}
async function save(db,model,values,id,auto){
  for(let i=0;;i++){
    try{
      return await db.$transaction(async tx=>{
        const data={...values};
        const previous=id?await tx[model].findUnique({where:{id}}):null;
        if(auto&&!id)data.code=await code(tx,model);
        if(model==="baseCity"&&data.ambassadorsJson){
          try{
            const list=JSON.parse(data.ambassadorsJson);
            if(!Array.isArray(list)||list.some(a=>!a.name?.trim()||typeof a.notes!=="string"))throw Error();
          }catch{throw Object.assign(Error("نام هر سفیر را وارد کنید."),{status:400})}
        }
        if(model==="baseGoods"&&"category" in data){
          const rows=await tx.baseGoods.findMany({select:{category:true,categoryCode:true}});
          data.categoryCode=!norm(data.category)?null:rows.find(g=>g.categoryCode&&norm(g.category)===norm(data.category))?.categoryCode||next(rows.map(g=>g.categoryCode));
        }
        const row=id?await tx[model].update({where:{id},data}):await tx[model].create({data});
        if(model==="baseCustomer"){
          if(previous&&previous.name!==row.name){
            if(await tx.partnerCompany.count({where:{name:previous.name,externalCode:null}})===1)
              await tx.partnerCompany.updateMany({where:{externalCode:null,name:previous.name},data:{name:row.name}});
          }
          await syncCustomers(tx,[row]);
        }
        return row;
      },{isolationLevel:"Serializable",timeout:20000});
    }catch(e){if(i>=4||!(e.code==="P2034"||auto&&e.code==="P2002"))throw e;}
  }
}
async function options(db){
  const codes=await Promise.all(models.map(m=>code(db,m)));
  const goods=await db.baseGoods.findMany({select:{name:true,category:true,categoryCode:true},orderBy:{name:"asc"}});
  const settings=await db.appSettings.findUnique({where:{id:1}});
  return {regions,goods,carriers:(await require("./partyDirectory.service").carrierDirectory(db)).map(c=>c.name),categoryCode:next(goods.map(g=>g.categoryCode)),routingEnabled:settings?.routingEnabled!==false,
    codes:Object.fromEntries(models.map((m,i)=>[m,codes[i]]))};
}
module.exports={models,next,save,options,assignCategories,syncCustomers};
