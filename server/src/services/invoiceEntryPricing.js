const {parseItems}=require("../utils/parcelItems");
const {price,goodsValueOf,invoiceDefaults}=require("./tariffs");
const AUTO_FIELDS=["freightCost","vatCost","insuranceCost","extraFreightCost"];
const has=(p,k)=>Object.prototype.hasOwnProperty.call(p,k);
const val=v=>v==null||v===""?null:Number(v);
const same=(a,b)=>val(a)===val(b);
function itemKey(p){
 const items=(parseItems(p.items)||[]).filter(x=>x&&String(x.title||"").trim());
 return JSON.stringify((items.length?items:[{title:p.content,quantity:p.goodsQuantity}]).map(x=>[String(x.title||"").trim(),Number(x.quantity)||0]));
}
function changed(existing,merged,companyChanged){
 return !!companyChanged||itemKey(existing)!==itemKey(merged)||goodsValueOf(existing)!==goodsValueOf(merged)||
 ["receiverCity","paymentMethod","insuranceType","isReturnLoad"].some(k=>String(existing[k]??"")!==String(merged[k]??""));
}
function locked(existing,invoice){
 return existing.foxproRowId!=null||invoice?.paymentStatus==="PAID"||!!existing.postReceivedAt||existing.carrierSettled===true||existing.unloadSettled===true;
}
function automatic(p,config){
 return price({...p,freightCost:null,vatCost:null,insuranceCost:null,extraFreightCost:null},config);
}
function edit(existing,input,config,{priorConfig=config,companyChanged=false,force=false,invoice}={}){
 const merged={...existing,...input};
 const dirty=force||changed(existing,merged,companyChanged);
 const current=automatic(merged,config);
 const fields={};
 const protectedRow=locked(existing,invoice);
 if(dirty&&protectedRow){
   return {...current,...Object.fromEntries(AUTO_FIELDS.map(k=>[k,existing[k]])),patch:{},locked:true,
    review:"رسید فاکس‌پرو یا تسویه‌شده است؛ مبلغ‌های قبلی خودکار تغییر نمی‌کنند."};
 }
 if(!dirty)return {...current,...Object.fromEntries(AUTO_FIELDS.map(k=>[k,has(input,k)?input[k]:existing[k]])),patch:{},locked:false};
 const prior=automatic(existing,priorConfig);
 const manual=(k)=>has(input,k)&&val(input[k])!=null&&!same(input[k],existing[k]);
 if(current.missingTariffs?.length&&!manual("freightCost")&&(itemKey(existing)!==itemKey(merged)||companyChanged||force))return {...current,patch:{},locked:false,error:"تعرفه همه اقلام کامل نیست: "+current.missingTariffs.join("، ")+". نرخ را مشخص کنید یا کرایه کل را دستی وارد کنید."};
 const cleared=k=>has(input,k)&&val(input[k])==null&&val(existing[k])!=null;
 const wasAuto=k=>val(existing[k])==null||same(existing[k],prior[k]);
 let freight=existing.freightCost,review=null;
 if(manual("freightCost")&&!force)freight=val(input.freightCost);
 else if(force||cleared("freightCost")||wasAuto("freightCost")){
   if(current.freightCost==null){
     if(current.partialTariff||force)return {...current,patch:{},locked:false,error:"تعرفه همه اقلام کامل نیست: "+current.missingTariffs.join("، ")+". کرایه کل گیرنده را دستی وارد کنید."};
     freight=existing.freightCost;
   } else freight=current.freightCost;
 }else review="کرایه قبلی با تعرفه خودکار یکسان نیست؛ مبلغ دستی حفظ شد. در صورت نیاز محاسبه مجدد را بزنید.";
 if(existing.agreedFreightCost!=null)review="کرایه توافقی قبلی در مبلغ نهایی اولویت دارد؛ برای تغییر آن از بخش مالی اقدام کنید.";
 fields.freightCost=freight??null;
 const calculated=price({...merged,freightCost:freight,vatCost:null,insuranceCost:null,extraFreightCost:null},config,{preferManualFreight:true});
 for(const k of AUTO_FIELDS.slice(1)){
   if(manual(k)&&!force)fields[k]=val(input[k]);
   else if(force||cleared(k)||wasAuto(k))fields[k]=calculated[k]??null;
   else fields[k]=existing[k]??null;
 }
 return {...current,...fields,patch:fields,locked:false,review};
}
module.exports={edit,changed,locked,itemKey,AUTO_FIELDS};
