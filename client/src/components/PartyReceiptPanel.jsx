import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Link} from "react-router-dom";
import {AlertCircle,ChevronLeft,ChevronRight,HandCoins,Loader2,Save,Search,X} from "lucide-react";
import api from "../api/axios";
import MoneyInput from "./MoneyInput";
import JalaliDateInput from "./JalaliDateInput";
import {formatIsoDate} from "../stages";
import {todayIso} from "../utils/jalali";

export const accountMoney=n=>n===undefined||n===null?"—":Number(n).toLocaleString("en-US",{maximumFractionDigits:2});
export const accountCities=r=>Array.isArray(r?.cities)?r.cities:Array.isArray(r?.cityNames)?r.cityNames:[r?.cityName].filter(Boolean);
function uuid(){
 const bytes=new Uint8Array(16);
 globalThis.crypto.getRandomValues(bytes);
 bytes[6]=(bytes[6]&15)|64; bytes[8]=(bytes[8]&63)|128;
 const s=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join("-");
}
const blockText={
 "AMBIGUOUS_ACCOUNT":"حساب مربوط به این رسید نیازمند تطبیق است.",
 "LEGACY_PAYMENT":"پرداخت قبلی به‌صورت قطعی به این رسید منتسب نشده است.",
 "ALREADY_SETTLED":"رسید تسویه شده است.",
 "DIRECT_BATCH":"کرایه دربستی مربوط به کل خروج است، نه یک رسید.",
};
const Money=({value,tone=""})=><span dir="ltr" className={`tabular-nums whitespace-nowrap ${tone}`}>{accountMoney(value)}</span>;
function PaymentStatus({row}){
 const reason=row.paymentBlockReason||row.blockReason;
 return row.canPay ? <span className="rounded-lg bg-success-soft px-2 py-1 text-xs text-success">قابل ثبت</span> :
  <span className="text-[11px] text-ink-soft whitespace-normal">{blockText[reason]||reason||(row.settled?"تسویه شده":"نیازمند تطبیق")}</span>;
}
export function GroupSummary({row,kind}){
 if(!row)return null;
 const metrics=[
  [kind==="carriers"?"جمع کرایه / بدهی ثبت‌شده":"جمع هزینه تخلیه / حمل",row.accrual],
  ["پرداختی",row.payments],
  ["خسارت ثبت‌شده",row.damage],
  ["دریافت از طرف حساب",row.extraReceived??row.deposits],
  ["وصول خالص ثبت‌شده",row.receiverCollections??row.receiverCollected],
  ["مانده بدهی",row.debt,"text-danger"],["مانده طلب",row.claim,"text-success"]
 ];
 return <section aria-label="خلاصه حساب" className="space-y-3">
  <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-bold">{row.cityCount??accountCities(row).length} شهر</span>{row.carrierNames?.length>0&&<span className="text-xs text-ink-soft">{row.carrierNames.join("، ")}</span>}{accountCities(row).map(c=><span key={c} className="rounded-md border border-line bg-accent-soft px-2 py-1 text-xs">{c}</span>)}</div>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">{metrics.map(([label,value,tone])=><div key={label} className="min-w-0 rounded-xl border border-line bg-white p-3"><p className="text-[11px] font-semibold text-ink-soft">{label}</p><div className="mt-1 text-sm font-extrabold"><Money value={value} tone={tone}/></div></div>)}</div>
 </section>;
}

