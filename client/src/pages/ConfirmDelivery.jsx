import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { PackageCheck, CheckCircle2, Clock, AlertTriangle, Loader2 } from "lucide-react";

// صفحه‌ی عمومی «تایید دریافت بار» برای گیرنده - بدون ورود. لینک امضادار از پیامک «رسید به مقصد» می‌آید: /c/<کد رهگیری>/<امضا>
// عمداً از axios مشترک سایت استفاده نمی‌کند (آن نمونه توکن می‌فرستد و با ۴۰۱ به /login می‌برد).
const http = axios.create({ baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000/api" });

const faDate = (d) => {
  try { return new Date(d).toLocaleDateString("fa-IR", { year: "numeric", month: "long", day: "numeric" }); } catch { return ""; }
};

export default function ConfirmDelivery() {
  const { code, sig } = useParams();
  const [parcel, setParcel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justDone, setJustDone] = useState(false);

  useEffect(() => {
    document.title = "تایید دریافت بار | بارنو";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    let alive = true;
    http.get(`/public/confirm/${encodeURIComponent(code)}/${encodeURIComponent(sig)}`)
      .then((r) => alive && setParcel(r.data.parcel))
      .catch((e) => alive && setError(e.response?.data?.error || "اتصال برقرار نشد؛ کمی بعد دوباره تلاش کنید."))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [code, sig]);

  async function confirm(received) {
    setBusy(true); setError("");
    try {
      const { data } = await http.post(`/public/confirm/${encodeURIComponent(code)}/${encodeURIComponent(sig)}`,{received});
      setParcel(data.parcel);
      setJustDone(!data.already);
    } catch (e) {
      setError(e.response?.data?.error || "ثبت تایید انجام نشد؛ کمی بعد دوباره تلاش کنید.");
    } finally { setBusy(false); }
  }

  return (
    <div dir="rtl" className="min-h-screen bg-accent-soft flex items-start sm:items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-lg overflow-hidden">
        <div className="bg-navy text-white px-5 py-4 flex items-center gap-3">
          <PackageCheck size={26} />
          <div>
            <div className="text-xs opacity-80">بارنو اکسپرس</div>
            <h1 className="text-lg font-extrabold">تایید دریافت بار</h1>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {loading && <div className="flex justify-center py-8 text-navy"><Loader2 className="animate-spin" /></div>}

          {!loading && !parcel && (
            <div className="flex items-start gap-2 rounded-xl bg-danger/10 p-3 text-sm text-danger">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" /> <span>{error}</span>
            </div>
          )}

          {parcel && (
            <>
              {parcel.demo && <div className="rounded-xl bg-amber-100 p-2 text-center text-xs font-bold text-amber-800">صفحه‌ی آزمایشی — چیزی در سیستم ثبت نمی‌شود</div>}
              <div className="rounded-xl border border-navy/10 divide-y divide-navy/10 text-sm">
                <Row k="گیرنده" v={parcel.receiverName} />
                {parcel.city && <Row k="شهر مقصد" v={parcel.city} />}
                {parcel.senderName && <Row k="فرستنده" v={parcel.senderName} />}
                <Row k="کد رهگیری" v={parcel.trackingCode} mono />
                <Row k="وضعیت" v={parcel.stageLabel} />
                {parcel.items.length > 0 ? (
                  <div className="px-3 py-2">
                    <div className="text-navy/60 mb-1">محتوای بار</div>
                    <ul className="space-y-1">
                      {parcel.items.map((it, i) => (
                        <li key={i} className="flex justify-between gap-2"><span>{it.title}</span>{it.quantity != null && <span className="text-navy/70">{it.quantity} عدد</span>}</li>
                      ))}
                    </ul>
                  </div>
                ) : parcel.content ? <Row k="محتوای بار" v={parcel.content} /> : null}
              </div>

              {parcel.confirmedAt ? (
                <div className="flex items-start gap-2 rounded-xl bg-success/10 p-3 text-success">
                  <CheckCircle2 size={20} className="mt-0.5 shrink-0" />
                  <div className="text-sm">
                    <div className="font-bold">{justDone ? "تایید شما ثبت شد؛ سپاس از شما." : "شما دریافت این بار را قبلاً تأیید کرده‌اید."}</div>
                    {(parcel.confirmedAt || parcel.deliveredAt) && <div className="opacity-80">تاریخ: {faDate(parcel.confirmedAt || parcel.deliveredAt)}</div>}
                  </div>
                </div>
              ) : parcel.arrived ? (
                <>
                  <p className="text-sm text-navy/80 leading-7">{parcel.deniedAt?"گزارش نرسیدن بار ثبت شد. اگر بعداً بار را گرفتید، دریافت آن را همین‌جا تأیید کنید.":"آیا این بار به دستتان رسیده است؟"}</p>
                  <button type="button" onClick={()=>confirm(true)} disabled={busy}
                    className="w-full rounded-xl bg-success text-white font-bold py-3 flex items-center justify-center gap-2 disabled:opacity-60">
                    {busy ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={18} />} بار به دستم رسید
                  </button>
                  {!parcel.deniedAt&&<button type="button" className="w-full rounded-xl border border-danger py-3 font-bold text-danger disabled:opacity-60"
                    disabled={busy} onClick={()=>confirm(false)}>بار به دستم نرسیده است</button>}
                </>
              ) : (
                <div className="flex items-start gap-2 rounded-xl bg-amber-100 p-3 text-sm text-amber-800">
                  <Clock size={18} className="mt-0.5 shrink-0" /> <span>بار شما هنوز به مقصد نرسیده است. بعد از رسیدن، پیامک جدید برایتان ارسال می‌شود.</span>
                </div>
              )}

              {error && <div className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v, mono }) {
  return (
    <div className="flex justify-between gap-3 px-3 py-2">
      <span className="text-navy/60 shrink-0">{k}</span>
      <span className={`font-semibold text-left ${mono ? "font-mono" : ""}`} dir={mono ? "ltr" : undefined}>{v}</span>
    </div>
  );
}
