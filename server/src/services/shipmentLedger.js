// Read-only entries projected from the parcel. Edits replace the amount instead of creating a second charge.
const {carrierDirectory,carrierCityDirectory,unloadingDirectory,warehouseLabel,warehouseKey}=require('./partyDirectory.service');
const {norm,choose,fee}=require('./warehouseMatch');
const money=x=>Number(x)||0;
function carrierLine(p){
 const contract=p.carrierFreightCost,declared=p.declaredCarrierFreightCost;
 const other=money(p.declaredCarrierOtherCosts??p.carrierOtherCosts);
 const cityClaim=money(p.carrierCityCost);
 const difference=contract!=null&&declared!=null?declared-contract:null;
 const direct=p.warehouseExitMode==='DIRECT';
 return {contract,declared,difference,other,cityClaim,amount:(direct?0:money(declared??contract))+other-cityClaim};
}
function senderExtras(p){
 return money(p.outOfCityExtraFreightCost)+money(p.waitingCost)+money(p.unloadCarryToTrip);
}
function unloadingLine(p,w){
 const percent=p.unloadPercent??w.floorPercent;
 const unloading=fee({...p,unloadPercent:percent}),carry=money(p.unloadCarryToSite);
 return {percent,unloading,carry,amount:unloading+carry};
}
async function entries(db,kind,from,to,partyKey,{includeEmpty=false,parcelId}={}){
 if(!['CARRIER','UNLOADING'].includes(kind))return [];
 const isCarrier=kind==='CARRIER';
 const accounts=isCarrier?await carrierDirectory(db):await unloadingDirectory(db);
 const byId=new Map(accounts.map(w=>[w.id,w]));
 const groups=new Map();
 for(const row of accounts){
   const k=norm(isCarrier?row.name:row.city);
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(row);
 }
 const registeredAt={};
 if(from>'0000-01-01')registeredAt.gte=new Date(from+'T00:00:00+03:30');
 if(to<'9999-12-31')registeredAt.lte=new Date(to+'T23:59:59.999+03:30');
 const fields=['id','assignedCarrierId','assignedCarrierCode','unloadingOperatorPersonId','carrierName','warehouseExitMode','trackingCode','receiverName','receiverCity','destinationHub','unloadingWarehouseId','receiptNumber',
 'carrierFreightCost','carrierOtherCosts','declaredCarrierOtherCosts','declaredCarrierFreightCost','carrierCityCost','unloadPercent','unloadCarryToSite'];
 const rows=await db.parcel.findMany({where:{...(parcelId?{id:parcelId}:{}),invoice:{approvalStatus:'APPROVED',pendingFoxproEntry:false,registeredAt},
   ...(!includeEmpty?{OR:(isCarrier?['carrierFreightCost','carrierOtherCosts','declaredCarrierOtherCosts','declaredCarrierFreightCost','carrierCityCost']:['declaredCarrierFreightCost','unloadCarryToSite']).map(k=>({[k]:{not:null}}))}:{})},
   select:{...Object.fromEntries(fields.map(k=>[k,true])),invoice:{select:{registeredAt:true}}}});
 const explicitAccounts=isCarrier&&rows.some(p=>p.assignedCarrierId!=null||p.assignedCarrierCode)?[...accounts,...await carrierCityDirectory(db)]:accounts;
 const result=[];
 for(const p of rows){
   let key,label,line;
   if(isCarrier){
     if(!p.carrierName)continue;
     const matches=groups.get(norm(p.carrierName))||[];
     const account=p.assignedCarrierId!=null ? explicitAccounts.find(a=>a.id===p.assignedCarrierId) : p.assignedCarrierCode ? explicitAccounts.find(a=>a.code===p.assignedCarrierCode) : matches.length===1?matches[0]:matches.find(a=>norm(a.cityName)===norm(p.receiverCity));
     key=account?'k:'+account.id:'n:'+p.carrierName.trim().slice(0,118);
     label=p.carrierName;line=carrierLine(p);
     if(p.warehouseExitMode==='DIRECT'&&!line.amount&&!includeEmpty)continue;
   }else{
     const parts=(p.destinationHub||p.receiverCity||'').split(/\s*[-–]\s*/);
     const w=byId.get(p.unloadingWarehouseId)||choose([...new Set(parts.flatMap(c=>groups.get(norm(c))||[]))],p);
     if(!w)continue;
     key=warehouseKey(w);label=warehouseLabel(w);line=unloadingLine(p,w);
     if(!line.amount&&!includeEmpty)continue;
   }
   if(partyKey&&partyKey!==key)continue;
   result.push({id:'shipment-'+p.id,entryType:'SHIPMENT',partyKey:key,partyName:label,receiptNo:p.receiptNumber,trackingCode:p.trackingCode,
     entryDate:new Date(+p.invoice.registeredAt+12600000).toISOString().slice(0,10),note:p.receiverName+' · '+p.trackingCode,...line});
 }
 return result;
}
module.exports={entries,carrierLine,unloadingLine,senderExtras};
