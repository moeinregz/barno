import { useState, useCallback, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Users, ClipboardList, Inbox, Send, ShieldCheck, CheckCircle2, Search, ChevronLeft, Paperclip, CalendarDays } from "lucide-react";
import TaskDetail, { TaskStatusBadge as Badge } from "../components/TaskDetail";
import AlarmTime from "../components/AlarmTime";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const tabIcons = { in: Inbox, sent: Send, review: ShieldCheck, closed: CheckCircle2, all: ClipboardList };

function TeamMembers({ users, teams, run, busy }) {
  const [selected, setSelected] = useState(null);
  const [keys, setKeys] = useState([]);
  return <section className="card space-y-3 p-4">
    <h2 className="font-bold">اعضای تیم‌ها</h2>
    <p className="text-xs text-ink-soft">مدیران عضو تیم مدیریت هستند و همه تسک‌ها را می‌بینند. انباردار همیشه عضو تیم انبار است.</p>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {users.map(u => <button key={u.id} onClick={() => { setSelected(u); setKeys(u.teams); }}
        className={`rounded-xl border p-3 text-right ${selected?.id === u.id ? "border-teal bg-teal-soft" : "border-line"}`}>
        <b>{u.name}</b><p className="mt-1 text-xs">{u.teams.map(t => teams[t]).join("، ") || "بدون تیم"}</p>
      </button>)}
    </div>
    {selected && <div className="flex flex-wrap items-center gap-4 rounded-xl bg-bg p-3">
      <b>{selected.name}</b>
      {Object.entries(teams).map(([k,v]) => <label className="flex items-center gap-1" key={k}>
        <input type="checkbox" checked={keys.includes(k)} disabled={busy || (selected.role === "ADMIN" && k === "MANAGEMENT") || (selected.role === "WAREHOUSE" && k === "WAREHOUSE")}
          onChange={e => setKeys(e.target.checked ? [...keys,k] : keys.filter(x => x !== k))} />{v}
      </label>)}
      <button disabled={busy} className="btn-primary" onClick={() => run(async () => {
        await api.put("/tasks/members/" + selected.id, { teams: keys }); setSelected(null);
      })}>ثبت عضویت</button>
    </div>}
  </section>;
}

