import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Truck, Search, AlertTriangle, Package, MapPin, Check, PackageCheck, ClipboardList, CalendarDays, ArrowLeft } from "lucide-react";
import SeoHead from "../components/SeoHead";

import api from "../api/axios";
import { stagesFor, formatDate, formatDateTime } from "../stages";
import { fileUrl } from "../constants";

export default function TrackPublic() {
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get("code") || "");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const runSearch = useCallback(async (value) => {
    if (!value.trim()) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const { data } = await api.get(`/track/${encodeURIComponent(value.trim())}`);
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت اطلاعات.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-search when arriving with ?code=... from the homepage search box.
  useEffect(() => {
    const initial = searchParams.get("code");
    if (initial) runSearch(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearch(e) {
    e.preventDefault();
    runSearch(code);
  }

  const timestamps = {};
  result?.history?.forEach((h) => {
    timestamps[h.stage] = formatDateTime(h.changedAt);
  });

  const steps=result?.stages?.length?result.stages:stagesFor(result?.isReturnLoad);
  const current=steps.findIndex(s=>s.stage===result?.stage);
  const complete=current===steps.length-1;
  const icons=result?.isReturnLoad?[ClipboardList,Package,Truck,MapPin,PackageCheck]:[ClipboardList,Truck,MapPin,PackageCheck];
  const StatusIcon=icons[current]||Package;
  return (
    <main className="public-track min-h-screen px-3 py-6 sm:py-10" dir="rtl">
      <SeoHead path="/track" noindex={searchParams.has("code")} />
      <div className="max-w-xl mx-auto">
        <div className="mb-5 flex items-center justify-between text-navy">
          <h1 className="flex items-center gap-2 text-xl font-black"><Package size={25}/>رهگیری مرسوله</h1>
          <a className="flex items-center gap-1 text-xs font-bold" href="/">بارنو <ArrowLeft size={16}/></a>
        </div>
        <form onSubmit={handleSearch} className="flex items-center rounded-2xl bg-white p-2 shadow-sm border border-slate-200 mb-4 focus-within:ring-2 focus-within:ring-teal">
          <input className="min-w-0 flex-1 bg-transparent px-3 text-sm text-navy outline-none" placeholder="کد رهگیری را وارد کنید" aria-label="کد رهگیری" value={code} onChange={e=>setCode(e.target.value)}/>
          <button type="submit" disabled={loading} className="btn-primary shrink-0"><Search size={16} /> {loading ? "در حال جستجو" : "رهگیری"}</button>
        </form>
        {error && <div role="alert" className="card p-6 text-center text-danger text-sm">{error}</div>}
        {result && (
          <article className="overflow-hidden rounded-[26px] border border-slate-200 bg-white text-navy shadow-[0_16px_48px_-20px_#15395444]">
            <header className="relative isolate overflow-hidden bg-[#102c48] p-5 text-white sm:px-7">
              <svg aria-hidden="true" viewBox="0 0 260 155" className="absolute left-0 top-0 -z-10 h-full opacity-20" fill="none" stroke="#7abbbc">
                {[0,1,2,3,4,5,6].map(k=><path key={k} d="M-25 112 Q45 168 75 82 T145 15 T258 -45" transform={`translate(${k*14-60}, ${k*7})`}/>)}
              </svg>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-200">{result.isReturnLoad?"بار برگشتی":"مرسوله بارنو"}</span>
                <span className="flex items-center gap-2">کد رهگیری <b dir="ltr" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm tracking-wider">{result.trackingCode||code}</b></span>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#94f0d7] text-navy"><StatusIcon size={26}/></span>
                <div><p className="text-xs text-[#94f0d7]">وضعیت فعلی</p><h2 className="mt-1 text-xl font-black">{steps[current]?.label||result.stageLabel||"در حال بررسی"}</h2></div>
              </div>
            </header>
            <div className="px-4 sm:px-7">
              <div className="grid grid-cols-[1fr_20%_1fr] items-center gap-2 py-5 text-sm break-words">
                <div className="min-w-0"><p className="mb-1 text-xs text-slate-500">فرستنده</p><strong>{result.senderName||"—"}</strong><p className="mt-1 text-xs text-slate-600">{result.senderCity}</p></div>
                <div aria-hidden="true" className="flex items-center text-teal"><i className="h-2 w-2 rounded-full bg-teal"/><i className="grow border-t-2 border-dotted border-teal/60"/><Truck className="mx-1 -scale-x-100" size={21}/><i className="grow border-t-2 border-dotted border-teal/60"/><ArrowLeft size={14}/></div>
                <div className="min-w-0 text-left"><p className="mb-1 text-xs text-slate-500">گیرنده</p><strong>{result.receiverName||"—"}</strong><p className="mt-1 text-xs text-slate-600">{result.receiverCity}</p></div>
              </div>
              <div className="mb-5 grid grid-cols-2 divide-x divide-x-reverse divide-slate-200 rounded-xl bg-slate-50 py-3 text-center text-sm">
                {[[ "تاریخ ثبت",result.registeredAt],[result.actualDeliveryDate?"تاریخ تحویل":"موعد تحویل",result.actualDeliveryDate||result.promisedDeliveryDate]].map(([label,date])=><div key={label}><p className="mb-1 flex items-center justify-center gap-1 text-xs text-slate-500"><CalendarDays size={14}/>{label}</p><b dir="ltr">{date?formatDate(date):"—"}</b></div>)}
              </div>
            {result.hasIssue && (
              <div className="flex items-start gap-3 rounded-xl bg-danger/10 text-danger px-4 py-3 mb-6">
                <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm">کسری یا مشکل در این محموله وجود دارد</p>
                  {result.issueDescription && <p className="text-sm mt-1">{result.issueDescription}</p>}
                  {result.issuePhotoUrl && (
                    <a href={fileUrl(result.issuePhotoUrl)} target="_blank" rel="noreferrer" className="inline-block mt-2">
                      <img src={fileUrl(result.issuePhotoUrl)} alt="مستند مشکل" className="h-20 rounded-lg border border-danger/30" />
                    </a>
                  )}
                </div>
              </div>
            )}

              <div className="flex items-center justify-between border-t border-dashed border-slate-300 pt-4">
                <h3 className="font-black">مراحل حمل</h3>
                {current>=0 && <span className="text-xs font-bold text-teal">مرحله {(current+1).toLocaleString("fa-IR")} از {steps.length.toLocaleString("fa-IR")}</span>}
              </div>
              <ol className="py-3" aria-label="مراحل حمل">{steps.map(({stage,label},i)=>{
                const active=i===current, past=i<current||active&&complete;
                const Icon=past?Check:icons[i]||Package;
                return <li key={stage} className="relative flex items-center gap-3 py-1" aria-current={active?"step":undefined}>
                  {i<steps.length-1&&<span className={`absolute right-[17px] top-1/2 h-full border-r-2 ${i<current?"border-teal":"border-dashed border-slate-200"}`}/>}
                  <span className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full ${past?"bg-teal text-white":active?"bg-navy text-white ring-4 ring-teal/15":"bg-slate-100 text-slate-500"}`}><Icon size={17}/></span>
                  <div className={`flex min-w-0 flex-1 flex-wrap items-center justify-between gap-1 rounded-xl p-3 text-sm ${active?"bg-teal/10 font-extrabold text-navy":past?"font-bold":"text-slate-500"}`}>
                    <span>{label}</span>
                    <small className="font-normal text-slate-600">{timestamps[stage] || (past?"انجام شد":active?"مرحله فعلی":"در انتظار")}</small>
                  </div>
                </li>;
              })}</ol>
            </div>
          </article>
        )}
        <p className="text-center text-xs text-ink-soft mt-8">
          <a href="/login" className="text-teal font-semibold">ورود کارکنان</a>
        </p>
      </div>
    </main>
  );
}
