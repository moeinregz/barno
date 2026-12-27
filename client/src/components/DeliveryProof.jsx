import {useState} from "react";
import JalaliDateInput from "./JalaliDateInput";
import FileUploadField from "./FileUploadField";
import api from "../api/axios";
import {todayIso} from "../utils/jalali";
import {stepsOf} from "../utils/steps";
import {fileUrl} from "../constants";

const labels={MANUAL:"تیک کارمند",RECEIPT:"رسید تحویل",CODE:"کد گیرنده"};

export function DeliveryOptions({value,onChange}){
  const current=value?value.split(","):[];
  if(!onChange)return <span>{current.map(k=>labels[k]).join("، ")||"پیش‌فرض"}</span>;
  return <div className="flex flex-wrap gap-3 text-xs">
    {Object.entries(labels).map(([k,label])=><label key={k} className="flex items-center gap-1">
      <input type="checkbox" checked={current.includes(k)} onChange={e=>onChange((e.target.checked?[...current,k]:current.filter(v=>v!==k)).join(","))}/>{label}
    </label>)}
    <p className="w-full leading-5 text-ink-soft">یک یا چند روش انتخاب کنید. اگر هیچ روشی انتخاب نشود، پیش‌فرض پاکشوما فقط رسید و برای سایر شرکت‌ها هر سه روش است.</p>
  </div>;
}

export default function DeliveryProof(props){
  const {row}=props;
  return <div className="space-y-1">
    <StaffDelivery {...props}/>
    {row.confirmedAt?<p className="text-xs font-bold text-success">گیرنده دریافت را تأیید کرد</p>
      :row.deniedAt?<p className="text-xs font-bold text-danger">گیرنده اعلام کرده بار نرسیده</p>:null}
  </div>;
}

function StaffDelivery({row,detail,onTick}){
  const {allowed,pakshoma}=detail.deliveryPolicy||{allowed:detail.requiresDeliveryReceipt?["RECEIPT"]:["MANUAL"]};
  const [choice,choose]=useState("");
  const method=allowed.includes(choice)?choice:allowed[0];
  const [date,setDate]=useState(todayIso);
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [receipt,setReceipt]=useState("");
  const [uploading,setUploading]=useState(false);
  async function run(fn){
    setBusy(true);setError("");setNotice("");
    try{await fn()}catch(e){setError(e.response?.data?.error||e.message||"ثبت انجام نشد.")}
    finally{setBusy(false)}
  }
  function deliver(url){
    return run(async()=>{
      if(!date)throw Error("تاریخ تحویل را مشخص کنید.");
      await onTick({isTahvil:true,actualDeliveryDate:date,proofMethod:method,
        ...(method==="RECEIPT"?{deliveryProofPhotoUrl:url}:{}),
        ...(method==="CODE"?{code}:{})});
      setCode("");setReceipt("");choose("");
    });
  }
  if(stepsOf(row).delivered){
    const value=row.actualDeliveryDate?new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran"}).format(new Date(row.actualDeliveryDate)):"";
    return <div className="flex flex-wrap items-center gap-1">
      <label><input type="checkbox" checked disabled={busy} onChange={()=>{if(confirm("ثبت تحویل این گیرنده لغو شود؟"))run(()=>onTick({isTahvil:false}))}}/> تحویل شد</label>
      <JalaliDateInput value={value} disabled={busy} onChange={v=>v&&run(()=>onTick({isTahvil:true,actualDeliveryDate:v}))}/>
      {detail.deliveryProofPhotoUrl&&<a href={fileUrl(detail.deliveryProofPhotoUrl)} target="_blank" rel="noreferrer" className="text-teal underline">مشاهده رسید</a>}
      {error&&<span role="alert" className="text-danger">{error}</span>}
    </div>;
  }
  if(!method)return <span className="text-danger">روش‌های ثبت تحویل این مشتری تداخل دارند.</span>;
  return <fieldset disabled={busy||uploading} className="min-w-0 space-y-1 text-xs">
    {allowed.length>1&&<select aria-label="روش تأیید تحویل" className="input !h-8 !py-0 text-xs" value={method}
      onChange={e=>{choose(e.target.value);setNotice("");setError("");setCode("");}}>
      {allowed.map(m=><option key={m} value={m}>{labels[m]}</option>)}
    </select>}
    <JalaliDateInput value={date} onChange={setDate} />
    {method==="MANUAL"&&<label className="flex items-center gap-1 font-bold"><input type="checkbox" checked={false} disabled={!date} onChange={()=>deliver()}/>تحویل به گیرنده</label>}
    {method==="RECEIPT"&&date&&<>
      <FileUploadField compact replaceable label="بارگذاری رسید و ثبت تحویل" value={receipt} onBusyChange={setUploading}
        onChange={url=>{setReceipt(url);if(url)return deliver(url)}}/>
      {receipt&&<button type="button" className="btn-ghost" onClick={()=>deliver(receipt)}>تلاش دوباره برای ثبت</button>}
    </>}
    {method==="CODE"&&<div className="flex flex-wrap items-center gap-1">
      {!pakshoma&&<button type="button" className="btn-ghost !p-1" onClick={()=>run(async()=>{
        await api.post(`/crm/parcels/${row.id}/delivery-otp`);setNotice("کد برای گیرنده ارسال شد. اعتبار ۵ دقیقه.");
      })}>ارسال کد به گیرنده</button>}
      {pakshoma&&detail.codeConfirmed?<span>کد تأیید شده</span>:<input aria-label="کد تحویل گیرنده" dir="ltr" placeholder={pakshoma?"کد پاکشوما":"کد ۶ رقمی"} className="input !h-8 min-w-20 flex-1" value={code} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}} onChange={e=>setCode(e.target.value)}/>}
      <button type="button" className="btn-primary !p-1" disabled={!date||(!code.trim()&&!(pakshoma&&detail.codeConfirmed))} onClick={()=>deliver()}>تأیید و ثبت تحویل</button>
    </div>}
    {!date&&<p>تاریخ تحویل را انتخاب کنید.</p>}
    {notice&&<p role="status" className="text-teal">{notice}</p>}
    {error&&<p role="alert" className="text-danger">{error}</p>}
  </fieldset>;
}
