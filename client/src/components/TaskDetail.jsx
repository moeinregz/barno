import { ArrowRight, Bell, CalendarDays, Check, CheckCircle2, ClipboardList, Clock, Download, FileText, History, MessageCircle, Paperclip, RotateCcw, Send, ShieldCheck, UserRound, Users } from "lucide-react";
import { formatDateTime } from "../stages";

const statusStyles = {
  OPEN: { label: "در حال انجام", icon: Clock, style: "bg-accent-soft text-navy" },
  REVIEW: { label: "منتظر تأیید فرستنده", icon: ShieldCheck, style: "bg-gold-soft text-gold-dark" },
  CLOSED: { label: "بسته شده", icon: CheckCircle2, style: "bg-success-soft text-success" },
};
const eventStyles = {
  COMMENT: { label: "بازخورد", icon: MessageCircle, style: "bg-accent-soft text-teal" },
  DONE: { label: "انجام شد", icon: Check, style: "bg-success-soft text-success" },
  APPROVE: { label: "تأیید و بستن", icon: ShieldCheck, style: "bg-success-soft text-success" },
  REOPEN: { label: "بازگشت برای اصلاح", icon: RotateCcw, style: "bg-gold-soft text-gold-dark" },
};
export function TaskStatusBadge({status}) {
  const { label, icon: Icon, style } = statusStyles[status] || {label:"نامشخص",icon:Clock,style:"bg-bg text-ink-soft"};
  return <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold ${style}`}><Icon size={14}/>{label}</span>;
}

function Fact({icon:Icon, title, value, detail}) {
  return <div className="flex min-w-0 gap-3 rounded-xl border border-line bg-bg/70 p-3">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-teal"><Icon size={17}/></span>
    <div className="min-w-0">
      <dt className="text-xs text-ink-soft">{title}</dt>
      <dd className="mt-1 break-words text-sm font-extrabold text-navy">{value}</dd>
      {detail && <p className="mt-0.5 break-words text-xs text-ink-soft">{detail}</p>}
    </div>
  </div>;
}
function Event({event, last}) {
  const {label, icon:Icon, style} = eventStyles[event.action] || {label:"فعالیت",icon:Clock,style:"bg-bg text-ink-soft"};
  return <li className="relative flex min-w-0 gap-3 pb-4 last:pb-0">
    {!last && <span aria-hidden="true" className="absolute bottom-0 start-[19px] top-10 w-px bg-line-strong/40"/>}
    <span className={`relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${style}`}><Icon size={19}/></span>
    <article className="min-w-0 flex-1 rounded-xl border border-line bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded-md px-2 py-1 text-xs font-extrabold ${style}`}>{label}</span>
        <span className="whitespace-nowrap text-[11px] tabular-nums text-ink-soft" dir="ltr">{formatDateTime(event.createdAt)}</span>
      </div>
      <p className="mt-2 text-sm font-bold text-navy">{event.authorName}</p>
      {!!event.text?.trim() && <p className="mt-2 whitespace-pre-wrap break-words border-t border-line pt-2 text-sm leading-7 text-ink">{event.text}</p>}
    </article>
  </li>;
}

