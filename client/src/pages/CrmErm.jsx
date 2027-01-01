import { GoodsList } from "../components/GoodsDisplay";
import { returnLabel } from "../components/ReturnType";
import ShipmentFilters from "../components/ShipmentFilters";
import RecipientReminder from "../components/RecipientReminder";
import RecipientTickets from "../components/RecipientTickets";
import { Link, useSearchParams } from "react-router-dom";
import ProblemCases from "./ProblemCases";
import { usePettyCashPicker } from "../components/PettyCashPicker";
import { useCallback, useEffect, useRef, useState } from "react";
import { PhoneCall, Search, Loader2, Lock, ChevronRight, ChevronLeft, RotateCcw, MessageSquare, Save, Bell } from "lucide-react";
import Layout from "../components/Layout";
import JalaliDateInput from "../components/JalaliDateInput";
import { stepsOf } from "../utils/steps";
import { Cell, CompactCell } from "../components/DetailGrid";
import "../styles/compact-recipient.css";
import "../styles/crm-detail-panel.css";
import DeliveryProof from "../components/DeliveryProof";
import ReceiverPaymentConsent from "../components/ReceiverPaymentConsent";


import MoneyInput from "../components/MoneyInput";
import { useSort, SortTh } from "../components/SortHeader";
import WebRTCPhone from "../components/WebRTCPhone";
import ParcelCallsModal from "../components/ParcelCallsModal";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../stages";

// صفحه‌ی CRM / ERM (معادل فرم فاکس‌پرو): فیلترهای فشرده در یک خط؛ یک کلیک روی هر گیرنده، اطلاعاتش را همان‌جا زیر ردیف باز می‌کند (به اندازه‌ی خودش)؛ دو کلیک، پنجره‌ی تماس‌ها را باز می‌کند.
// تیک «ارسال / رسیده / تحویل» برای مرسوله‌هایی که از خود سایت ثبت شده‌اند، مرحله را جابه‌جا می‌کند؛
// مرسوله‌های فاکس‌پرو فعلاً مرحله را از فاکس‌پرو می‌گیرند و تیکشان قفل است (ادمین می‌تواند عمداً قفل را باز کند).
const EMPTY = { from: "", to: "", invoiceFrom: "", invoiceTo: "", receiptFrom: "", receiptTo: "", sender: "", receiver: "", city: "", carrier: "", phone: "", havale: "",
  sent: "", arrived: "", delivered: "", returnLoad: "", fromReceiver: "", payment: "" };
const TRI = [["", "همه"], ["1", "بله"], ["0", "خیر"]];
const inp = "input";

export default function CrmErm() {
  const phone = useRef(null);
  const { user } = useAuth();
  const [params] = useSearchParams();
  const focusId = Number(params.get("recipient")) || null;
  const showingProblems = params.get("tab") === "problems";
  const tabClass = (active) => `rounded-lg px-3 py-2 text-sm font-bold ${active ? "bg-navy text-white" : "text-navy hover:bg-accent-soft"}`;

  return (
    <Layout wide>
      <div className="mb-2 flex items-center justify-between">
        <h1 className="text-lg font-extrabold text-navy">CRM / ERM</h1>
        <WebRTCPhone key={user?.id} userId={user?.id} ref={phone} />
      </div>
      <nav aria-label="بخش‌های CRM / ERM" className="mb-3 flex flex-wrap gap-1 border-b border-line pb-2">
        <Link to="/crm" aria-current={!showingProblems ? "page" : undefined} className={tabClass(!showingProblems)}>پیگیری گیرنده‌ها</Link>
        <Link to="/crm?tab=problems" aria-current={showingProblems ? "page" : undefined} className={tabClass(showingProblems)}>امور مشکل‌داران</Link>
      </nav>
      {showingProblems ? <ProblemCases /> : <RecipientTracking onDial={n => phone.current?.dial(n)} key={focusId || "all"} focusId={focusId} />}
    </Layout>
  );
}

