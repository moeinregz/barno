import { ArrowDownLeft, ArrowUpRight, History, PhoneMissed } from "lucide-react";

const labels = {
  answered:"پاسخ داده شد", missed:"از دست رفته", declined:"رد شد",
  failed:"ناموفق", canceled:"لغو شد", interrupted:"قطع / ناتمام", unanswered:"بی‌پاسخ",
};
const formatTime = value => new Intl.DateTimeFormat("fa-IR", { dateStyle:"short", timeStyle:"short" }).format(value);

export function CallerIdentity({ name, peer, ambiguous }) {
  return <div className="space-y-1 text-center">
    <div className="break-words text-lg font-extrabold text-navy" dir={name ? "auto" : "ltr"}>
      {name || peer || "شماره نامشخص"}
    </div>
    {name && peer && <div dir="ltr" className="text-xs text-slate-600">{peer}</div>}
    {ambiguous && <p className="text-xs text-amber-700">چند گیرنده با این شماره ثبت شده‌اند.</p>}
  </div>;
}

export default function PhoneHistory({ rows }) {
  return <details className="rounded-xl border border-line bg-slate-50">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 font-bold text-navy">
      <span className="flex items-center gap-2"><History size={17}/> تاریخچه تماس این مرورگر</span>
      <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-600">{rows.length}</span>
    </summary>
    <div className="space-y-2 border-t border-line p-2">
      <p className="px-1 text-[11px] leading-5 text-slate-600">تا ۱۰۰ تماس اخیر این حساب در همین مرورگر، حداکثر ۳۰ روز. تماس‌هایی که هنگام خروج یا قطع اتصال رخ می‌دهند ثبت نمی‌شوند.</p>
      {!rows.length ? <p className="rounded-lg bg-white p-4 text-center text-xs text-slate-500">هنوز تماسی ثبت نشده است.</p> :
        <ol className="max-h-64 space-y-1.5 overflow-auto">
          {rows.map(row => {
            const incoming = row.direction === "incoming";
            const unanswered = row.result === "missed" || row.result === "unanswered";
            const Icon = unanswered ? PhoneMissed : incoming ? ArrowDownLeft : ArrowUpRight;
            const color = row.result === "answered" ? "text-emerald-700 bg-emerald-50" : unanswered ? "text-red-700 bg-red-50" : "text-slate-600 bg-slate-100";
            return <li key={row.id} className="flex items-start gap-2 rounded-lg border border-line bg-white p-2">
              <span aria-hidden="true" className={"rounded-lg p-1.5 "+color}><Icon size={16}/></span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <strong className="min-w-0 break-words text-xs" dir={row.name ? "auto" : "ltr"}>{row.name || row.peer || "شماره نامشخص"}</strong>
                  <span className={"rounded-md px-1.5 py-0.5 text-[10px] font-bold "+color}>{labels[row.result]}</span>
                </div>
                {row.name && row.peer && <div dir="ltr" className="text-right text-[11px] text-slate-600">{row.peer}</div>}
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                  <span>{incoming ? "ورودی" : "خروجی"}{row.silentTest ? " · آزمایشی" : ""}{row.duration > 0 ? " · " + Math.floor(row.duration/60) + ":" + String(row.duration%60).padStart(2,"0") : ""}</span>
                  <time dateTime={new Date(row.startedAt).toISOString()}>{formatTime(row.startedAt)}</time>
                </div>
              </div>
            </li>;
          })}
        </ol>}
    </div>
  </details>;
}
