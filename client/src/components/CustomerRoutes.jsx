import {useEffect,useState} from "react";
import api from "../api/axios";
export default function CustomerRoutes({value,onChange,readOnly}){
 const [hubs,set]=useState([]),[error,err]=useState("");
 useEffect(()=>{api.get("/warehouses").then(r=>set(r.data.warehouses)).catch(()=>err("دریافت انبارها ناموفق بود."))},[]);
 let rows;
 try{rows=JSON.parse(value||"[]")}catch{return <p>خطا در خواندن مسیرها</p>}
 const patch=(i,k,v)=>onChange(JSON.stringify(rows.map((r,j)=>i===j?{...r,[k]:v}:r)));
 return <div className="space-y-2">
 <p className="text-xs leading-6 text-ink-soft">برای هر شهر گیرنده یک تخلیه بار پیش‌فرض تعیین کنید. این انتخاب حتی در صورت وجود انبار نزدیک‌تر یا هم‌شهر، اولویت دارد.</p>
 {rows.map((r,i)=><div className="grid gap-2 rounded-xl bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_1.4fr_auto] items-end" key={i}>
 <label className="min-w-0 text-xs">شهر گیرنده<input list="base-cities" disabled={readOnly} className="input min-w-24 flex-1" placeholder="شهر گیرنده" value={r.city} onChange={e=>patch(i,"city",e.target.value)}/></label>
 <label className="min-w-0 text-xs">روش تحویل<select disabled={readOnly} className="input" value={r.method} onChange={e=>patch(i,"method",e.target.value)}><option value="">همه</option><option value="AT_ADDRESS">درب محل</option><option value="AT_TERMINAL">باربری</option></select></label>
 <label className="min-w-0 text-xs">تخلیه بار پیش‌فرض<select disabled={readOnly} className="input" value={r.id} onChange={e=>patch(i,"id",+e.target.value)}><option value="">انتخاب انبار</option>{hubs.map(h=><option key={h.id} value={h.id}>{h.city} · {h.province}{h.unloadName?" · "+h.unloadName:""}</option>)}</select></label>
 {!readOnly&&<button type="button" className="text-danger p-2" onClick={()=>onChange(JSON.stringify(rows.filter((_,j)=>j!==i)))}>حذف</button>}</div>)}
 {!readOnly&&<button className="btn-ghost" type="button" onClick={()=>onChange(JSON.stringify([...rows,{city:"",id:"",method:""}]))}>+ مسیر اختصاصی</button>}{error}
 </div>
}
