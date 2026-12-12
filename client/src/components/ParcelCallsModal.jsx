import { useEffect, useState, useCallback } from "react";
import { X, Plus, Trash2, Save, PhoneCall } from "lucide-react";
import api from "../api/axios";
import { formatDate } from "../stages";

// «اطلاعات تماس‌های گرفته‌شده» هر گیرنده (معادل فرم CRM/ERM فاکس‌پرو): تماس‌ها، اشکال‌ها، علت و مقصر و خسارت.
const RESULTS = { ANSWERED: "پاسخگو", NO_ANSWER: "عدم پاسخ", NOT_RECEIVED: "عدم تحویل گیرنده", WRONG_NUMBER: "شماره تماس اشتباهی" };
const PARTIES = { RECEIVER: "گیرنده", UNLOADER: "تخلیه بار" };
const CAUSES = { DAMAGED: "خسارت دیده", WRONG_SEND: "ارسال اشتباهی", REGISTRATION: "امور ثبت", DELAY: "تاخیر بار", NO_UNLOAD_RESPONSE: "عدم پاسخگویی تخلیه بار", EXTRA_PAYMENT: "پرداخت اضافی گیرنده", RETURN_TEHRAN: "بازگشت به تهران", MISSING_GOODS: "مفقودی کالا", MISC: "متفرقه" };
const BLAMES = { SENDER: "فرستنده", CARRIER: "باربری", UNLOADER: "تخلیه بار", BARNO: "بارنو" };

// وقتی نتیجه‌ی تماس «پاسخگو» است، انتخاب دقیقاً یکی از این سه گزینه اجباری است.
const OUTCOMES = { hasRefund: "مرجوعی", delivered: "تحویل گیرنده", hasReturn: "بار برگشتی" };

const toggle = (arr, k) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);