function RecipientTracking({ focusId, onDial }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [f, setF] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], total: 0, pageSize: 50 });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState(focusId);   // گیرنده‌ای که کشوی اطلاعاتش زیر ردیف باز است
  const [details, setDetails] = useState({});   // id -> جزئیات
  const [callsFor, setCallsFor] = useState(null);
  const [unlock, setUnlock] = useState(false);
  const sendSms = false; // تیک مراحل (ارسال/رسیده/تحویل) به صفحه‌ی انبار رفته؛ اینجا فقط «از گیرنده تحویل گرفته» می‌ماند و پیامک ندارد
  const [notice, setNotice] = useState(null); // { ok, text }
  const [resending, setResending] = useState(null);
  const clickTimer = useRef(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const { sorted: sortedRows, sort, onSort } = useSort(data.rows, CRM_GET);
  const load = useCallback(async (opts) => {
    if (!opts?.silent) setLoading(true); // بعد از ثبت تغییر (تیک/تاریخ/ذخیره) جدول بی‌رفرش و بدون پرش به‌روز می‌شود
    setErr("");
    try {
      const params = Object.fromEntries(Object.entries(applied).filter(([, v]) => v !== ""));
      const { data: d } = await api.get("/crm/parcels", { params: { ...params, ...(focusId ? { recipient: focusId } : {}), page, pageSize: 50 } });
      setData(d);
    } catch (e) { setErr(e.response?.data?.error || "بارگذاری نشد."); }
    finally { setLoading(false); }
  }, [applied, page, focusId]);
  useEffect(() => { load(); }, [load]);

  const loadDetail = useCallback(async (id) => {
    try { const { data: d } = await api.get(`/crm/parcels/${id}`); setDetails((m) => ({ ...m, [id]: d.parcel })); } catch { /* ignore */ }
  }, []);

  useEffect(() => { if (focusId) loadDetail(focusId); }, [focusId, loadDetail]);

  // یک کلیک = باز/بسته‌کردن کشو (با کمی تاخیر تا دو کلیک با یک کلیک قاطی نشود)؛ دو کلیک = پنجره‌ی تماس‌ها
  const rowClick = (id) => {
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      setOpenId((cur) => (cur === id ? null : id));
      loadDetail(id);
    }, 220);
  };
  const rowDouble = (id) => { clearTimeout(clickTimer.current); setCallsFor(id); };

  async function tick(row, patch) {
    setErr("");
    try {
      await api.put(`/crm/parcels/${row.id}/flags`, { ...patch, sendSms, allowFoxpro: unlock && isAdmin });
      await load({ silent: true });
      if (openId === row.id) await loadDetail(row.id);
    } catch (e) { if(patch.isTahvil!==undefined)throw e; setErr(e.response?.data?.error || "ثبت تیک انجام نشد."); }
  }

  async function resend(row) {
    if (!window.confirm(`پیامک مرحله‌ی «${row.stageLabel}» دوباره برای ${row.receiverName} (${row.phone || "بدون شماره"}) ارسال شود؟`)) return;
    setResending(row.id); setNotice(null);
    try {
      const { data } = await api.post(`/crm/parcels/${row.id}/resend-sms`);
      setNotice(data.sent ? { ok: true, text: `پیامک دوباره برای ${row.receiverName} ارسال شد.` } : { ok: false, text: data.error || "پیامک ارسال نشد." });
    } catch (e) { setNotice({ ok: false, text: e.response?.data?.error || "ارسال مجدد انجام نشد." }); }
    finally { setResending(null); }
  }

  const search = (e) => { e?.preventDefault(); setPage(1); setApplied(f); };
  const reset = () => { setF(EMPTY); setApplied(EMPTY); setPage(1); };
  const pages = Math.max(Math.ceil(data.total / data.pageSize), 1);

  // فیلدهای فشرده: عنوان داخل خودِ فیلد (placeholder) تا جا نگیرد
  const txt = (ph, key, w = "w-[92px]") => <input key={key} className={`input ${w}`} placeholder={ph} title={ph} value={f[key]} onChange={(e) => set(key, e.target.value)} />;
  const tri = (label, key) => (
    <select key={key} className="input w-auto" title={label} value={f[key]} onChange={(e) => key === "returnLoad" ? setF((current) => ({ ...current, returnLoad: e.target.value, fromReceiver: e.target.value === "1" ? current.fromReceiver : "" })) : set(key, e.target.value)}>
      <option value="">{label}: همه</option><option value="1">{label}: بله</option><option value="0">{label}: خیر</option>
    </select>
  );

  const th = "whitespace-nowrap px-1.5 py-1.5 text-right font-bold";
  const td = "px-1.5 py-1 whitespace-nowrap";

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy text-white"><PhoneCall size={16} /></div>
        <span className="text-[11px] text-ink-soft">یک کلیک روی ردیف: اطلاعات همان‌جا باز می‌شود • دو کلیک: تماس‌ها و اشکال</span>
        <span className="me-auto" />
        <span className="text-xs font-bold text-navy">{data.total} گیرنده</span>
      </div>

      {focusId && <Link className="mb-2 inline-block text-sm text-teal underline" to="/crm">بازگشت به همهٔ گیرنده‌ها</Link>}
      <form onSubmit={search} className="card compact mb-2 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">از<JalaliDateInput value={f.from} onChange={(v) => set("from", v)} /></div>
          <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">تا<JalaliDateInput value={f.to} onChange={(v) => set("to", v)} /></div>
          {txt("از فاکتور", "invoiceFrom", "w-[78px]")}{txt("تا فاکتور", "invoiceTo", "w-[78px]")}
          {txt("از رسید", "receiptFrom", "w-[78px]")}{txt("تا رسید", "receiptTo", "w-[78px]")}
          {txt("فرستنده", "sender")}{txt("گیرنده", "receiver")}{txt("شهر مقصد", "city", "w-[84px]")}
          {txt("باربری", "carrier", "w-[84px]")}{txt("تلفن", "phone", "w-[96px]")}{txt("ش حواله", "havale", "w-[84px]")}
          {tri("ارسال", "sent")}{tri("رسیده", "arrived")}{tri("تحویل", "delivered")}{tri("بار برگشتی", "returnLoad")}
          <select className="input w-auto" aria-label="تحویل از گیرنده" value={f.fromReceiver} onChange={(event) => {
            const value = event.target.value;
            setF((current) => ({ ...current, fromReceiver: value, returnLoad: value ? "1" : current.returnLoad }));
          }}>
            <option value="">تحویل از گیرنده: همه</option>
            <option value="1">بار برگشتی تحویل گرفته شد</option>
            <option value="0">از گیرنده تحویل نگرفتیم</option>
          </select>
          <select className="input w-auto" title="کرایه" value={f.payment} onChange={(e) => set("payment", e.target.value)}>
            <option value="">کرایه: همه</option><option value="PREPAID">پیش‌کرایه</option><option value="POSTPAID">پس‌کرایه</option>
          </select>
          <ShipmentFilters value={f} onChange={set} transportOnly />
          <button type="submit" className="btn-primary h-8 px-3 text-xs"><Search size={13} /> جستجو</button>
          <button type="button" onClick={reset} className="btn-ghost h-8 border border-line-strong px-2 text-xs" title="پاک کردن فیلترها"><RotateCcw size={13} /></button>
          {isAdmin && (
            <label className="flex items-center gap-1 text-[11px] text-danger" title="مرسوله‌های فاکس‌پرو فعلاً مرحله را از فاکس‌پرو می‌گیرند. با باز کردن قفل، تیک دستی ثبت می‌شود و همگام‌سازی بعدی آن را برنمی‌گرداند.">
              <input type="checkbox" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} /> باز کردن قفل فاکس‌پرو
            </label>
          )}
        </div>
      </form>

      {err && <div className="mb-2 rounded-lg bg-danger/10 p-2 text-sm text-danger">{err}</div>}
      {notice && <div className={`mb-2 rounded-lg p-2 text-sm ${notice.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{notice.text}</div>}

      <div className="card overflow-hidden">
        <div className="max-h-[calc(100vh-190px)] overflow-auto">
          <table className="w-full text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-accent-soft text-navy">
              <tr>{CRM_COLS.map(([h, id], k) => (id ? <SortTh key={k} id={id} sort={sort} onSort={onSort} className={th}>{h}</SortTh> : <th key={k} className={th}>{h}</th>))}</tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={CRM_COLS.length} className="py-6 text-center"><Loader2 className="mx-auto animate-spin" /></td></tr>}
              {!loading && sortedRows.map((r, i) => {
                const locked = r.fromFoxpro && !r.isReturnLoad && !(unlock && isAdmin);
                const open = openId === r.id;
                return [
                  <tr data-post={r.paymentMethod==="POSTPAID"} data-unloader={!!r.settleByUnloader} key={r.id} onClick={() => rowClick(r.id)} onDoubleClick={() => rowDouble(r.id)} title="یک کلیک: اطلاعات • دو کلیک: تماس‌ها"
                    className={`cursor-pointer border-t border-line-strong ${open ? "bg-gold-soft" : "hover:bg-accent-soft/60"}`}>
                    <td className={td}>{(page - 1) * data.pageSize + i + 1}</td>
                    <td className={`${td} max-w-[120px] truncate`} title={r.sender}>{r.sender}</td>
                    <td className={td} dir="ltr">{r.invoiceNumber}</td>
                    <td className={td} dir="ltr">{r.trackingCode}</td>
                    <td className={`${td} max-w-[150px] truncate font-semibold`} title={r.receiverName}>{r.receiverName}<span className="block">{r.paymentMethod==="POSTPAID"&&<small className="me-1 rounded bg-orange-100 px-1 text-orange-900">پس‌کرایه</small>}{r.settleByUnloader&&<small className="me-1 rounded bg-cyan-100 px-1 text-cyan-900">تسویه تخلیه</small>}</span>{r.isReturnLoad ? " · " + returnLabel(r) : ""}</td>
                    <td className={`${td} max-w-[220px] whitespace-normal`}>
                      <div className="font-semibold">{r.city}</div>
                    </td>
                    <td className={td}>{r.destinationHub}</td>
                    <td className={td} dir="ltr">{r.receiptNumber}</td>
                    <td className={td} dir="ltr">
                      {r.phone && <button type="button" title="تماس با گیرنده" aria-label={`تماس با ${r.phone}`}
                        className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-emerald-700 hover:underline"
                        onClick={e => { e.stopPropagation(); onDial(r.phone); }}
                        onDoubleClick={e => e.stopPropagation()}>
                        <PhoneCall size={14} />{r.phone}
                      </button>}
                    </td>
                    <td className={td}>{formatDate(r.orderDate)}</td>
                    <td className={td}><StepCell on={stepsOf(r).sent} date={r.dispatchDate} /></td>
                    <td className={td}><StepCell on={stepsOf(r).arrived} date={r.arrivedDate} /></td>
                    <td className={td}><StepCell on={stepsOf(r).delivered} date={r.actualDeliveryDate} /></td>
                    <td className={td}><span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-bold text-navy" title="مرحله از صفحه‌ی «انبار» تعیین می‌شود">{r.stageLabel}</span></td>
                    <td className={td}>
                      {locked && <Lock size={11} className="inline text-ink-soft" title="مرحله از فاکس‌پرو می‌آید" />}
                      {r.confirmedAt && <span className="ms-1 rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] text-success">تایید گیرنده</span>}
                    </td>
                  </tr>,
                  open && (
                    <tr key={`${r.id}-d`} className="border-t border-gold bg-gold-soft/40">
                      <td colSpan={CRM_COLS.length} className="p-0"><Drawer d={details[r.id]} row={r} locked={locked} onTick={(p) => tick(r, p)} onCalls={() => setCallsFor(r.id)} onResend={() => resend(r)} resending={resending === r.id} onConsentSaved={patch=>setDetails(current=>({...current,[r.id]:{...current[r.id],...patch}}))} onSaved={async () => { await load({ silent: true }); await loadDetail(r.id); }} /></td>
                    </tr>
                  ),
                ];
              })}
              {!loading && !data.rows.length && <tr><td colSpan={CRM_COLS.length} className="py-8 text-center text-ink-soft">گیرنده‌ای پیدا نشد.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-center gap-3 border-t border-line-strong p-1.5 text-xs">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="btn-ghost border border-line-strong px-2 py-0.5"><ChevronRight size={14} /></button>
          صفحه {page} از {pages}
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="btn-ghost border border-line-strong px-2 py-0.5"><ChevronLeft size={14} /></button>
        </div>
      </div>

      {callsFor && <ParcelCallsModal parcelId={callsFor} onClose={() => { const id = callsFor; setCallsFor(null); if (openId === id) loadDetail(id); load({ silent: true }); }} />}
    </>
  );
}

// «برچسب: مقدار» فشرده برای کشوی زیر ردیف؛ فقط وقتی مقدار دارد نمایش داده می‌شود.
const Chip = ({ label, children }) => (children === undefined || children === null || children === "" ? null : (
  <span className="inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md border border-line-strong bg-white px-1.5 py-0.5">
    <span className="text-[10.5px] text-ink-soft">{label}:</span><b className="font-semibold text-navy">{children}</b>
  </span>
));

// اگر تاریخ ثبت شده باشد تاریخ، وگرنه فقط تیک (✔) نشان داده می‌شود؛ انجام‌نشده = خط تیره.
const StepCell = ({ on, date }) => (on ? <span className="whitespace-nowrap text-[10.5px] font-bold text-success">✔{date ? ` ${formatDate(date)}` : ""}</span> : <span className="text-ink-soft">—</span>);
const CRM_COLS = [["#"], ["سفارش‌دهنده", "sender"], ["فاکتور", "invoice"], ["رهگیری", "track"], ["نام گیرنده", "name"], ["مقصد", "city"], ["مقصد باربری", "hub"], ["ش رسید باربری", "receipt"], ["تلفن", "phone"], ["تاریخ سفارش", "order"], ["ارسال", "send"], ["رسیده", "arrived"], ["تحویل", "tahvil"], ["مرحله", "stage"], [""]];
const CRM_GET = {
  sender: (r) => r.sender, invoice: (r) => r.invoiceNumber, track: (r) => r.trackingCode, name: (r) => r.receiverName, city: (r) => r.city, hub: (r) => r.destinationHub,
  receipt: (r) => r.receiptNumber, phone: (r) => r.phone, order: (r) => r.orderDate, send: (r) => (stepsOf(r).sent ? r.dispatchDate || "0001-01-02" : null),
  arrived: (r) => (stepsOf(r).arrived ? r.arrivedDate || "0001-01-02" : null), tahvil: (r) => (stepsOf(r).delivered ? r.actualDeliveryDate || "0001-01-02" : null), stage: (r) => r.stage,
};
// نوع کرایه و محل تحویل در یک فیلد جمع‌وجور: «پیش‌کرایه | باربری» (بدون برچسب «کرایه:» و «تحویل:»)
const PAY_DELIVERY = [
  ["PREPAID|AT_TERMINAL", "پیش‌کرایه · در باربری"], ["PREPAID|AT_ADDRESS", "پیش‌کرایه · در محل"],
  ["POSTPAID|AT_TERMINAL", "پس‌کرایه · در باربری"], ["POSTPAID|AT_ADDRESS", "پس‌کرایه · در محل"],
];
const draftOf = (d) => ({
  payDelivery: `${d.paymentMethod || "PREPAID"}|${d.deliveryMethod || "AT_TERMINAL"}`, outOfCity: d.outOfCity ? "1" : "0", outOfCityExtraFreightCost: d.outOfCityExtraFreightCost != null ? String(d.outOfCityExtraFreightCost) : "",
  waitingCost: d.waitingCost ?? "", waitingNote: d.waitingNote || "",
});

// وضعیت ارسال / رسیده / تحویل فقط نمایشی است؛ ثبتشان از صفحه‌ی «انبار» انجام می‌شود.
const StepChip = ({ label, on, date }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10.5px] ${on ? "border-success/40 bg-success/10 text-success" : "border-line-strong bg-white text-ink-soft"}`} title="فقط نمایش؛ ثبت از صفحه‌ی انبار">
    {on ? "✔" : "○"} {label}{on && date ? ` ${formatDate(date)}` : ""}
  </span>
);