// Money moves here only as a record of payment already made. The server
// verifies the receipt/account, version, outstanding and idempotent request key.
export default function PartyReceiptPanel({kind,group,from,to,initialReceipt="",onChanged}){
 const [query,setQuery]=useState(initialReceipt),[applied,setApplied]=useState(initialReceipt),[rows,setRows]=useState(null),[page,setPage]=useState(1);
 const [err,setErr]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(false),[edit,setEdit]=useState(null),[busy,setBusy]=useState(false);
 const request=useRef(null),lock=useRef(false);
 const groupKey=group?.key;
 const load=useCallback(async()=>{
  if(!groupKey)return;
  request.current?.abort();const controller=new AbortController();request.current=controller;
  setLoading(true);setErr("");
  try{
   const {data}=await api.get(`/admin/finance/${kind}/receipts`,{params:{groupKey,from:from||undefined,to:to||undefined,receiptNo:applied||undefined},signal:controller.signal});
   if(!controller.signal.aborted){setRows(data.rows||[]);setPage(1);}
  }catch(e){if(!controller.signal.aborted)setErr(e.response?.data?.error||"خواندن ریز رسیدها ناموفق بود.");}
  finally{if(!controller.signal.aborted)setLoading(false);}
 },[kind,groupKey,from,to,applied]);
 useEffect(()=>{setRows(null);setEdit(null);setNotice("");load();return()=>request.current?.abort()},[load]);
 const visible=useMemo(()=>rows||[],[rows]);
 const count=visible.length,pages=Math.max(1,Math.ceil(count/30));
 function begin(row,type){
  setErr("");setNotice("");
  if(type==="payment"){
   try{setEdit({type,row,amount:String(row.remaining??row.outstanding??""),entryDate:todayIso(),note:"",requestKey:uuid()});}
   catch{setErr("ساخت شناسه امن ثبت پرداخت ناموفق بود. مرورگر را به‌روزرسانی کنید.");}
  }else setEdit({type,row,damageAmount:String(row.damageAmount??"")});
 }
 function patch(k,v){setEdit(old=>old?{...old,[k]:v}:old)}
 async function submit(e){
  e.preventDefault();
  if(!edit||lock.current)return;
  const {row,type}=edit;
  const body={partyKey:row.partyKey,version:row.version??row.revision};
  if(type==="payment"){
   const amount=Number(edit.amount),remaining=row.remaining??row.outstanding;
   if(!Number.isSafeInteger(amount)||amount<=0||remaining==null||amount>remaining||!edit.entryDate){setErr("مبلغ پرداخت باید عدد صحیح مثبت و حداکثر مانده قابل پرداخت باشد.");return;}
   Object.assign(body,{amount,entryDate:edit.entryDate,date:edit.entryDate,note:edit.note,requestKey:edit.requestKey});
  }else{
   const amount=Number(edit.damageAmount);
   if(edit.damageAmount===""||!Number.isSafeInteger(amount)||amount<0){setErr("مبلغ کل خسارت را به ریال و عدد صحیح نامنفی وارد کنید.");return;}
   body.damageAmount=amount;
  }
  lock.current=true;setBusy(true);setErr("");setNotice("");
  try{
   const endpoint=`/admin/finance/${kind}/receipts/${row.parcelId}`;
   if(type==="payment")await api.post(endpoint+"/payment",body);else await api.patch(endpoint,body);
   setEdit(null);await load();await onChanged?.();
   setNotice(type==="payment"?"ثبت پرداخت رسید انجام شد.":"مبلغ خسارت به‌روز شد.");
  }catch(e){
   setErr(e.response?.data?.error||"ثبت تأیید نشد. برای تلاش دوباره همان درخواست را استفاده کنید.");
   // The requestKey survives retry; never silently replace it after an
   // uncertain network result. Stale versions must be reviewed/reopened.
  }finally{lock.current=false;setBusy(false);}
 }
 return <section className="rounded-xl2 border border-line bg-white p-4 shadow-card space-y-3" aria-label="ریز دریافت و پرداخت رسیدها">
  <div className="flex flex-wrap items-end justify-between gap-3">
   <div><h2 className="flex items-center gap-2 text-lg font-extrabold text-navy"><HandCoins size={20}/> ریز رسیدها · {group?.name}</h2><p className="mt-1 text-xs text-ink-soft">مبالغ ریال؛ ثبت پرداخت در دفتر مالی است و انتقال بانکی انجام نمی‌دهد.</p></div>
   <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();if(query.trim()===applied)load();else setApplied(query.trim());}}>
    <label className="label">شماره رسید / رهگیری<input aria-label="جستجوی رسید" className="input" dir="ltr" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <button className="btn-ghost flex items-center gap-1" disabled={loading}><Search size={15}/> جستجو</button>
    <button type="button" className="btn-ghost" disabled={loading} onClick={()=>{setQuery("");if(applied)setApplied("");else load();}}>همه رسیدها</button>
   </form>
  </div>
  {err&&<p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{err}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
  {loading&&!rows?<p className="py-8 text-center text-ink-soft"><Loader2 className="inline animate-spin" size={18}/> در حال دریافت…</p>:<>
   <div className="overflow-x-auto"><table className="table-modern w-full whitespace-nowrap text-xs">
    <thead><tr><th>رسید / رهگیری</th><th>شهر / طرف حساب</th><th>تاریخ</th>{kind==="carriers"?<><th>قراردادی</th><th>اعلامی</th><th>اختلاف</th><th>خرج شهری</th></>:<><th>درصد تخلیه</th><th>هزینه تخلیه</th><th>حمل تا محل</th></>}<th>خسارت سهم حساب</th><th>پرداختی</th><th>دریافتی</th><th title="فقط وصول ثبت‌شده از طریق باربری، خالص طبق دفتر موجود">وصول ثبت‌شده</th><th>رضایت پرداخت</th><th>مانده قابل پرداخت</th><th>عملیات</th></tr></thead>
    <tbody>{visible.slice((page-1)*30,page*30).map(row=><tr key={row.parcelId}>
     <td><div className="font-bold" dir="ltr">{row.receiptNo||"—"}</div><div className="mt-1 text-[10px] text-ink-soft">{row.invoiceId?<Link className="text-teal" to={`/finance-invoice?id=${row.invoiceId}`}>{row.trackingCode||"فاکتور"}</Link>:row.trackingCode||"—"}</div></td>
     <td className="max-w-48 whitespace-normal"><b>{row.cityName||row.city||"نامشخص"}</b><div className="text-[10px] text-ink-soft">{row.partyName||"—"}</div>{row.receiverName&&<div>{row.receiverName}</div>}</td>
     <td>{row.entryDate?formatIsoDate(row.entryDate):"—"}</td>
     {kind==="carriers"?<><td><Money value={row.contract}/></td><td><Money value={row.declared}/></td><td><Money value={row.difference}/></td><td><Money value={row.cityClaim}/></td></>:<><td><Money value={row.unloadPercent??row.percent}/>{(row.unloadPercent??row.percent)!=null?"٪":""}</td><td><Money value={row.unloading}/></td><td><Money value={row.carry}/></td></>}
     <td><Money value={row.damage} tone="text-danger"/></td><td><Money value={row.paid}/></td><td><Money value={row.received}/></td><td><Money value={row.receiverCollections??row.receiverCollected}/></td>
     <td className="whitespace-normal text-[10px]">{row.receiverConsentedDeliveryFee&&<div className="text-success">حمل تا محل</div>}{row.receiverConsentedUnloadingFee&&<div className="text-success">تخلیه بار</div>}{!row.receiverConsentedDeliveryFee&&!row.receiverConsentedUnloadingFee&&"ثبت نشده"}</td>
     <td><Money value={row.remaining??row.outstanding} tone="font-bold"/><div className="mt-1"><PaymentStatus row={row}/></div></td>
     <td><div className="flex flex-col gap-1"><button type="button" disabled={busy||!row.canPay} className="btn-primary !h-auto !px-2 !py-1 text-xs disabled:opacity-40" onClick={()=>begin(row,"payment")}>ثبت پرداخت</button>
     <button type="button" disabled={busy||!row.canEditDamage} className="btn-ghost !h-auto !px-2 !py-1 text-xs disabled:opacity-40" title={row.damageBlockReason||"ویرایش مبلغ کل خسارت"} onClick={()=>begin(row,"damage")}>ویرایش خسارت</button></div></td>
    </tr>)}</tbody>
   </table></div>
   {rows&&!count&&<p className="py-8 text-center text-sm text-ink-soft">در این بازه رسیدی برای حساب انتخابی نیست.</p>}
   {count>0&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft"><span>{count.toLocaleString("fa-IR")} رسید · صفحه {page} از {pages}</span><div className="flex gap-2"><button className="btn-ghost" disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ChevronRight size={16}/> قبلی</button><button className="btn-ghost" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>بعدی <ChevronLeft size={16}/></button></div></div>}
  </>}
  {edit&&<div className="rounded-xl border border-accent-dark bg-accent-soft/40 p-4">
   <form onSubmit={submit} className="space-y-3" aria-label={edit.type==="payment"?"ثبت پرداخت رسید":"ویرایش خسارت رسید"}>
    <div className="flex items-center justify-between gap-3"><h3 className="font-bold text-navy">{edit.type==="payment"?"ثبت پرداخت انجام‌شده":"ویرایش مبلغ کل خسارت مرسوله"} · {edit.row.receiptNo||edit.row.trackingCode}</h3><button type="button" className="btn-ghost" disabled={busy} aria-label="بستن فرم" onClick={()=>setEdit(null)}><X size={18}/></button></div>
    {edit.type==="payment"?<><p className="text-xs text-ink-soft">حساب: {edit.row.partyName||group?.name} · مانده قابل پرداخت {accountMoney(edit.row.remaining??edit.row.outstanding)} ریال. فقط پرداخت واقعی انجام‌شده را ثبت کنید.</p><div className="grid gap-3 sm:grid-cols-3">
     <label className="label">مبلغ پرداخت (ریال)<MoneyInput aria-label="مبلغ پرداخت رسید" value={edit.amount} disabled={busy} onChange={e=>patch("amount",e.target.value)}/></label>
     <label className="label">تاریخ پرداخت<JalaliDateInput value={edit.entryDate} onChange={v=>patch("entryDate",v)} disabled={busy}/></label>
     <label className="label">توضیح<input className="input" value={edit.note} maxLength={500} disabled={busy} onChange={e=>patch("note",e.target.value)}/></label></div></>:<><label className="label max-w-xs">مبلغ کل خسارت (ریال)<MoneyInput aria-label="مبلغ کل خسارت" value={edit.damageAmount} disabled={busy} onChange={e=>patch("damageAmount",e.target.value)}/></label><p className="text-xs text-ink-soft">سهم حساب‌ها طبق مقصرهای پرونده CRM و قواعد موجود به‌روز می‌شود، نه با ثبت خسارت تکراری.</p></>}
    <button type="submit" className="btn-primary flex items-center gap-1" disabled={busy}>{busy?<Loader2 size={16} className="animate-spin"/>:<Save size={16}/>} {edit.type==="payment"?"تأیید ثبت پرداخت":"ذخیره خسارت"}</button>
   </form></div>}
 </section>;
}
