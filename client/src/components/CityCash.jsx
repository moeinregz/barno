import {useState,useEffect} from "react";
import {todayIso} from "../utils/jalali";
import {formatIsoDate} from "../stages";
import MoneyInput from "./MoneyInput";
import JalaliDateInput from "./JalaliDateInput";
import api from "../api/axios";

export default function CityCash({city,range}){
 const [rows,set]=useState([]),[date,setDate]=useState(()=>todayIso()>=range.from&&todayIso()<=range.to?todayIso():range.to),[amount,money]=useState(""),[busy,lock]=useState(false),[msg,status]=useState("");
 const [revision,reload]=useState(0);
 useEffect(()=>{
   const c=new AbortController();
   api.get("/accounting/city",{params:{city,...range},signal:c.signal}).then(r=>set(r.data)).catch(()=>{if(!c.signal.aborted)status("بارگذاری تراکنش‌ها انجام نشد.")});
   return()=>c.abort();
 },[city,range,revision]);
 const net=rows.reduce((s,r)=>s+(r.entryType==="RECEIPT"?1:-1)*r.amount,0);
 return <section className="card p-4">
 <h2 className="font-bold">گردش نقدی {city} · خالص دوره {net.toLocaleString("fa-IR")} ریال</h2>
 <p className="my-2 text-xs text-ink-soft">فقط دریافت و پرداخت مستقل شهر را وارد کنید. این گردش از سود فاکتور و صندوق مشتری جداست.</p>
 <form className="flex flex-wrap items-end gap-2" onSubmit={async e=>{
   e.preventDefault();if(busy||!date)return;
   const form=e.currentTarget;
   if(!confirm("ثبت "+Number(amount).toLocaleString("fa-IR")+" ریال برای "+city+"؟"))return;
   lock(true);status("");
   try{
     await api.post("/accounting/city",{...Object.fromEntries(new FormData(form)),city,entryDate:date,amount:Number(amount)});
     form.reset();money("");reload(x=>x+1);status("تراکنش ثبت شد.");
   }catch(e){status(e.response?.data?.error||"ثبت انجام نشد.")}finally{lock(false)}
 }}>
 <select name="entryType" className="input !w-auto"><option value="RECEIPT">دریافت</option><option value="PAYMENT">پرداخت</option></select>
 <label>تاریخ<JalaliDateInput value={date} onChange={setDate}/></label>
 <MoneyInput required className="input !w-36" placeholder="مبلغ ریال" value={amount} onChange={e=>money(e.target.value)}/>
 <input className="input !w-36" name="receiptNo" required placeholder="شماره رسید" maxLength={60}/>
 <input className="input min-w-32 flex-1" name="note" placeholder="شرح" required/>
 <button className="btn-primary" disabled={busy||!date||date<range.from||date>range.to||!Number(amount)}>ثبت تراکنش</button>
 </form>{msg}
 {rows.map(r=><div key={r.id} className="mt-3 flex flex-wrap gap-3 border-t pt-2 text-sm"><span>{formatIsoDate(r.entryDate)}</span><b>{r.entryType==="PAYMENT"?"پرداخت":"دریافت"} · {r.amount.toLocaleString("fa-IR")}</b><span>رسید {r.receiptNo}</span><span>{r.note}</span></div>)}
 </section>
}
