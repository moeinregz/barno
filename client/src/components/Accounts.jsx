import CityCash from "./CityCash";
import CityReceipts from "./CityReceipts";
import {useState,useEffect} from "react";
import {Link,useLocation} from "react-router-dom";
import Layout from "./Layout";
import api from "../api/axios";
import JalaliDateInput from "./JalaliDateInput";
import {todayJalali,jalaliToIso,jalaliMonthLength} from "../utils/jalali";
import {formatIsoDate} from "../stages";
import {fileUrl} from "../constants";

import { financeSection, funds } from "../financeSections";

const fmt=v=>v==null?"—":Number(v).toLocaleString("fa-IR",{maximumFractionDigits:2});
export function AccountLayout({children,wide=true}){
 const path=useLocation().pathname.replace(/\/+$/, "");
 const tabs=financeSection(path);
 const title=tabs===funds?"صندوق مالی":"امور مالی";
 return <Layout wide={wide}><div className="finance-view space-y-4 text-navy">
  {tabs && <div className="rounded-2xl bg-navy p-3 text-white print:hidden">
   <nav aria-label={title} className="flex flex-wrap gap-1.5">
    {tabs.map(([url,label])=><Link key={url} to={url} aria-current={path===url?"page":undefined} className={`grow rounded-lg px-3 py-2 text-center text-xs font-bold transition ${path===url?"bg-white text-navy":"bg-white/10 hover:bg-white/20"}`}>{label}</Link>)}
   </nav>
  </div>}{children}
 </div></Layout>
}
const fields={fare:"کرایه",insurance:"بیمه",vat:"ارزش افزوده",carrier:"باربری",unload:"تخلیه بار",extra:"سایر مخارج",tax:"مالیات",clearance:"مفاصاحساب",revenue:"درآمد بدون ارزش افزوده",expense:"جمع هزینه",profit:"سود برآوردی"};
const roles={REGISTER:"ثبت فاکتور",RECEIPT:"ثبت رسید",SUPPORT:"پشتیبانی استان"};
const amounts={unit:"هر گیرنده",address:"اضافه تحویل در محل",terminal:"اضافه تحویل در باربری",threshold:"حد سود (%)",bonus:"پاداش عبور از حد",fixedCost:"هزینه ثابت دوره"};
function period(offset=0){
 const {jy,jm}=todayJalali(),index=jy*12+jm-1+offset,y=Math.floor(index/12),m=index%12+1;
 return {from:jalaliToIso(y,m,1),to:jalaliToIso(y,m,jalaliMonthLength(y,m))};
}
function Table({headers,children}){
 return <div className="card max-h-[60vh] overflow-auto"><table className="table-modern w-full whitespace-nowrap text-right text-sm"><thead className="sticky top-0 z-10"><tr>{headers.map(h=><th className="p-3" key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
function Plans({data,range,run}){
 const [duty,setDuty]=useState("REGISTER");
 return <>
 <details className="card p-4"><summary className="cursor-pointer font-bold">+ تعریف طرح پاداش برای بازهٔ انتخابی</summary>
 <form className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" onSubmit={e=>{
 e.preventDefault();const body=Object.fromEntries(new FormData(e.target));
 for(const k of ["userId",...Object.keys(amounts)])body[k]=Number(body[k]);
 run(()=>api.post("/accounting/plans",{...body,starts:range.from,ends:range.to}));
 }}>
 <label>کارمند<select required name="userId" className="input"><option value="">انتخاب کنید</option>{data.staff.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
 <label>مسئولیت<select value={duty} name="duty" className="input" onChange={e=>setDuty(e.target.value)}>{Object.entries(roles).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <label>استان<select className="input" name="province" required={duty==="SUPPORT"}><option value="">{duty==="SUPPORT"?"انتخاب کنید":"همه"}</option>{data.provinces.map(n=><option key={n}>{n}</option>)}</select></label>
 {Object.entries(amounts).map(([k,l])=><label key={k}>{l}<input className="input" name={k} type="number" min="0" defaultValue={k==="threshold"?50:0}/></label>)}
 <button className="btn-primary self-end">ثبت طرح</button></form></details>
 <p className="text-sm">مبنای دوره، تاریخ ثبت فاکتور است. کارکرد ثبت و رسید به نام ثبت‌کننده و کارکرد پشتیبانی به تفکیک استان است. سود منتسب به افراد ممکن است هم‌پوشانی داشته باشد. برای بازه ناقص، جمع نهایی نمایش داده نمی‌شود.</p>
 <Table headers={["نام و مسئولیت","بازه","استان","گیرنده","محل","باربری","حاشیه سود ٪","پاداش","دستمزد با پاداش","هزینه ثابت","سود منتسب خالص","عملیات"]}>
 {data.plans.map(p=>{
 const complete=range.from<=p.starts&&range.to>=p.ends;
 return <tr key={p.id}><td>{data.staff.find(u=>u.id===p.userId)?.name} · {roles[p.duty]}</td><td>{formatIsoDate(p.starts)} تا {formatIsoDate(p.ends)}</td><td>{p.province||"همه"}</td>
 {[p.count,p.addresses,p.terminals,p.margin,complete?p.award:null,complete?p.pay:null,p.fixedCost,complete&&!p.missing?p.net:null].map((n,i)=><td key={i}>{fmt(n)}</td>)}
 <td><details><summary className="cursor-pointer">نرخ‌ها</summary>{Object.keys(amounts).map(k=><div key={k}>{amounts[k]} · {fmt(p[k])}</div>)}<button className="text-danger" onClick={()=>confirm("طرح حذف شود؟")&&run(()=>api.delete("/accounting/plans/"+p.id))}>حذف طرح</button></details></td></tr>})}
 </Table></>
}
function Collection({row:r,run}){
 if(!r.post)return null;
 if(r.received)return <span className="text-teal">وصول شد · {fmt(r.receivedAmount)} · {new Date(r.received).toLocaleDateString("fa-IR")}</span>;
 return <div className="flex items-center gap-2"><select className="input !w-auto" value={r.collector||""} onChange={e=>run(()=>api.post("/accounting/collect/"+r.id,{collector:e.target.value}))}>
 <option value="" disabled>روش وصول</option><option value="OFFICE">گیرنده</option><option value="CARRIER">باربری</option></select>
 <button className="btn-ghost" disabled={r.claim==null||r.claim<0} onClick={()=>confirm("وصول "+fmt(r.claim)+" ریال برای "+r.tracking+" ثبت شود؟")&&run(()=>api.post("/accounting/collect/"+r.id,{collector:r.collector,amount:r.claim,confirm:true}))}>ثبت وصول · {fmt(r.claim)}</button></div>
}
export default function Accounts({view}){
 const [pending,onlyPending]=useState(view==="post"&&new URLSearchParams(location.search).has("pending"));
 const [range,setRange]=useState(()=>period()),[data,set]=useState(null),[error,err]=useState(""),[selected,choose]=useState(""),[q,search]=useState(""),[page,go]=useState(1),[refresh,reload]=useState(0),[busy,lock]=useState(false);
 const key=view==="company"?"company":"city",post=view==="post",city=view==="city";
 useEffect(()=>{
 const c=new AbortController();set(null);err("");if(!city){choose("");go(1);}
 if(range.from&&range.to)api.get("/accounting/report",{params:{...range,pending:pending?1:undefined},signal:c.signal}).then(r=>{if(!c.signal.aborted)set(r.data)}).catch(e=>{if(!c.signal.aborted)err(e.response?.data?.error||"بارگذاری گزارش ناموفق بود")});
 return()=>c.abort();
 },[range,refresh,pending]);
 useEffect(()=>{if(city){choose("");go(1)}},[range.from,range.to,pending,city]);
 async function run(fn){if(busy)return;lock(true);try{await fn();reload(n=>n+1)}catch(e){err(e.response?.data?.error||"ثبت انجام نشد")}finally{lock(false)}}
 const rows=(data?.rows||[]).filter(r=>(!post||r.post)&&[r.city,r.receiver,r.company,r.tracking,r.receipt,r.carrierName].some(t=>String(t||"").includes(q)));
 const groups=new Map();
 for(const r of rows){
 const group=groups.get(r[key])||{count:0,missing:0};
 group.count++;group.missing+=r.missing;
 for(const k of Object.keys(fields))group[k]=(group[k]||0)+r[k];
 groups.set(r[key],group);
 }
 const details=rows.filter(r=>!selected||r[key]===selected);
 return <AccountLayout>
 <div className="card flex flex-wrap items-end gap-3 p-4">{post&&<label><input type="checkbox" checked={pending} onChange={e=>onlyPending(e.target.checked)}/> وصول‌نشده‌های ثبت جدید · همه دوره‌ها</label>}{!pending&&<><label>از تاریخ<JalaliDateInput value={range.from} onChange={from=>setRange({...range,from})}/></label><label>تا تاریخ<JalaliDateInput value={range.to} onChange={to=>setRange({...range,to})}/></label>
 {[0,-1].map(o=><button key={o} className="btn-ghost" onClick={()=>setRange(period(o))}>{o?"ماه قبل":"این ماه"}</button>)}
 </>}
 {city&&data&&<label className="text-sm">نمای شهر<select className="input" aria-label="فیلتر شهر" value={selected} onChange={e=>{choose(e.target.value);go(1)}}><option value="">همه رسیدهای بازه</option>{[...groups.keys()].sort((a,b)=>a.localeCompare(b,"fa")).map(name=><option key={name}>{name}</option>)}</select></label>}
 {view!=="staff"&&<input className="input !w-64" placeholder="شهر، گیرنده، رسید، شرکت، رهگیری" value={q} onChange={e=>{search(e.target.value);choose("");go(1)}}/>}
 <button className="btn-ghost print:hidden" onClick={()=>window.print()}>چاپ نمای فعلی</button><small>واحد مبالغ · ریال</small></div>
 {error&&<p role="alert" className="text-danger">{error}</p>}
 {!data&&!error&&<p>{range.from&&range.to?"در حال محاسبه…":"بازه را کامل کنید"}</p>}
 {data&&<><p className="text-xs text-ink-soft">سود برآوردی = درآمد بدون ارزش افزوده − هزینه‌های ثبت‌شده و کسورات. بیمه دریافتی جزو درآمد است. هزینه‌های ثبت‌نشده در محاسبه صفرند. {fmt(rows.filter(r=>r.missing).length)} ردیف کرایه یا هزینه باربری ناقص دارد.</p>
 {view==="staff"?<Plans {...{data,range,run}}/>:<>
 <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["گیرنده",details.length],["درآمد","revenue"],["هزینه","expense"],["سود برآوردی","profit"]].map(([l,k])=><div className="card p-4" key={l}><p className="text-xs">{l}</p><b className="text-xl">{fmt(typeof k==="string"?details.reduce((s,r)=>s+r[k],0):k)}</b></div>)}</div>
 {!post&&<Table headers={[key==="city"?"شهر":"شرکت","گیرنده",...Object.values(fields),"حاشیه ٪","ناقص"]}>{[...groups].map(([name,r])=><tr key={name} className={selected===name?"bg-teal-soft":""}>
 <td><button className="btn-ghost" onClick={()=>{choose(name===selected?"":name);go(1)}}>{name} ↙</button></td><td>{fmt(r.count)}</td>{Object.keys(fields).map(k=><td key={k}>{fmt(r[k])}</td>)}<td>{fmt(r.revenue>0?100*r.profit/r.revenue:null)}</td><td>{r.missing}</td></tr>)}</Table>}
 {view==="city"&&selected&&selected!=="نامشخص"&&<CityCash key={selected} city={selected} range={range}/>}
 <h2 className="font-bold">{post?"پیگیری وصول پس‌کرایه":"ریز رسیدها"} · {selected||"همه"} {selected&&<button className="btn-ghost" onClick={()=>{choose("");go(1)}}>رفع انتخاب</button>}</h2>
 {city?<CityReceipts rows={details} page={page} setPage={go} onSaved={()=>reload(n=>n+1)}/>:<>
 <Table headers={["رهگیری","وصول پس‌کرایه","فاکتور","تاریخ","شرکت","گیرنده","شهر","کالا","تعداد","باربری","تخلیه بار","رسید","تحویل",...Object.values(fields)]}>
 {details.slice((page-1)*50,page*50).map(r=><tr key={r.id}><td><Link className="text-teal" to={"/finance-invoice?id="+r.invoiceId}>{r.tracking}</Link></td><td><Collection row={r} run={run}/></td>
 {[r.invoice,formatIsoDate(r.date),r.company,r.receiver,r.city,r.goods,r.units,r.carrierName,r.hub].map((v,i)=><td key={i}>{v||"—"}</td>)}
 <td>{r.scan?<a href={fileUrl(r.scan)} target="_blank" rel="noreferrer" className="text-teal">{r.receipt||"مشاهده رسید"}</a>:r.receipt||"—"}</td><td>{r.delivered?"تحویل شد":"در جریان"}</td>{Object.keys(fields).map(k=><td key={k}>{fmt(r[k])}</td>)}</tr>)}
 </Table><div className="flex items-center gap-3"><button className="btn-ghost" disabled={page===1} onClick={()=>go(page-1)}>قبلی</button>{page} از {Math.max(1,Math.ceil(details.length/50))}<button className="btn-ghost" disabled={page*50>=details.length} onClick={()=>go(page+1)}>بعدی</button></div></>}</>}
 </>}
 </AccountLayout>
}
