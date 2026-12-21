import {useEffect,useState} from "react";
import api from "../api/axios";
export default function CustomerRoutes({value,onChange,readOnly}){
 const [hubs,set]=useState([]),[error,err]=useState("");
 useEffect(()=>{api.get("/warehouses").then(r=>set(r.data.warehouses)).catch(()=>err("دریافت انبارها ناموفق بود."))},[]);
 let rows;
 try{rows=JSON.parse(value||"[]")}catch{return <p>خطا در خواندن مسیرها</p>}
 const patch=(i,k,v)=>onChange(JSON.stringify(rows.map((r,j)=>i===j?{...r,[k]:v}:r)));
 return <div className="space-y-2">
 {rows.map((r,i)=><div className="flex flex-wrap gap-1" key={i}>
 <input disabled={readOnly} className="input min-w-24 flex-1" placeholder="شهر گیرنده" value={r.city} onChange={e=>patch(i,"city",e.target.value)}/>
 <select disabled={readOnly} className="input !w-auto" value={r.method} onChange={e=>patch(i,"method",e.target.value)}><option value="">همه</option><option value="AT_ADDRESS">درب محل</option><option value="AT_TERMINAL">باربری</option></select>
 <select disabled={readOnly} className="input min-w-28 flex-1" value={r.id} onChange={e=>patch(i,"id",+e.target.value)}><option value="">انتخاب انبار</option>{hubs.map(h=><option key={h.id} value={h.id}>{h.province} - {h.city}</option>)}</select>
 {!readOnly&&<button type="button" className="text-danger" onClick={()=>onChange(JSON.stringify(rows.filter((_,j)=>j!==i)))}>حذف</button>}</div>)}
 {!readOnly&&<button className="btn-ghost" type="button" onClick={()=>onChange(JSON.stringify([...rows,{city:"",id:"",method:""}]))}>+ مسیر اختصاصی</button>}{error}
 </div>
}