export default function TeamTasks() {
  const [params, navigate] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState("in");
  const [transfer, setTransfer]=useState(null);
  useEffect(()=>{if(params.get("inbox")){setTab("in");setDraft(null);setQuery("")}},[params]);
  const [query, setQuery] = useState("");
  const load = useCallback(async () => {
    try { setData((await api.get("/tasks")).data); }
    catch (e) { setError(e.response?.data?.error || "کارتابل خوانده نشد."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(["tasks"], load);
  const run = async fn => {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); await load(); }
    catch (e) { setError(e.response?.data?.error || "ثبت انجام نشد."); if (e.response?.status === 409) await load(); }
    finally { setBusy(false); }
  };
  if (!data) return <Layout><p>{error || "در حال دریافت تسک‌ها…"}</p></Layout>;
  const { me, users, tasks, teams } = data;
  const item = tasks.find(t => t.id === Number(params.get("id")));
  const tabs = [
    ["in","دریافتی", t => t.recipient && t.status !== "CLOSED"],
    ["sent","ارسالی", t => t.sender && t.status !== "CLOSED"],
    ["review","نیاز به تأیید من", t => t.sender && t.status === "REVIEW"],
    ["closed","بسته شده", t => t.status === "CLOSED"],
    ...(me.role === "ADMIN" ? [["all","همه", () => true]] : []),
  ];
  const shown = tasks.filter(t => tabs.find(x => x[0] === tab)?.[2](t) &&
    [t.title,t.senderName,t.assigneeName,teams[t.toTeam]||"خودم",teams[t.fromTeam]||"شخصی"].some(v => v?.includes(query.trim())));
  const go = id => { navigate(id ? { id } : {}); setMessage(""); setDraft(null); setError(""); };
  const submit = action => run(async () => {
    await api.post(`/tasks/${item.id}/events`, { action, text: message, version: item.version });
    setMessage("");
  });
  const choices = draft ? users.filter(u => u.id !== me.id && u.teams.includes(draft.toTeam)) : [];
  return <Layout wide>
    <div dir="rtl" className="mx-auto max-w-7xl space-y-4 pb-8">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-navy text-accent"><ClipboardList size={25}/></span>
        <div><h1 className="text-xl font-black text-navy">کارتابل تسک‌ها</h1><p className="mt-1 text-xs text-ink-soft">ارسال، پیگیری و تأیید کارهای تیمی</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!!me.teams.length && <button className="btn-ghost" onClick={()=>{go();setTransfer({from:"اهواز",to:"تهران",mode:"نیسان"});setDraft({toTeam:"WAREHOUSE",assigneeId:""})}}>اعلام بار بین شعب</button>}
        {me.role === "ADMIN" && <button className="btn-ghost" onClick={() => { go(); setTab("members"); }}><Users size={16}/> مدیریت تیم‌ها</button>}
        <button className="btn-primary" disabled={!!draft} onClick={() => { go(); setTransfer(null);setDraft({ personal:!me.teams.length,toTeam: "", assigneeId: "" }); }}><Plus size={16}/> تسک جدید</button>
      </div>
    </header>
    <nav aria-label="دسته‌بندی تسک‌ها" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {tabs.map(([key,title,filter]) => {
        const Icon=tabIcons[key];
        const active=tab===key && !item && !draft;
        return <button key={key} aria-pressed={active} className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-right transition ${active?"border-navy bg-navy text-white shadow-bold-sm":"border-line bg-white text-navy hover:border-accent-dark"}`}
          onClick={() => { go(); setTab(key); setQuery(""); }}>
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active?"bg-white/15 text-accent":"bg-accent-soft text-teal"}`}><Icon size={18}/></span>
          <div className="min-w-0 flex-1"><span className="block text-xs font-bold">{title}</span><span className="mt-1 block text-lg font-black tabular-nums">{tasks.filter(filter).length}</span></div>
        </button>;
      })}
    </nav>
    {error && <p role="alert" className="mb-3 rounded-lg bg-danger-soft p-3 text-danger">{error}</p>}
    {!me.teams.length && <p className="mb-3">برای دریافت یا ارسال تسک تیمی، مدیر باید شما را عضو تیم کند.</p>}
    {draft ? <form className="card mx-auto grid max-w-3xl gap-4 p-5 sm:grid-cols-2" onSubmit={e => {
      e.preventDefault();
      const payload = new FormData();
      for (const [key,value] of Object.entries(draft)) if (!["invalidFile","time"].includes(key) && value) payload.append(key,value);
      if(transfer) payload.set("title",("بار ورودی "+transfer.from+" ← "+transfer.to+" · "+transfer.mode+" · "+draft.title));
      run(async () => { const { data } = await api.post("/tasks", payload); setTab("sent"); go(data.id); });
    }}>
      <h2 className="col-span-full font-bold">{transfer?"اعلام بار ورودی به تیم مقصد":"ارسال تسک"}</h2>
      {transfer&&<div className="col-span-full grid gap-2 sm:grid-cols-3">{Object.entries({from:"شعبه مبدا",to:"شعبه مقصد",mode:"روش حمل"}).map(([k,l])=><label key={k}>{l}<input className="input" required list={k==="mode"?"modes":undefined} value={transfer[k]} onChange={e=>setTransfer({...transfer,[k]:e.target.value})}/></label>)}<datalist id="modes">{["پست","قطار","نیسان","دربستی","تعاونی"].map(m=><option key={m}>{m}</option>)}</datalist><small className="col-span-full">شماره بارنامه را در عنوان بنویسید و تیم یا متصدی مقصد را انتخاب کنید. با دریافت بار، متصدی «انجام شد» را می‌زند.</small></div>}
      <label className="col-span-full flex items-center gap-2 text-sm"><input type="checkbox" disabled={!me.teams.length} checked={!!draft.personal} onChange={e=>setDraft({...draft,personal:e.target.checked,assigneeId:"",toTeam:""})}/>تسک شخصی برای خودم</label>
      {!draft.personal && <><label className="label">به تیم<select required className="input w-full" value={draft.toTeam} onChange={e => setDraft({...draft,toTeam:e.target.value,assigneeId:""})}>
        <option value="">انتخاب تیم</option>{Object.entries(teams).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="label">گیرنده<select className="input w-full" value={draft.assigneeId} onChange={e => setDraft({...draft,assigneeId:e.target.value})}>
        <option value="">همه اعضای تیم</option>{choices.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      </>}
      <div className="label">مهلت پاسخ و اولین هشدار · تهران
        <AlarmTime value={draft.time || {}} change={time=>setDraft({...draft,time,dueAt:time.iso})}/>
      </div>
      <label className="label">تکرار تا انجام (دقیقه)<input className="input w-full" type="number" min="1" max="525600" placeholder="مثلاً ۲۰ یا ۱۲۰" onChange={e=>setDraft({...draft,repeatMinutes:e.target.value})}/></label>
      <label className="label col-span-full">عنوان<input required maxLength={180} className="input w-full" placeholder="مثلاً ثبت بار برگشتی" onChange={e => setDraft({...draft,title:e.target.value})}/></label>
      <label className="label col-span-full">شرح تسک<textarea rows={4} maxLength={5000} className="input w-full" onChange={e => setDraft({...draft,description:e.target.value})}/></label>
      <label className="label col-span-full">پیوست اختیاری · حداکثر ۵ مگابایت
        <input type="file" className="input w-full" onChange={e => {
          const file = e.target.files[0];
          const invalid = file && (!file.size || file.size > 5 * 1024 * 1024);
          if (invalid) e.target.value = "";
          setError(invalid ? "یک فایل غیرخالی تا ۵ مگابایت انتخاب کنید." : "");
          setDraft({...draft, attachment: invalid ? null : file, invalidFile: Boolean(invalid)});
        }}/>
      </label>
      {draft.toTeam && !choices.length && <p className="col-span-full text-danger">این تیم گیرنده‌ای غیر از شما ندارد.</p>}
      <button disabled={busy || draft.invalidFile || (!draft.personal && !choices.length)} className="btn-primary">ارسال تسک</button>
      <button type="button" className="btn-ghost" onClick={() => go()}>انصراف</button>
    </form> : item ? <TaskDetail {...{item,teams,message,setMessage,submit,busy}} onBack={()=>go()} onDownload={async () => {
        try {
          const {data} = await api.get(`/tasks/${item.id}/attachment`, {responseType:"blob"});
          const a = document.createElement("a");
          a.href = URL.createObjectURL(data);
          a.download = item.attachment;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        } catch { setError("دانلود پیوست انجام نشد."); }
      }}/> : tab === "members" ? <TeamMembers {...{users,teams,run,busy}}/> : <>
      <section className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-extrabold text-navy">{tabs.find(x=>x[0]===tab)?.[1] || "تسک‌ها"}</h2><p className="text-xs text-ink-soft">{shown.length} تسک در این بخش</p></div>
          <label className="relative block w-full sm:w-80"><Search size={17} className="pointer-events-none absolute start-3 top-3 text-ink-soft"/><input aria-label="جستجوی تسک" className="input w-full !ps-10" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجوی تسک، تیم، نام"/></label>
        </div>
        <div className="space-y-2">
        {shown.map(t => <button key={t.id} className="grid w-full min-w-0 items-center gap-3 rounded-xl border border-line bg-bg/50 p-3 text-right transition hover:border-accent-dark hover:bg-accent-soft md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]" onClick={()=>go(t.id)}>
          <div className="flex min-w-0 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-teal"><ClipboardList size={19}/></span><div className="min-w-0"><p className="break-words text-sm font-extrabold text-navy">{t.title}</p><p className="mt-1 break-words text-xs text-ink-soft">{t.senderName} · {teams[t.fromTeam]||"شخصی"} ← {teams[t.toTeam]||"خودم"}</p></div></div>
          <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-bold text-ink-soft"><Users size={14}/>{t.assigneeName || "کل تیم"} {t.attachment && <Paperclip size={14}/>}</span>
          <span className="flex items-center gap-2 text-xs text-ink-soft"><CalendarDays size={14}/><bdi>{formatDate(t.updatedAt)}</bdi></span>
          <span className="flex items-center justify-between gap-2"><Badge status={t.status}/><ChevronLeft size={18} className="text-ink-soft"/></span>
        </button>)}
        {!shown.length && <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-line p-8 text-center text-ink-soft"><Inbox size={30}/><p className="text-sm font-bold">تسکی در این بخش نیست.</p></div>}
        </div>
      </section>
    </>}
    </div>
  </Layout>;
}
