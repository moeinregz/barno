import {useState,useEffect} from "react";
import {Link} from "react-router-dom";
import {Edit3,Save,X} from "lucide-react";
import api from "../api/axios";
import MoneyInput from "./MoneyInput";
import {usePettyCashPicker} from "./PettyCashPicker";
import {formatIsoDate} from "../stages";
import {fileUrl} from "../constants";

const fmt=v=>v==null?"—":Number(v).toLocaleString("fa-IR",{maximumFractionDigits:2});
const editLabels={
  declaredCarrierFreightCost:"کرایه اعلامی باربری",carrierOtherCosts:"سایر هزینه قراردادی باربری",
  declaredCarrierOtherCosts:"سایر هزینه اعلامی باربری",carrierCityCost:"طلب خرج شهری از باربری",
  declaredCarrierCityCost:"خرج شهری اعلامی باربری",unloadPercent:"درصد تخلیه",
  unloadCarryToSite:"هزینه حمل تا محل",unloadCarryToTrip:"رفت و برگشت نیسان",
  unloadOutOfCityExtra:"اضافه خارج شهر تخلیه",waitingCost:"هزینه معطلی",
  outOfCityExtraFreightCost:"اضافه خارج از شهر",otherCosts:"سایر هزینه‌ها",ambassadorCost:"هزینه سفیر"
};
const fee=p=>Math.round((Number(p.unloadPercent)||0)*(Number(p.declaredCarrierFreightCost)||0)/100);
function Editor({row,carriers,onClose,onSaved}) {
 const previous=row.cityReceipt||{};
 const [draft,setDraft]=useState(()=>Object.fromEntries(Object.keys(editLabels).map(k=>[k,previous[k]??""])));
 const [carrier,setCarrier]=useState(previous.carrierName||"");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const {pick,picker}=usePettyCashPicker();
 const blocked=previous.invoicePaid||previous.postReceived||previous.carrierSettled||previous.unloadSettled;
 async function save(e){
   e.preventDefault();if(busy||blocked)return;
   const changes={};
   for(const [k,v] of Object.entries(draft)){
     const value=v===""?null:Number(v);
     if(value!==null&&(k==="unloadPercent"?!Number.isFinite(value)||value<0||value>100:!Number.isSafeInteger(value)||value<0)){
       setError("مبلغ را به‌صورت عدد صحیح ریال و درصد را بین صفر تا صد وارد کنید.");return;
     }
     if(value!==(previous[k]??null))changes[k]=value;
   }
   if(carrier&&carrier!==(previous.carrierName||""))changes.carrierName=carrier;
   if(!Object.keys(changes).length){onClose();return;}
   setBusy(true);setError("");
   try{
     const costs={...changes};
     if("unloadPercent" in changes||"declaredCarrierFreightCost" in changes)costs.unloadFee=fee({...previous,...changes});
     const accountId=await pick({...previous,unloadFee:fee(previous)},costs,{required:true});
     if(accountId===undefined)return;
     await api.put("/accounting/city-receipts/"+row.id,{revision:previous.revision,changes,pettyCashAccountId:accountId});
     onSaved();
   }catch(e){setError(e.response?.data?.error||"ذخیره اصلاحات انجام نشد.")}
   finally{setBusy(false);}
 }
 return <div className="fixed inset-0 z-50 grid place-items-center bg-navy/50 p-3" role="dialog" aria-modal="true" aria-label="ویرایش رسید شهر" dir="rtl">
  <form className="card max-h-[92vh] w-full max-w-3xl space-y-4 overflow-auto p-4 sm:p-6" onSubmit={save}>
   <header className="flex items-center justify-between"><div><h3 className="font-extrabold">ویرایش مالی رسید {row.receipt||row.tracking}</h3><p className="text-xs text-ink-soft">{row.city} · {row.receiver}</p></div><button type="button" onClick={onClose} disabled={busy} aria-label="بستن" className="btn-ghost"><X size={18}/></button></header>
   {blocked&&<p role="alert" className="rounded-lg bg-warning-soft p-2 text-sm">این رسید تسویه یا وصول شده است. اصلاح مبالغ فقط پس از بررسی و تطبیق حسابداری امکان‌پذیر است.</p>}
   <p className="text-xs text-ink-soft">مبلغ‌ها ریال هستند. افزایش هزینه در گردش تنخواه ثبت می‌شود؛ ویرایش، پرداخت مجدد یا ثبت خسارت جدید نیست. برای رسیدهای دارای سابقه مالی، تغییر باربری به تطبیق حسابداری نیاز دارد.</p>
   <fieldset disabled={busy||blocked} className="grid grid-cols-2 gap-3 md:grid-cols-3">
    <label className="label">باربری<select className="input w-full" value={carrier} onChange={e=>setCarrier(e.target.value)}><option value="">انتخاب باربری</option>{[...new Set([previous.carrierName,...carriers].filter(Boolean))].map(name=><option key={name}>{name}</option>)}</select></label>
    <label className="label">کرایه قراردادی <div className="input bg-bg">{fmt(previous.carrierFreightCost)} · <Link to={"/finance-invoice?id="+row.invoiceId} className="text-teal">فاکتور</Link></div></label>
    <label className="label">هزینه تخلیه محاسبه‌شده<div className="input bg-bg">{fmt(fee(draft))}</div></label>
    {Object.entries(editLabels).map(([k,label])=><label key={k} className="label">{label}<MoneyInput className="input w-full" aria-label={label} value={draft[k]} onChange={e=>setDraft(d=>({...d,[k]:e.target.value}))}/></label>)}
   </fieldset>
   {error&&<p className="text-danger" role="alert">{error}</p>}
   <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>انصراف</button><button className="btn-primary" disabled={busy||blocked}><Save size={15}/> {busy?"در حال ثبت":"ذخیره اصلاحات"}</button></div>
  </form>{picker}
 </div>;
}
export default function CityReceipts({rows,page,setPage,onSaved}){
 const [active,setActive]=useState(null),[carriers,setCarriers]=useState([]);
 useEffect(()=>{
   const c=new AbortController();
   api.get("/accounting/city-receipts/carriers",{signal:c.signal}).then(({data})=>{if(!c.signal.aborted)setCarriers(Array.isArray(data)?data:[])}).catch(()=>{});
   return()=>c.abort();
 },[]);
 const heads=["رسید / رهگیری","تاریخ فاکتور","فرستنده","گیرنده","شهر","باربری","مقصد تخلیه","کرایه قراردادی","کرایه اعلامی","اختلاف","خرج شهری باربری","خرج شهری اعلامی","درصد تخلیه","هزینه تخلیه","حمل تا محل","رفت و برگشت","اضافه خارج شهر","معطلی","سایر هزینه‌ها","خسارت CRM","رضایت پرداخت تخلیه / حمل","درآمد","کل هزینه","سود","عملیات"];
 return <>
 <p className="text-xs text-ink-soft">مبالغ ریال؛ اختلاف فقط در صورت ثبت هر دو کرایه نمایش داده می‌شود. رضایت پرداخت گیرنده اطلاع‌رسانی است و مبلغ‌ها را خودکار تغییر نمی‌دهد.</p>
 <div className="card max-h-[60vh] overflow-auto"><table className="table-modern w-full whitespace-nowrap text-right text-sm"><thead className="sticky top-0 z-10"><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{rows.slice((page-1)*50,page*50).map(r=>{
 const p=r.cityReceipt||{};const value=[r.date?formatIsoDate(r.date):"—",r.company,r.receiver,r.city,r.carrierName,r.hub,fmt(p.carrierFreightCost),fmt(p.declaredCarrierFreightCost),fmt(p.carrierFreightCost!=null&&p.declaredCarrierFreightCost!=null?p.declaredCarrierFreightCost-p.carrierFreightCost:null),fmt(p.carrierCityCost),fmt(p.declaredCarrierCityCost),fmt(p.unloadPercent),fmt(p.unloadFee),fmt(p.unloadCarryToSite),fmt(p.unloadCarryToTrip),fmt(p.unloadOutOfCityExtra),fmt(p.waitingCost),fmt(p.otherCosts),fmt(p.damageAmount),[p.receiverConsentedUnloadingFee?"تخلیه ✓":"تخلیه —",p.receiverConsentedDeliveryFee?"حمل ✓":"حمل —"].join(" · "),fmt(r.revenue),fmt(r.expense),fmt(r.profit)];
 return <tr key={r.id}><td><Link className="text-teal font-bold" to={"/finance-invoice?id="+r.invoiceId}>{r.receipt||r.tracking}</Link>{r.scan&&<a href={fileUrl(r.scan)} className="block text-xs text-teal" target="_blank" rel="noreferrer">مشاهده رسید</a>}<small>{r.tracking}</small></td>
 {value.map((v,i)=><td key={i}>{v||"—"}</td>)}<td><button type="button" className="btn-ghost" disabled={!p.revision} onClick={()=>setActive(r)} aria-label={"ویرایش رسید "+(r.receipt||r.tracking)}><Edit3 size={15}/>ویرایش</button></td></tr>;
 })}{!rows.length&&<tr><td colSpan={heads.length} className="py-8 text-center text-ink-soft">رسیدی در این بازه وجود ندارد.</td></tr>}</tbody>
 </table></div>
 <div className="flex items-center gap-3"><button className="btn-ghost" disabled={page===1} onClick={()=>setPage(page-1)}>قبلی</button>{page} از {Math.max(1,Math.ceil(rows.length/50))}<button className="btn-ghost" disabled={page*50>=rows.length} onClick={()=>setPage(page+1)}>بعدی</button></div>
 {active&&<Editor key={active.id} row={active} carriers={carriers} onClose={()=>setActive(null)} onSaved={()=>{setActive(null);onSaved();}}/>}
 </>;
}
