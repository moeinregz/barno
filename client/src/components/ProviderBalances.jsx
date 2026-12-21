import {useState,useEffect} from "react";
import api from "../api/axios";
const fmt=v=>v==null?"ثبت نشده":v.toLocaleString("fa-IR");
export default function ProviderBalances(){
 const [rows,set]=useState([]),[error,err]=useState("");
 const load=()=>api.get("/accounting/providers").then(r=>set(r.data)).catch(()=>err("مانده پنل‌ها در دسترس نیست."));
 useEffect(()=>{load()},[]);
 return <section className="grid gap-4 md:grid-cols-2">{error&&<p>{error}</p>}
 {rows.map(r=><details className="card p-4" key={r.provider}><summary className="cursor-pointer text-sm font-bold">{r.provider==="SMS"?"پنل پیامک":"مسیریاب"} · مانده {fmt(r.balance)} ریال</summary>
 <p className="my-3 text-sm">جمع شارژ ثبت‌شده {fmt(r.total)} · نرخ واحد {fmt(r.unit)} ریال {r.unit>0&&" · ظرفیت تقریبی "+fmt(Math.floor(r.balance/r.unit))}</p>
 <small>ثبت دستی {r.createdAt&&" · آخرین ثبت "+new Date(r.createdAt).toLocaleString("fa-IR")}</small>
 <form key={r.id} className="mt-3 grid grid-cols-2 gap-2" onSubmit={async e=>{
 e.preventDefault();const form=new FormData(e.target);
 try{await api.post("/accounting/providers",{provider:r.provider,...Object.fromEntries([...form].map(([k,v])=>[k,+v]))});err("");await load()}catch{err("ثبت اعتبار انجام نشد.")}
 }}>{Object.entries({balance:"مانده فعلی",charge:"شارژ جدید",unit:"قیمت واحد"}).map(([k,l])=><label key={k}>{l}<input className="input" required min="0" type="number" name={k} defaultValue={k==="charge"?0:r[k]}/></label>)}<button className="btn-primary self-end">ثبت</button></form></details>)}</section>
}
