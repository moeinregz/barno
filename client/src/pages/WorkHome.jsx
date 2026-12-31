import "../styles/work-home.css";
import {useCallback,useEffect,useState} from "react";
import {Link,useSearchParams} from "react-router-dom";
import {Ticket,Warehouse,Truck,TriangleAlert,CalendarClock,ListChecks,Bell,ArrowUpLeft,Settings2,PackageOpen} from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import {useAuth} from "../context/AuthContext";
import {useLiveRefresh} from "../hooks/useLiveRefresh";
const n=v=>v.toLocaleString("fa-IR");
const dt=(d,time=false)=>d?new Date(d).toLocaleString("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"short",...(time?{timeStyle:"short"}:{})}):"—";
function Rule({rule,label,reload}){
 const [r,set]=useState(rule),[msg,status]=useState("");
 const change=p=>{set({...r,...p});status("")};
 return <form className="flex flex-wrap items-end gap-3 border-t border-line py-3" onSubmit={async e=>{
 e.preventDefault();status("در حال ثبت…");try{await api.put("/work/rules",r);status("ذخیره شد");reload()}catch(e){status(e.response?.data?.error||"ثبت نشد")}}}>
 <label className="flex w-36 items-center gap-2 self-center font-bold"><input type="checkbox" checked={r.enabled} onChange={e=>change({enabled:e.target.checked})}/>{label}</label>
 {["days","clock","minutes"].map((k,i)=><label className="label" key={k}>{["چند روز قبل","ساعت تهران","تکرار (دقیقه)"][i]}<input className="input !w-32" type={i===1?"time":"number"} required min={i===0?0:i===2?1:undefined} max={i===0?90:i===2?10080:undefined} value={r[k]} onChange={e=>change({[k]:i===1?e.target.value:Number(e.target.value)})}/></label>)}
 <button className="btn-primary">ذخیره</button>{msg}</form>
}
function Panel({title,icon:Icon,children,count,action}){
 return <section className="card work-home-panel min-w-0 overflow-hidden !rounded-2xl">
 <header className="work-home-panel-header flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5"><Icon size={18} className="text-teal"/><h2 className="min-w-0 text-sm font-bold">{title}</h2><span className="rounded-full bg-accent-soft px-2 text-xs">{n(count)}</span><div className="ms-auto text-xs text-teal">{action}</div></header>
 <div className="work-home-list max-h-80 overflow-y-auto divide-y divide-line" tabIndex={0} aria-label={title}>{count?children:<div className="flex items-center justify-center gap-2 py-9 text-sm text-ink-soft"><PackageOpen size={18}/>موردی برای پیگیری نیست</div>}</div>
 </section>
}
function Row({to,title,detail,tag,danger}){
 return <Link to={to} className="work-home-row flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-accent-soft">
 <div className="min-w-0 flex-1"><p className="truncate font-bold">{title}</p><p className="mt-1 truncate text-xs text-ink-soft">{detail}</p></div>
 <span className={`rounded-lg px-2 py-1 text-[11px] font-bold ${danger?"bg-danger-soft text-danger":"bg-teal-soft text-teal"}`}>{tag}</span><ArrowUpLeft size={14}/></Link>
}
function SenderTickets() {
  const [counts, setCounts] = useState(null);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/tickets", { params: { origin: "sender", summary: 1 } });
      setCounts(data);
    } catch { setCounts(null); }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);
  useLiveRefresh(["tickets"], load);
  return <>
  <Link to="/tickets?origin=sender" className="card flex items-center justify-between gap-2 !rounded-2xl p-3 hover:shadow-lg xl:col-span-1">
    <div>
      <p className="text-xs text-ink-soft">تیکت‌های فرستندگان</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <b className="text-2xl tabular-nums">{counts?.total == null ? "—" : n(counts.total)}</b>
        {counts?.open != null && <span className={`rounded-lg px-2 py-1 text-[11px] font-bold ${counts.open ? "bg-danger-soft text-danger" : "bg-teal-soft text-teal"}`}>{n(counts.open)} باز</span>}
      </div>
    </div>
    <span className="rounded-2xl bg-violet-50 p-3 text-violet-700"><Ticket size={22}/></span>
  </Link>
  <Link to="/tickets?origin=sender&followup=urgent" className="card flex items-center justify-between gap-1 !rounded-2xl border-rose-200 !bg-rose-50 p-3 hover:shadow-lg">
    <div>
      <p className="text-xs font-bold text-rose-800">پیگیری‌های بسیار مهم</p>
      <b className="mt-2 block text-2xl tabular-nums text-rose-700">{counts?.urgent == null ? "—" : n(counts.urgent)}</b>
    </div>
    <span className="hidden rounded-2xl bg-rose-100 p-3 text-rose-700 sm:block"><TriangleAlert size={22}/></span>
  </Link>
  </>;
}
export default function WorkHome(){
 const {user}=useAuth(),admin=user.role==="ADMIN",wh=user.role==="WAREHOUSE";
 const [params,setParams]=useSearchParams(),team=params.get("team")||"",page=Number(params.get("page"))||1;
 const [d,set]=useState(null),[error,err]=useState("");
 const load=useCallback(async()=>{try{const {data}=await api.get("/work",{params:{team,page}});set(data);err("")}catch{err("داشبورد به‌روز نشد. دوباره تلاش کنید.")}},[team,page]);
 useEffect(()=>{load();const t=setInterval(load,60000);return()=>clearInterval(t)},[load]);
 useLiveRefresh(["tasks","notifications","parcels","invoices"],load);
 if(!d)return <Layout wide><div className="work-home-screen flex items-center justify-center"><button className="btn-ghost" onClick={load}>{error||"در حال دریافت اطلاعات…"}</button></div></Layout>;
 const {tickets=[],teams,mine,settings,tasks,problems,dueRows,counts,reminders,trend}=d;
 const stock=wh?"/warehouse-exit":"/warehouse-stock";
 const find=p=>encodeURIComponent(p.trackingCode||p.receiverName);
 const link=p=>wh?stock+"?q="+find(p):p.warehouseIssue?"/warehouse-stock?tab=problems&q="+find(p):"/crm?recipient="+p.id;
 const peak=Math.max(1,...trend.map(t=>t.parcels));
 return <Layout wide><div dir="rtl" className="work-home-screen mx-auto max-w-[1500px] text-navy">
 <header className="work-home-hero relative isolate overflow-hidden rounded-2xl bg-gradient-to-l from-[#091e39] via-[#103758] to-[#08645e] p-4 text-white shadow-lg md:px-5 md:py-3">
 <div className="pointer-events-none absolute -left-20 -top-56 -z-10 h-[520px] w-[520px] rounded-full border-[60px] border-white/5 ring-[44px] ring-white/5"/>
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div><p className="text-xs text-teal-100">{new Date().toLocaleDateString("fa-IR",{dateStyle:"full",timeZone:"Asia/Tehran"})} · بارنو</p>
 <h1 className="my-1 text-xl font-black md:text-2xl">{admin?"داشبورد مدیریت": "داشبورد تیم "+(mine.map(t=>teams[t]).join(" و ")||"عملیات")}</h1>
 <p className="text-sm text-white/80">{user.name}، {tasks.filter(t=>t.status==="REVIEW"&&t.senderId===user.id).length? n(tasks.filter(t=>t.status==="REVIEW"&&t.senderId===user.id).length)+" تسک منتظر تأیید شماست.":"خوش آمدید"}</p></div>
 <div className="flex flex-wrap gap-2 text-sm font-bold"><Link to="/tasks" className="rounded-xl border border-white/30 bg-white/10 px-3 py-2">کارتابل تسک‌ها</Link><Link to={wh?stock:"/shipments"} className="rounded-xl bg-white px-4 py-2 text-navy">{wh?"ثبت خروج":"محموله‌ها"} ↖</Link></div></div></header>
 {admin&&d.postPending>0&&<Link to="/postpaid?pending=1" className="work-home-postpaid block rounded-xl bg-orange-100 px-3 py-2 text-xs font-bold text-orange-950">نیاز به پیگیری · {n(d.postPending)} پس‌کرایه وصول‌نشده در همهٔ دوره‌ها ↖</Link>}
 {error&&<p role="alert">{error}</p>}
 <div className={`work-home-metrics grid grid-cols-2 gap-2 ${wh ? "work-home-metrics-warehouse md:grid-cols-4" : "md:grid-cols-3 xl:grid-cols-6"}`}>
 {[["در انتظار ارسال",Warehouse,stock,"#235186"],["در مسیر",Truck,wh?stock+"?tab=report":"/arrival-status","#007d78"],["مشکل‌دار",TriangleAlert,"#issues","#b64152"],["موعد پیگیری",CalendarClock,"#due","#a56614"]].map(([label,Icon,to,color],i)=><Link key={label} to={to} className="card flex items-center justify-between gap-2 !rounded-2xl p-3 hover:shadow-lg"><div><p className="text-xs text-ink-soft">{label}</p><b className="mt-2 block text-2xl tabular-nums">{n(counts[i])}</b></div><span className="rounded-2xl p-3" style={{color,background:color+"10"}}><Icon size={22}/></span></Link>)}
 {!wh && <SenderTickets/>}
 </div>
 <div className={`work-home-grid grid gap-3 lg:grid-cols-2 ${admin ? "work-home-grid-admin" : ""}`}>
 {admin&&<section className="card work-home-trend rounded-2xl p-3"><h2 className="mb-1 font-bold">ورودی هفت روز اخیر</h2><p className="text-xs text-ink-soft">{n(trend.reduce((s,t)=>s+t.count,0))} فاکتور تأییدشده · {n(trend.reduce((s,t)=>s+t.parcels,0))} مرسوله</p>
 <div className="work-home-chart mt-2 flex h-48 items-end gap-2">{trend.map((t,i)=><div key={t.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2 text-xs"><b>{n(t.parcels)}</b><div style={{height:(t.parcels/peak*68)+"%",minHeight:3}} className={`w-2/3 rounded-t-lg ${i===6?"bg-teal":"bg-gradient-to-t from-[#19426b] to-[#578bc0]"}`}/><span>{i===6?"امروز":dt(t.date).split("/").slice(-2).join("/")}</span></div>)}</div></section>}
 <Panel title={admin?"تسک‌های باز تیم‌ها":"تسک‌های من"} icon={ListChecks} count={tasks.length} action={<Link to="/tasks">مشاهده همه</Link>}>
 {tasks.map(t=><Row key={t.id} title={t.title} detail={(teams[t.toTeam]||"شخصی")+" · "+(t.dueAt?dt(t.dueAt,true):"بدون مهلت")} tag={t.status==="REVIEW"?"منتظر تأیید":"باز"} danger={t.status==="OPEN"&&t.dueAt&&Date.parse(t.dueAt)<Date.now()} to={"/tasks?id="+t.id}/>)}</Panel>
 <div id="issues" className="work-home-panel-wrap"><Panel title="آخرین بارهای مشکل‌دار" icon={TriangleAlert} count={counts[2]} action={!wh&&<div className="flex gap-3"><Link to="/warehouse-stock?tab=problems">انبار</Link><Link to="/crm?tab=problems">تماس‌ها</Link></div>}>
 {problems.map(p=><Row key={p.id} title={p.receiverName} detail={p.receiverCity+" · "+p.trackingCode} tag={p.warehouseIssue?"انبار":"تماس"} danger to={link(p)}/>)}</Panel></div>
 <div id="due" className="work-home-panel-wrap"><Panel title="موعد پیگیری" icon={CalendarClock} count={counts[3]} action={<select aria-label="تیم پیگیری" value={team} onChange={e=>setParams({team:e.target.value})}><option value="">همه</option>{d.active.map(r=><option key={r.team} value={r.team}>{teams[r.team]}</option>)}</select>}>
 {dueRows.map(p=><Row key={p.id} title={p.receiverName} detail={p.receiverCity+" · "+p.trackingCode} tag={dt(p.promisedDeliveryDate)} to={wh?stock+"?q="+find(p):"/crm?recipient="+p.id}/>)}
 {counts[3]>40&&<div className="flex justify-center gap-3 p-3 text-sm"><button disabled={page<=1} onClick={()=>setParams({team,page:page-1})}>قبلی</button>{page}<button disabled={page*40>=counts[3]} onClick={()=>setParams({team,page:page+1})}>بعدی</button></div>}</Panel></div>
 <Panel title="یادآوری‌های بعدی" icon={Bell} count={tickets.length+reminders.length+tasks.filter(t=>t.nextAlarm).length}>
 {tickets.map(t=><Row key={"ticket"+t.id} title="یادآوری تیکت" detail="پیگیری پاسخ" tag={dt(t.remindAt,true)} to={"/tickets/"+t.ticketId}/>)}
 {reminders.map(r=><Row key={r.parcelId} title={r.parcel.receiverName} detail={r.parcel.trackingCode} tag={dt(r.nextAt,true)} to={"/crm?recipient="+r.parcelId}/>)}
 {tasks.filter(t=>t.nextAlarm).map(t=><Row key={"task"+t.id} title={t.title} detail={teams[t.toTeam]} tag={dt(t.nextAlarm,true)} to={"/tasks?id="+t.id}/>)}</Panel>
 </div>
 {admin&&<details className="card work-home-rules rounded-2xl" id="rules"><summary className="cursor-pointer px-4 py-2.5 text-sm font-bold"><Settings2 className="me-2 inline" size={18}/>تنظیم هشدارهای موعود تیم‌ها</summary>
 <div className="work-home-rules-body px-4 pb-3"><p className="my-3 text-sm">صفر یعنی روز موعود. هشدار انبار تا ارسال و هشدار ثبت و پشتیبانی تا تحویل، هر روز از ساعت انتخابی تا نیمه‌شب به‌صورت گروهی ارسال می‌شود.</p>
 {settings.map(r=><Rule key={r.team} label={teams[r.team]} rule={r} reload={load}/>)}</div></details>}
 </div></Layout>
}