export default function ParcelCallsModal({ parcelId, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [call, setCall] = useState({ party: "RECEIVER", result: "ANSWERED", text: "", delivered: false, hasReturn: false, hasRefund: false });
  const [issueText, setIssueText] = useState("");
  const [info, setInfo] = useState({ causes: [], blames: [], damageAmount: "", resolved: false, damageAccounts: {} });
  const [problem, setProblem] = useState(false); // تیک «مشکل‌دار»: فقط با آن بخش اشکال/علت/مقصر نمایش داده می‌شود

  const load = useCallback(async () => {
    try {
      const { data: d } = await api.get(`/parcel-calls/${parcelId}`);
      setData(d);
      setInfo({ causes: d.info.causes, blames: d.info.blames, damageAmount: d.info.damageAmount ?? "", resolved: d.info.resolved, damageAccounts: d.info.damageAccounts || {} });
      // اگر قبلاً اشکال/علت/مقصر/خسارتی ثبت شده، تیک «مشکل‌دار» از اول روشن است
      if (d.info.problem || d.issues.length || d.info.causes.length || d.info.blames.length || d.info.damageAmount) setProblem(true);
    } catch (e) { setErr(e.response?.data?.error || "بارگذاری نشد."); }
  }, [parcelId]);
  useEffect(() => { load(); }, [load]);

  async function run(fn) {
    setBusy(true); setErr("");
    try { await fn(); await load(); } catch (e) { setErr(e.response?.data?.error || "انجام نشد."); } finally { setBusy(false); }
  }
  async function saveResponse(status) {
    setBusy(true); setErr("");
    try {
      const { data: result } = await api.put(`/operations/parcels/${parcelId}/response`, { status });
      setData((current) => ({ ...current, parcel: { ...current.parcel, crmResponse: result.status } }));
    } catch (error) {
      setErr(error.response?.data?.error || "وضعیت پاسخ ثبت نشد.");
    } finally { setBusy(false); }
  }
  const outcomeOf = (c) => Object.keys(OUTCOMES).find((k) => c[k]) || "";
  const setOutcome = (k) => setCall({ ...call, delivered: false, hasReturn: false, hasRefund: false, [k]: true });
  const addCall = async () => {
    if (!call.text.trim()) { setErr("متن تماس را بنویسید."); return; }
    await run(async () => {
      await api.post(`/parcel-calls/${parcelId}/calls`, call);
      setCall({ ...call, text: "", delivered: false, hasReturn: false, hasRefund: false });
    });
  };
  const addIssue = () => run(async () => { await api.post(`/parcel-calls/${parcelId}/issues`, { text: issueText }); setIssueText(""); });
  const saveInfo = () => run(() => api.put(`/parcel-calls/${parcelId}/info`, { ...info, problem }));

  const p = data?.parcel;
  const inp = "w-full rounded-lg border border-line-strong px-2 py-1.5 text-sm";
  const chk = (label, on, set) => (
    <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> {label}</label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3" dir="rtl" onClick={onClose}>
      <div className="my-4 w-full max-w-3xl rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 rounded-t-2xl bg-navy px-5 py-3 text-white">
          <PhoneCall size={20} />
          <div className="flex-1 min-w-0">
            <div className="text-xs opacity-80">اطلاعات تماس‌های گرفته‌شده</div>
            <div className="font-bold truncate">{p ? `${p.receiverName} — ${p.receiverCity || ""} — ${p.receiverPhone || ""} — رهگیری ${p.trackingCode}` : "..."}</div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-white/20" aria-label="بستن"><X size={18} /></button>
        </div>

        <div className="space-y-5 p-5">
          {err && <div className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{err}</div>}

          <label className="block max-w-sm">
            <span className="label">وضعیت پاسخ گیرنده</span>
            <select className={inp} value={p?.crmResponse || ""} disabled={busy || !p} onChange={(event) => saveResponse(event.target.value)}>
              <option value="">انتخاب وضعیت</option>
              <option value="NO_ANSWER">پاسخ نداد</option>
              <option value="NO_ANSWER_2">پاسخ نداد ۲</option>
            </select>
            {p?.crmResponse === "NO_ANSWER_2" && <span className="mt-1 block text-xs text-danger" role="status">گیرنده در تب امور مشکل‌داران قرار گرفت.</span>}
          </label>

          <section>
            <h3 className="mb-2 font-bold text-navy">ثبت تماس جدید</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex gap-4">{Object.entries(PARTIES).map(([k, v]) => (
                <label key={k} className="flex items-center gap-1.5 text-sm"><input type="radio" checked={call.party === k} onChange={() => setCall({ ...call, party: k })} /> {v}</label>
              ))}</div>
              <select className={inp} value={call.result} onChange={(e) => setCall({ ...call, result: e.target.value, delivered: false, hasReturn: false, hasRefund: false })}>
                {Object.entries(RESULTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <textarea className={`${inp} sm:col-span-2`} rows={2} placeholder="متن تماس (اجباری)" value={call.text} onChange={(e) => setCall({ ...call, text: e.target.value })} />
              {call.result === "ANSWERED" && (
                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line-strong px-3 py-2 sm:col-span-2">
                  <span className="text-sm font-bold text-navy">نتیجه‌ی تماس (اختیاری):</span>
                  {Object.entries(OUTCOMES).map(([k, v]) => (
                    <label key={k} className="flex items-center gap-1.5 text-sm"><input type="radio" name="call-outcome" checked={Boolean(call[k])} onChange={() => {}} onClick={() => (call[k] ? setCall({ ...call, delivered: false, hasReturn: false, hasRefund: false }) : setOutcome(k))} title="برای برداشتن انتخاب دوباره کلیک کنید" /> {v}</label>
                  ))}
                </div>
              )}
            </div>
            <button type="button" disabled={busy} onClick={addCall} className="btn-primary mt-2 text-sm"><Plus size={14} /> ثبت تماس</button>
          </section>

          <section>
            <h3 className="mb-2 font-bold text-navy">تماس‌های ثبت‌شده ({data?.calls.length ?? 0})</h3>
            <div className="overflow-x-auto rounded-lg border border-line-strong">
              <table className="w-full text-xs">
                <thead className="bg-accent-soft"><tr>{["کاربر", "تاریخ", "ساعت", "با", "نتیجه", "متن تماس", ""].map((h) => <th key={h} className="px-2 py-1.5 text-right">{h}</th>)}</tr></thead>
                <tbody>
                  {(data?.calls || []).map((c) => (
                    <tr key={c.id} className="border-t border-line-strong">
                      <td className="px-2 py-1.5">{c.caller || "—"}</td>
                      <td className="px-2 py-1.5">{formatDate(c.callDate)}</td>
                      <td className="px-2 py-1.5" dir="ltr">{c.callTime}</td>
                      <td className="px-2 py-1.5">{PARTIES[c.party]}</td>
                      <td className="px-2 py-1.5">{RESULTS[c.result]}{c.delivered ? " · تحویل" : ""}{c.hasReturn ? " · برگشتی" : ""}{c.hasRefund ? " · مرجوعی" : ""}</td>
                      <td className="px-2 py-1.5 whitespace-pre-wrap">{c.text}</td>
                      <td className="px-2 py-1.5"><button type="button" title="حذف" onClick={() => window.confirm("این تماس حذف شود؟") && run(() => api.delete(`/parcel-calls/calls/${c.id}`))} className="text-danger"><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                  {data && !data.calls.length && <tr><td colSpan={7} className="px-2 py-3 text-center text-ink-soft">تماسی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <label className={`flex cursor-pointer items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-extrabold transition ${problem ? "border-danger bg-danger-soft text-danger" : "border-line-strong bg-white text-ink-soft hover:bg-accent-soft"}`}>
            <input type="checkbox" className="h-4 w-4 accent-[#C0392B]" checked={problem} onChange={(e) => setProblem(e.target.checked)} />
            مشکل‌دار (برای ثبت اشکال، علت و مقصر این را تیک بزنید)
          </label>

          {problem && <>
          <section>
            <h3 className="mb-2 font-bold text-navy">اطلاعات اشکال‌دارها</h3>
            <div className="flex gap-2">
              <input className={inp} placeholder="متن اشکال" value={issueText} onChange={(e) => setIssueText(e.target.value)} />
              <button type="button" disabled={busy || !issueText.trim()} onClick={addIssue} className="btn-primary text-sm shrink-0"><Plus size={14} /> افزودن</button>
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {(data?.issues || []).map((i) => (
                <li key={i.id} className="flex items-start gap-2 rounded-lg border border-line-strong px-2 py-1.5">
                  <span className="text-ink-soft shrink-0">{formatDate(i.issueDate)}</span>
                  <span className="flex-1 whitespace-pre-wrap">{i.text}</span>
                  <button type="button" title="حذف" onClick={() => run(() => api.delete(`/parcel-calls/issues/${i.id}`))} className="text-danger"><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-line p-3">
            <h3 className="mb-2 font-bold text-navy">علت اشکال و مقصران</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-1.5">{Object.entries(CAUSES).map(([k, v]) => chk(v, info.causes.includes(k), () => setInfo({ ...info, causes: toggle(info.causes, k) })))}</div>
              <div className="space-y-1.5">
                <div className="text-sm font-semibold text-navy">مقصران</div>
                {Object.entries(BLAMES).map(([k, v]) => chk(v, info.blames.includes(k), () => setInfo({ ...info, blames: toggle(info.blames, k) })))}
              </div>
            </div>
            {["CARRIER", "UNLOADER"].map((role) => {
              const choices = data?.info.accounts?.[role] || [];
              if (!info.blames.includes(role) || choices.length < 2) return null;
              return <label key={role} className="label mt-3">
                حساب {BLAMES[role]}
                <select className={inp} value={info.damageAccounts[role] || ""} onChange={(e) => setInfo({ ...info, damageAccounts: { ...info.damageAccounts, [role]: e.target.value } })}>
                  <option value="">انتخاب حساب</option>
                  {choices.map((choice) => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
                </select>
              </label>;
            })}
            {Number(info.damageAmount) > 0 && info.blames.length > 1 && <p className="mt-2 text-xs text-ink-soft">مبلغ کل خسارت به نسبت مساوی بین مقصران تقسیم می‌شود.</p>}
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">مبلغ کل خسارت (ریال)
                <input className={`${inp} w-44`} inputMode="numeric" value={info.damageAmount} onChange={(e) => setInfo({ ...info, damageAmount: e.target.value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[^\d]/g, "") })} />
              </label>
              {chk("مشکل برطرف شده است", info.resolved, (v) => setInfo({ ...info, resolved: v }))}
              <button type="button" disabled={busy} onClick={saveInfo} className="btn-primary text-sm"><Save size={14} /> ذخیره</button>
            </div>
          </section>
          </>}
        </div>
      </div>
    </div>
  );
}
