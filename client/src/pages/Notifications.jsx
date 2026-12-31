import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, Ticket, Truck, Warehouse, ClipboardList, Layers, ChevronLeft, Search, Clock, RefreshCw } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDateTime } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import { groupNotifications, notificationCategories } from "../utils/notificationCategories";

const styles={
  tickets:{icon:Ticket,tone:"bg-teal-soft text-teal",border:"border-s-blue-500"},
  delivery:{icon:Truck,tone:"bg-success-soft text-success",border:"border-s-green-600"},
  warehouse:{icon:Warehouse,tone:"bg-gold-soft text-gold-dark",border:"border-s-gold-dark"},
  tasks:{icon:ClipboardList,tone:"bg-accent-soft text-navy",border:"border-s-navy"},
  other:{icon:Layers,tone:"bg-bg text-ink-soft",border:"border-s-line-strong"},
};
const unreadCountOf=items=>items.filter(n=>!n.isRead).length;

function Notice({note,category,onOpen}) {
  const {icon:Icon,tone,border}=styles[category];
  const canOpen=typeof note.link==="string" && /^\/(?!\/)/.test(note.link);
  return <button type="button" onClick={()=>onOpen(note)} className={`flex w-full min-w-0 items-start gap-3 rounded-xl border border-line border-s-4 p-3 text-right transition hover:border-accent-dark hover:bg-accent-soft/50 sm:p-4 ${note.isRead?"border-s-transparent bg-white":"bg-bg/80 "+border}`}>
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={18}/></span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="break-words text-sm font-extrabold leading-6 text-navy">{note.title}</h3>
        {!note.isRead && <span className="mt-0.5 rounded-full bg-navy px-2 py-0.5 text-[10px] font-bold text-white">جدید</span>}
      </div>
      {note.body && <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-ink-soft">{note.body}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-soft"><span className="flex items-center gap-1"><Clock size={12}/><bdi>{formatDateTime(note.createdAt)}</bdi></span>{canOpen && <span className="font-bold text-teal">مشاهده جزئیات</span>}{note.isRead && <span>خوانده‌شده</span>}</div>
    </div>
    {canOpen && <ChevronLeft size={18} className="mt-2 shrink-0 text-ink-soft"/>}
  </button>;
}

export default function Notifications() {
  const navigate=useNavigate();
  const [items,setItems]=useState([]);
  const [totalUnread,setTotalUnread]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [category,setCategory]=useState("all");
  const [onlyUnread,setOnlyUnread]=useState(false);
  const [search,setSearch]=useState("");
  async function load({silent}={}) {
    if(!silent)setLoading(true);
    try {
      const {data}=await api.get("/notifications");
      const list=data.items || [];
      setItems(list);
      setTotalUnread(data.unreadCount ?? unreadCountOf(list));
      setError("");
    } catch {
      if (!silent) setError("دریافت یادآوری‌ها ناموفق بود. دوباره تلاش کنید.");
    } finally {setLoading(false);}
  }
  useEffect(()=>{load()},[]);
  useLiveRefresh(["notifications","tickets","tasks"],()=>load({silent:true}));

  async function openNotification(n) {
    if (!n.isRead) {
      try {
        await api.patch(`/notifications/${n.id}/read`);
        setItems(list=>list.map(x=>x.id===n.id?{...x,isRead:true}:x));
        setTotalUnread(count=>Math.max(0,count-1));
      } catch {setError("وضعیت خواندن ثبت نشد.");}
    }
    if (typeof n.link==="string" && /^\/(?!\/)/.test(n.link)) navigate(n.link);
  }
  async function markAllRead() {
    try {
      await api.patch("/notifications/read-all");
      setItems(list=>list.map(x=>({...x,isRead:true})));
      setTotalUnread(0);
      setError("");
    } catch {setError("ثبت وضعیت خواندن ناموفق بود.");}
  }
  const grouped=useMemo(()=>groupNotifications(items),[items]);
  const visible=useMemo(()=>groupNotifications(items.filter(note=>(!onlyUnread || !note.isRead) &&
    [note.title,note.body].some(v=>String(v||"").includes(search.trim())))),[items,onlyUnread,search]);
  const activeCategories=notificationCategories.filter(c=>category==="all" || category===c.key);
  const filteredCount=activeCategories.reduce((n,c)=>n+visible[c.key].length,0);

  return <Layout wide>
    <div dir="rtl" className="mx-auto max-w-7xl space-y-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-l from-navy to-navy-light p-5 text-white shadow-bold-sm sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 text-accent"><Bell size={25}/></span>
          <div><h1 className="text-xl font-black">مرکز یادآوری‌ها</h1><p className="mt-1 text-xs text-accent">{totalUnread} خوانده‌نشده · {items.length} یادآوری اخیر</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>load()} className="flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-xs font-bold hover:bg-white/10"><RefreshCw size={15}/>به‌روزرسانی</button>
          {totalUnread>0 && <button type="button" onClick={markAllRead} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold text-navy"><CheckCheck size={16}/>همه خوانده شد</button>}
        </div>
      </header>
      <nav aria-label="دسته‌بندی یادآوری‌ها" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {[{key:"all",label:"همه یادآوری‌ها"},...notificationCategories].map(c=>{
          const {icon:Icon,tone}=styles[c.key]||{icon:Bell,tone:"bg-accent-soft text-navy"};
          const list=c.key==="all"?items:grouped[c.key];
          const selected=category===c.key;
          return <button type="button" aria-pressed={selected} key={c.key} onClick={()=>setCategory(c.key)}
            className={`min-w-0 rounded-xl border p-3 text-right transition ${selected?"border-navy bg-navy text-white shadow-bold-sm":"border-line bg-white text-navy hover:border-accent-dark"}`}>
            <div className="flex items-center justify-between gap-1"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${selected?"bg-white/15 text-accent":tone}`}><Icon size={19}/></span><strong className="text-xl font-black tabular-nums">{list.length}</strong></div>
            <span className="mt-2 block text-xs font-extrabold leading-5">{c.label}</span>
            <span className={`mt-1 block text-[11px] ${selected?"text-accent":"text-ink-soft"}`}>{unreadCountOf(list)} جدید</span>
          </button>;
        })}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-3">
        <label className="relative w-full sm:max-w-sm"><Search size={17} className="pointer-events-none absolute start-3 top-3 text-ink-soft"/><input aria-label="جستجوی یادآوری‌ها" className="input w-full !ps-10" placeholder="جستجو در عنوان یا توضیحات" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <div className="flex gap-1 rounded-lg bg-bg p-1">
          {[false,true].map(unread=><button type="button" key={String(unread)} onClick={()=>setOnlyUnread(unread)} aria-pressed={onlyUnread===unread} className={`rounded-lg px-3 py-2 text-xs font-bold ${onlyUnread===unread?"bg-white text-navy shadow-card":"text-ink-soft"}`}>{unread?"فقط خوانده‌نشده":"همه"}</button>)}
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {loading ? <p role="status" className="rounded-xl bg-white p-6 text-center text-sm text-ink-soft">در حال دریافت یادآوری‌ها…</p> : <>
        {activeCategories.map(c=>{
          const {icon:Icon,tone}=styles[c.key];
          const list=visible[c.key];
          return <section key={c.key} className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5" aria-label={c.label}>
            <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3"><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={21}/></span>
                <div><h2 className="font-black text-navy">{c.label}</h2><p className="mt-1 text-xs text-ink-soft">{c.description}</p></div></div>
              <span className="rounded-full bg-bg px-3 py-1 text-xs font-bold text-ink-soft">{list.length} مورد</span>
            </header>
            {list.length ? <div className="space-y-2">{list.map(n=><Notice key={n.id} note={n} category={c.key} onOpen={openNotification}/>)}</div> :
              <p className="rounded-xl border border-dashed border-line p-3 text-center text-xs text-ink-soft">در این بخش {onlyUnread || search?"یادآوری مطابق فیلتر":"یادآوری"} وجود ندارد.</p>}
          </section>;
        })}
        {!!items.length && <p className="text-xs text-ink-soft">نمایش {filteredCount} مورد از {items.length} یادآوری اخیر.</p>}
      </>}
    </div>
  </Layout>;
}
