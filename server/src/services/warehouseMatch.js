const norm=v=>String(v??'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌]/g,'').toLowerCase();
const routeCarrier=w=>w.defaultCarrier?.name||w.originCarrier;
function choose(rows,p,exclude=new Set()){
 const hub=norm(p.destinationHub||p.receiverCity);
 if(!hub)return null;
 let list=rows.filter(w=>w.active!==false&&!exclude.has(w.id)&&[w.city,w.city+'-'+w.province,w.province+'-'+w.city].some(v=>norm(v)===hub));
 if(!list.length)return null;
 const carrier=norm(p.carrierName);
 const matching=carrier?list.filter(w=>norm(routeCarrier(w))===carrier):[];
 if(matching.length)list=matching;
 const concrete=list.find(w=>w.id===p.unloadingWarehouseId);
 if(concrete)return concrete;
 if(new Set(list.map(w=>norm(w.province))).size>1)return null;
 return list.find(w=>w.defaultForCity)||list.sort((a,b)=>a.id-b.id)[0];
}
const include={defaultCarrier:{select:{id:true,name:true}}};
async function resolve(db,p,company){
 const excluded=company?(await require('./tariffs').routingFor(db,company)).excluded:new Set();
 return choose(await db.unloadingWarehouse.findMany({where:{active:true},include}),p,excluded);
}
function fee(p){return Math.round((p.unloadPercent??0)*(p.declaredCarrierFreightCost??0)/100)}
module.exports={norm,choose,resolve,include,routeCarrier,fee};