// رسیدن به مقصد / تحویل به گیرنده: از همین‌جا تیک و تاریخ ثبت می‌شود (ارسال از صفحه‌ی انبار).
function StepEdit({ label, on, date, onChange }) {
  const iso = (v) => (v ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(v)) : "");
  return (
    <span className={`crm-step-edit w-full rounded-md border px-1.5 py-0.5 text-[10.5px] ${on ? "border-success/40 bg-success/10" : "border-line-strong bg-white"}`}>
      <label className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-navy">
        <input type="checkbox" className="h-3.5 w-3.5" checked={Boolean(on)} onChange={(e) => onChange(e.target.checked)} /> {label || (on ? "ثبت شد" : "ثبت نشده")}
      </label>
      {on && <JalaliDateInput value={iso(date)} onChange={(v) => v && onChange(true, v)} />}
    </span>
  );
}

// Each section is a named, same-width card. Keep all controls mounted inline in
// the expanded row (including delivery proof and reminder) rather than hiding them.
function CrmDetailSection({ title, children }) {
  return (
    <section className="crm-detail-section" aria-label={title}>
      <div className="crm-detail-section-body">{children}</div>
    </section>
  );
}

// کشوی اطلاعات زیر هر ردیف: فیلدهای ویرایش‌شدنی و وضعیت‌ها به صورت کارت‌های هم‌تراز.
function Drawer({ d, row, locked, onTick, onCalls, onResend, resending, onSaved, onConsentSaved }) {
  const { pick, picker } = usePettyCashPicker();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  // A saved consent patch must not discard unsaved expense edits.
  const previousDetail = useRef(null);
  useEffect(() => {
    if (!d) return;
    const old = previousDetail.current;
    previousDetail.current = d;
    const consentFields = new Set(["receiverConsentedDeliveryFee","receiverConsentedUnloadingFee"]);
    const onlyConsentChanged = old && [...new Set([...Object.keys(old),...Object.keys(d)])]
      .every(key => consentFields.has(key) || Object.is(old[key],d[key]));
    if (!onlyConsentChanged) setDraft(draftOf(d));
  }, [d]);
  if (!d || !draft) return <div className="py-2 text-center"><Loader2 size={16} className="mx-auto animate-spin" /></div>;

  const orig = draftOf(d);
  const changed = Object.keys(draft).filter((k) => draft[k] !== orig[k]);
  const set = (k, v) => { setDraft((x) => ({ ...x, [k]: v })); setMsg(null); };


  async function save(e) {
    e?.preventDefault();
    if (!changed.length) return;
    setSaving(true); setMsg(null);
    try {
      const body = {};
      for (const k of changed) {
        if (k === "outOfCity") body[k] = draft[k] === "1";
        else body[k] = draft[k];
      }
      const pettyCashAccountId = await pick(orig, body);
      if (pettyCashAccountId === undefined) return;
      await api.put(`/crm/parcels/${row.id}/info`, { ...body, pettyCashAccountId });
      await onSaved?.();
      setMsg({ ok: true, text: "ذخیره شد." });
    } catch (er) { setMsg({ ok: false, text: er.response?.data?.error || "ذخیره نشد." }); }
    finally { setSaving(false); }
  }

  const ti = (k, ltr = false) => (
    <input className={`input h-8 w-full ${changed.includes(k) ? "ring-1 ring-gold" : ""}`} dir={ltr ? "ltr" : undefined} value={draft[k]} onChange={(e) => set(k, e.target.value)} />
  );
  const iso = (v) => (v ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(v)) : "");

  return (
    <form onSubmit={save} className="recipient-details crm-detail-panel">
      <div className="crm-detail-grid" role="region" aria-label="جزئیات گیرنده">
        <CrmDetailSection title="وضعیت مرسوله">
          <Cell label="پیگیری گیرنده"><RecipientTickets parcelId={row.id} /></Cell>
          {row.isReturnLoad && <Cell label="تحویل از گیرنده">
            <label className="inline-flex items-center gap-1">
              <input type="checkbox" className="h-3.5 w-3.5" checked={Boolean(row.receivedFromReceiver)} disabled={row.isSend&&row.receivedFromReceiver}
                onChange={(event) => onTick({ receivedFromReceiver: event.target.checked })} /> بار برگشتی تحویل گرفته شد
            </label>
          </Cell>}
          <Cell label="ارسال"><StepCell on={stepsOf(row).sent} date={row.dispatchDate} /></Cell>
          <Cell label="رسیده به مقصد" tone={stepsOf(row).arrived ? "bg-success/5" : ""}>
            <StepEdit label="" on={stepsOf(row).arrived} date={row.arrivedDate} onChange={(on, dt) => onTick({ arrivedAtDestination: on, ...(dt ? { arrivedDate: dt } : {}) })} />
          </Cell>
          <Cell label={row.isReturnLoad ? "تحویل به فرستنده" : "تحویل به گیرنده"} tone={stepsOf(row).delivered ? "bg-success/5" : ""}>
            <DeliveryProof key={row.id} row={row} detail={d} onTick={onTick}/>
          </Cell>
        </CrmDetailSection>
        <CrmDetailSection title="فرستنده و موعد تحویل">
          <CompactCell label="توضیح فرستنده">{d.senderNote}</CompactCell>
          <CompactCell label="آدرس فرستنده">{d.senderAddress}</CompactCell>
          <CompactCell label="موعود تحویل">{d.promisedDeliveryDate ? formatDate(d.promisedDeliveryDate) : null}</CompactCell>
          <CompactCell label="توضیح موعود">{d.promisedDeliveryNote}</CompactCell>
        </CrmDetailSection>
        <CrmDetailSection title="کالا و اطلاعات ارسال">
          <CompactCell label="کالا"><GoodsList parcel={d} quantity/></CompactCell>
          <CompactCell label="ش حواله"><span dir="ltr">{d.havaleNumber}</span></CompactCell>
          <CompactCell label="کرایه و تحویل">{(PAY_DELIVERY.find(([v]) => v === draft.payDelivery) || [])[1]}</CompactCell>
          <CompactCell label="آدرس دقیق">{row.exactAddress}</CompactCell>
          <CompactCell label="توضیحات رسید">{d.receiptNote}</CompactCell>
        </CrmDetailSection>
        <CrmDetailSection title="تخلیه بار">
          <CompactCell label="شماره تخلیه بار (تهران)">{d.tehranContact||d.tehranAgentPhone}</CompactCell><CompactCell label="متصدی تخلیه بار">{d.operatorContact}</CompactCell>
          <CompactCell label="آدرس تخلیه بار">{d.unloadAddress}</CompactCell>
          <CompactCell label="توضیح تخلیه بار">{d.unloadNote}</CompactCell>
        </CrmDetailSection>
        <CrmDetailSection title="هزینه و کرایه">
          {d.paymentMethod==="POSTPAID"&&<CompactCell label="مبلغ وصول پس‌کرایه (ریال)">{d.postDue==null?"نامشخص":Number(d.postDue).toLocaleString("en-US")}</CompactCell>}
          <Cell label="خارج شهر">
            <select className={`input h-8 w-full ${changed.includes("outOfCity") ? "ring-1 ring-gold" : ""}`} value={draft.outOfCity} onChange={(e) => set("outOfCity", e.target.value)}>
              <option value="0">خیر</option><option value="1">بله</option>
            </select>
          </Cell>
          <Cell label="اضافه خارج از شهر (ریال)">
            {draft.outOfCity === "1"
              ? <MoneyInput className={`input h-8 w-full ${changed.includes("outOfCityExtraFreightCost") ? "ring-1 ring-gold" : ""}`} value={draft.outOfCityExtraFreightCost} onChange={(e) => set("outOfCityExtraFreightCost", e.target.value)} />
              : ""}
          </Cell>
          <Cell label="هزینه معطلی (ریال)">
            <MoneyInput className="input h-8 w-full" value={draft.waitingCost} onChange={(e) => set("waitingCost", e.target.value)} />
          </Cell>
          <Cell label="توضیح معطلی">{ti("waitingNote")}</Cell>
          <ReceiverPaymentConsent key={row.id} detail={{...d,id:row.id}} onSaved={onConsentSaved}/>
        </CrmDetailSection>
      </div>

      <section className="crm-reminder-strip arrival-reminder-strip" aria-label="یادآوری">
        <header><Bell size={17} aria-hidden="true" /><h3>یادآوری</h3></header>
        <RecipientReminder key={row.id} parcelId={row.id} />
      </section>
      <div className="recipient-actions">
        <button type="submit" disabled={!changed.length || saving} className="btn-primary h-8 px-3 text-xs disabled:opacity-40">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} ذخیره{changed.length ? ` (${changed.length})` : ""}
        </button>
        {changed.length > 0 && <button type="button" onClick={() => setDraft(orig)} className="btn-ghost h-8 border border-line-strong px-2 text-xs">انصراف</button>}
        {msg && <span className={`text-[11px] font-bold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
        <span className="me-auto" />
        <button type="button" onClick={onResend} disabled={resending} className="inline-flex h-7 items-center gap-1 rounded-lg border border-navy bg-white px-2 text-[11px] font-bold text-navy hover:bg-accent-soft disabled:opacity-50">
          {resending ? <Loader2 size={12} className="animate-spin" /> : <MessageSquare size={12} />} ارسال مجدد پیامک
        </button>
        <button type="button" onClick={onCalls} className="btn-primary h-7 px-2 text-[11px]"><PhoneCall size={12} /> تماس‌ها ({d.callsCount}){d.issuesCount ? ` · ${d.issuesCount} اشکال` : ""}</button>
      </div>
      {row.fromFoxpro && <div className="crm-detail-footnote flex items-start gap-1.5 text-[11px] text-amber-800"><Lock size={12} className="shrink-0 mt-0.5" /> این گیرنده از فاکتور فاکس‌پرو می‌آید؛ تغییرها در سایت ذخیره می‌شود ولی همگام‌سازی بعدی ممکن است مقدارهایی را که فاکس‌پرو دارد برگرداند. ارسال و توضیحات از صفحه‌ی «انبار» و ماشین از «ثبت فاکتور» ثبت می‌شود.</div>}
      {picker}
    </form>
  );
}