export default function TaskDetail({item, teams, onBack, onDownload, message, setMessage, submit, busy}) {
  const events = item.events || [];
  const canAct = item.status !== "CLOSED" && (item.sender || item.recipient);
  return <div dir="rtl" className="mx-auto max-w-6xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" className="btn-ghost gap-2" onClick={onBack}><ArrowRight size={16}/>بازگشت به کارتابل</button>
      <span className="text-xs font-bold text-ink-soft">تسک <bdi>#{item.id}</bdi></span>
    </div>
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <div className="border-b border-line bg-gradient-to-l from-navy to-navy-light p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-xs font-bold text-accent"><ClipboardList size={17}/>جزئیات تسک</span>
          <TaskStatusBadge status={item.status}/>
        </div>
        <h2 className="mt-4 break-words text-xl font-black leading-9 sm:text-2xl">{item.title}</h2>
      </div>
      <div className="p-4 sm:p-6">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Fact icon={UserRound} title="فرستنده" value={item.senderName || "—"} detail={teams[item.fromTeam] || "شخصی"}/>
          <Fact icon={Users} title="تیم و گیرنده" value={teams[item.toTeam] || "خودم"} detail={item.assigneeName || "کل تیم"}/>
          <Fact icon={CalendarDays} title="زمان ثبت" value={<bdi>{formatDateTime(item.createdAt)}</bdi>}/>
        </dl>
        {(item.dueAt || item.repeatMinutes) && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-gold/60 bg-gold-soft p-3 text-sm text-navy">
          <Bell size={18} className="shrink-0 text-gold-dark"/>
          {item.dueAt && <span><b>مهلت پاسخ: </b><bdi>{new Date(item.dueAt).toLocaleString("fa-IR",{timeZone:"Asia/Tehran"})}</bdi></span>}
          {item.repeatMinutes && <span><b>تکرار یادآوری: </b>هر {item.repeatMinutes} دقیقه</span>}
        </div>}
        <div className="mt-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-navy"><FileText size={18} className="text-teal"/>شرح تسک</h3>
          <p className="min-h-[65px] whitespace-pre-wrap break-words rounded-xl border border-line bg-white p-4 text-sm leading-8 text-ink">{item.description || "توضیحی ثبت نشده است."}</p>
        </div>
        {item.attachment && <button type="button" className="mt-3 flex w-full min-w-0 items-center gap-3 rounded-xl border border-dashed border-line-strong bg-bg p-3 text-right hover:bg-accent-soft" onClick={onDownload}>
          <Paperclip size={19} className="shrink-0 text-teal"/><div className="min-w-0 flex-1"><span className="block text-xs text-ink-soft">فایل پیوست</span><bdi className="block truncate text-sm font-bold text-navy">{item.attachment}</bdi></div><Download size={18} className="shrink-0 text-teal"/>
        </button>}
      </div>
    </section>
    <section className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-teal"><History size={21}/></span><div><h3 className="font-extrabold text-navy">تاریخچه پیگیری</h3><p className="text-xs text-ink-soft">مراحل انجام، پیام‌ها و تأییدها</p></div></div>
        <span className="rounded-full bg-bg px-3 py-1 text-xs font-bold text-ink-soft">{events.length} فعالیت</span>
      </div>
      {events.length ? <ol className="space-y-0">{events.map((event,index)=><Event event={event} last={index===events.length-1} key={event.id}/>)}</ol> : <p className="py-6 text-center text-sm text-ink-soft">هنوز فعالیتی ثبت نشده است.</p>}
      {item.status === "CLOSED" && <p className="mt-5 flex items-center gap-2 rounded-xl bg-success-soft p-3 text-sm font-bold text-success"><CheckCircle2 size={18}/>این تسک تکمیل و بسته شده است.</p>}
    </section>
    {canAct && <section className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6">
      <h3 className="mb-3 flex items-center gap-2 font-extrabold text-navy"><MessageCircle size={18} className="text-teal"/>پیگیری و پاسخ</h3>
      <label className="sr-only" htmlFor="task-response">بازخورد یا توضیح انجام کار</label>
      <textarea id="task-response" rows={3} className="input !h-auto w-full resize-y !p-3 leading-7" placeholder="بازخورد یا توضیح انجام کار را بنویسید…" maxLength={5000} value={message} onChange={e=>setMessage(e.target.value)}/>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || !message.trim()} className="btn-ghost" onClick={()=>submit("COMMENT")}><Send size={15}/>ارسال بازخورد</button>
        {item.recipient && item.status==="OPEN" && <button type="button" className="btn-primary" disabled={busy} onClick={()=>submit("DONE")}><Check size={16}/>انجام شد</button>}
        {item.sender && item.status==="REVIEW" && <>
          <button type="button" className="btn-primary" disabled={busy} onClick={()=>submit("APPROVE")}><ShieldCheck size={16}/>تأیید و بستن</button>
          <button type="button" className="btn-ghost" disabled={busy || !message.trim()} onClick={()=>submit("REOPEN")}><RotateCcw size={16}/>بازگشت برای اصلاح</button>
        </>}
      </div>
    </section>}
  </div>;
}
