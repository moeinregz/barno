import {useEffect,useState} from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import MoneyInput from "../components/MoneyInput";
const money=n=>n==null?"نرخ یا تعداد ناقص":n.toLocaleString("fa-IR")+" ریال";
export default function PickupContracts(){
 const [list,setList]=useState([]),[rates,setRates]=useState([]),[driver,setDriver]=useState(""),[unit,setUnit]=useState(""),[site,setSite]=useState(""),[plate,setPlate]=useState("");
 const [report,setReport]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const load=()=>api.get("/work/contracts").then(r=>setList(r.data)).catch(()=>setError("قراردادها خوانده نشد."));
 useEffect(()=>{load()},[]);
 async function save(e){
  e.preventDefault();setBusy(true);setError("");
  try{await api.post("/work/contracts",{driver,site,plate,unit:Number(unit),rates:rates.map(r=>({...r,rate:Number(r.rate)}))});setRates([]);setDriver("");setUnit("");setSite("");setPlate("");await load()}
  catch(e){setError(e.response?.data?.error||"ثبت نشد.")}finally{setBusy(false)}
 }
 return <Layout><h1 className="page-title">قرارداد رانندگان ورودی</h1>
 <p className="my-3 text-sm">مبالغ به ریال و برای هر عدد کالا هستند. نرخ اختصاصی بر نرخ پایه اولویت دارد. برای تغییر نرخ، قرارداد تازه بسازید تا نرخ فاکتورهای قبلی حفظ شود.</p>
 {error&&<p role="alert" className="text-danger">{error}</p>}
 <form className="card mb-4 grid gap-3 p-4 md:grid-cols-4" onSubmit={save}>
 {[[driver,setDriver,"راننده"],[plate,setPlate,"پلاک"],[site,setSite,"پاساژ"]].map(([v,set,label],i)=><label className="label" key={label}>{label}<input required={!i} className="input" value={v} onChange={e=>set(e.target.value)}/></label>)}
 <label className="label">نرخ پایه · ریال<MoneyInput className="input" value={unit} onChange={e=>setUnit(e.target.value)}/></label>
 {rates.map((r,i)=><div key={i} className="col-span-full flex gap-2">
 <input required className="input" placeholder="مثلاً کیسه بزرگ" value={r.name} onChange={e=>setRates(rates.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/>
 <MoneyInput required className="input" placeholder="ریال" value={r.rate} onChange={e=>setRates(rates.map((x,j)=>j===i?{...x,rate:e.target.value}:x))}/>
 <button type="button" onClick={()=>setRates(rates.filter((_,j)=>j!==i))}>حذف</button></div>)}
 <button type="button" className="btn-ghost" onClick={()=>setRates([...rates,{name:"",rate:""}])}>+ نرخ اختصاصی کالا</button>
 <button className="btn-primary" disabled={busy}>ثبت قرارداد</button></form>
 {list.map(c=><section key={c.id} className="card mb-3 p-4 text-sm">
 <button className="flex w-full flex-wrap justify-between gap-2 text-start" disabled={busy} onClick={async()=>{
 if(report?.id===c.id)return setReport(null);
 setBusy(true);try{const {data}=await api.get("/work/contracts/"+c.id);setReport({id:c.id,data})}catch{setError("گزارش دریافت نشد.")}finally{setBusy(false)}
 }}><b>#{c.id} · {c.driver} · {c.site} · {c.plate}</b><span>{c.unit?money(c.unit):"بدون نرخ پایه"} {c.rates.map(r=>" · "+r.name+" "+money(r.rate))}</span><b className="text-teal">ریز دستمزد</b></button>
 {report?.id===c.id&&<div className="mt-4 space-y-3">
 <b>جمع فاکتورهای تأییدشده · {money(report.data.some(r=>r.total==null)?null:report.data.reduce((s,r)=>s+r.total,0))}</b>
 {report.data.map(r=><details key={r.invoiceNumber} className="rounded-lg bg-bg p-3"><summary className="cursor-pointer">فاکتور {r.invoiceNumber} · {r.pickupSite} · {r.pickupPlate} · {money(r.total)}</summary>
 {r.lines.map((l,i)=><p key={i} className="mt-2 border-t border-line pt-2">{l.sender} ← {l.receiver} · {l.title} ({l.category}) · {l.quantity} × {money(l.rate)} = {money(l.amount)}</p>)}</details>)}</div>}
 </section>)}</Layout>
}
