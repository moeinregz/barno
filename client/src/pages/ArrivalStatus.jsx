import DeliveryProof from "../components/DeliveryProof";
import { returnLabel } from "../components/ReturnType";
import ShipmentFilters from "../components/ShipmentFilters";
import RecipientReminder from "../components/RecipientReminder";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import MoneyInput from "../components/MoneyInput";
import { usePettyCashPicker } from "../components/PettyCashPicker";
import { stepsOf } from "../utils/steps";
import { Cell } from "../components/DetailGrid";
import "../styles/arrival-details.css";
import { useSort, SortTh } from "../components/SortHeader";
import { useCallback, useEffect, useRef, useState } from "react";
import { PackageCheck, Search, Loader2, Lock, ChevronRight, ChevronLeft, ChevronDown, RotateCcw, PhoneCall, AlertTriangle, CheckCheck, Undo2, Bell, ClipboardList, Package, Warehouse, Wallet, Truck, Calculator, UserRound, Save } from "lucide-react";
import Layout from "../components/Layout";
import JalaliDateInput from "../components/JalaliDateInput";
import ParcelCallsModal from "../components/ParcelCallsModal";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../stages";

// «وضعیت رسیدن محموله به مقصد» (معادل فرم فاکس‌پرو): گیرنده‌هایی که ارسال شده‌اند و هنوز به مقصد نرسیده‌اند،
// با «روز از ارسال» و هشدار تاخیر نسبت به «حداکثر زمان رسیدن» شهر (اطلاعات پایه ← شهرها).
// تیک «مقصد» (تکی یا گروهی) همان منطق CRM/ERM را دارد؛ مرسوله‌های فاکس‌پرو قفل‌اند مگر ادمین قفل را باز کند.
const BASE = { from: "", to: "", invoiceFrom: "", invoiceTo: "", sender: "", receiver: "", city: "", carrier: "", bijak: "", search: "",
  sent: "1", arrived: "", delivered: "", hasIssue: "", issueResolved: "", payment: "", late: "", sort: "latest" };
const TABS = [
  {key:"issues",label:"امور مشکلات مقصد",patch:{sent:"",arrived:"",delivered:"",late:""}},
  { key:"returnPickup",label:"تحویل گرفتن برگشتی",patch:{sent:"0",arrived:"",delivered:"",late:""} },
  { key: "waiting", label: "منتظر رسیدن", patch: { sent: "1", arrived: "0", delivered: "", late: "" } },
  { key: "late", label: "تاخیر دارند", patch: { sent: "1", arrived: "0", delivered: "", late: "1" } },
  { key: "arrived", label: "رسیده، تحویل نشده", patch: { sent: "", arrived: "1", delivered: "0", late: "" } },
  { key: "delivered", label: "تحویل شده", patch: { sent: "", arrived: "", delivered: "1", late: "" } },
  { key: "sent", label: "همه‌ی ارسال‌شده‌ها", patch: { sent: "1", arrived: "", delivered: "", late: "" } },
];
const money = (value) => value == null ? null : `${value.toLocaleString("fa-IR")} ریال`;
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());
const Chip = ({ label, children }) => (children === undefined || children === null || children === "" ? null : (
  <span className="inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md border border-line-strong bg-white px-1.5 py-0.5">
    <span className="text-[10.5px] text-ink-soft">{label}:</span><b className="font-semibold text-navy">{children}</b>
  </span>
));

function ArrivalDetailColumn({ title, icon: Icon, children }) {
  return <section className="recipient-column arrival-detail-column" aria-label={title}>
    <header className="arrival-column-heading"><Icon aria-hidden="true" size={14} /><h3>{title}</h3></header>
    <div className="arrival-column-content">{children}</div>
  </section>;
}

function ArrivalCostEditor({ detail, isAdmin, onSaved, actions, children }) {
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const { pick, picker } = usePettyCashPicker();

  const value = (key) => draft[key] ?? detail[key] ?? (key === "unloadPercent" ? detail.defaultUnloadPercent : null) ?? "";
  const number = (key) => Number(value(key)) || 0;
  const baseFreight = number("declaredCarrierFreightCost") || 0;
  const unloadFee = value("unloadPercent") === "" ? "" : Math.round(number("unloadPercent") * baseFreight / 100);
  const total = Number(unloadFee) + number("unloadCarryToSite");
  const normalized = (key) => {
    if (key === "waitingNote") return draft[key].trim() || null;
    const amount = draft[key] ?? (key === "unloadPercent" ? detail.defaultUnloadPercent : "");
    return amount === "" ? null : Number(amount);
  };
  const pendingCosts = isAdmin && detail.unloadPercent == null && detail.defaultUnloadPercent != null ? { unloadPercent: String(detail.defaultUnloadPercent), ...draft } : draft;
  const changed = Object.keys(pendingCosts).filter((key) => {
    const previous = detail[key] ?? null;
    return normalized(key) !== previous;
  });

  function change(key, next) {
    setDraft((current) => ({ ...current, [key]: next }));
    setMessage(null);
  }

  function field(key, label, { editable = isAdmin, inputValue = value(key), onChange = (next) => change(key, next) } = {}) {
    return <Cell label={key === "unloadPercent" ? label : `${label} (ریال)`}>
      {editable
        ? <MoneyInput className="input h-8 w-full" aria-label={label} value={inputValue} disabled={saving} onChange={(event) => onChange(event.target.value)} />
        : <div className="input">{key === "unloadPercent" && inputValue !== "" ? `${inputValue}٪` : money(inputValue === "" ? null : inputValue)}</div>}
    </Cell>;
  }

  async function save(event) {
    event.preventDefault();
    if (saving || !changed.length) return;
    if (changed.includes("ambassadorCost") && event.currentTarget.querySelector("[data-ambassador-dirty]")) {
      setMessage({ text: "اول نام و توضیح سفیر را ذخیره کنید.", ok: false });
      return;
    }
    const body = Object.fromEntries(changed.map((key) => [key, normalized(key)]));
    if (changed.some((key) => {
      if (key === "waitingNote") return false;
      const amount = body[key];
      return amount !== null && (key === "unloadPercent"
        ? !Number.isFinite(amount) || amount < 0 || amount > 100
        : !Number.isSafeInteger(amount) || amount < 0);
    })) {
      setMessage({ text: "مبلغ را به ریال و درصد را بین صفر و صد وارد کنید.", ok: false });
      return;
    }
    setSaving(true); setMessage(null);
    try {
      const costs = { ...body, ...((changed.includes("unloadPercent")||changed.includes("declaredCarrierFreightCost")) ? { unloadFee: Number(unloadFee) } : {}) };
      const pettyCashAccountId = await pick(detail, costs, { required: true });
      if (pettyCashAccountId === undefined) return;
      const { data } = await api.put(`/crm/parcels/${detail.id}/arrival-expense`, { ...body, pettyCashAccountId });
      onSaved(data);
      setDraft({});
      setMessage({ text: "هزینه‌ها ذخیره شدند.", ok: true });
    } catch (error) {
      setMessage({ text: error.response?.data?.error || "هزینه‌ها ذخیره نشدند.", ok: false });
    } finally { setSaving(false); }
  }

  return <form className="recipient-details arrival-details" onSubmit={save}>
    {children({
      field,
      notesField: <Cell label="توضیح هزینه‌ها">
        <textarea className="input w-full" aria-label="توضیح هزینه‌ها" rows={2} maxLength={5000} value={value("waitingNote")} disabled={saving}
          onChange={(event) => change("waitingNote", event.target.value)} />
      </Cell>,
      unloadFeeField: field("unloadFee", "هزینه تخلیه بار", {
        editable: isAdmin && baseFreight > 0, inputValue: unloadFee,
        onChange: (next) => change("unloadPercent", next === "" ? "" : String(Number(next) * 100 / baseFreight)),
      }),
      total,
    })}
    <div className="arrival-action-bar">
      <div className="arrival-action-buttons">{actions}</div>
      <div className="arrival-action-buttons arrival-save-actions">
        {message && <span role={message.ok ? "status" : "alert"} className={message.ok ? "text-success" : "text-danger"}>{message.text}</span>}
        <button type="submit" className="btn-primary h-9 px-4 text-xs" disabled={saving || !changed.length}><Save size={15} />ذخیره هزینه‌ها</button>
      </div>
    </div>
    {picker}
  </form>;
}

function IssueSummary({ notes, offset }) {
  const [open, setOpen] = useState(false);
  const full = (notes || []).join(" • ");
  const middle = Math.ceil(full.length / 2);
  const split = full.length <= 42 ? full.length :
    (full.lastIndexOf(" ", middle) > middle / 2 ? full.lastIndexOf(" ", middle) : middle);
  const text = (offset ? full.slice(split) : full.slice(0, split)).trim();
  if (!text && offset) return null;
  return <Cell label={offset ? "توضیحات ایرادات (ادامه)" : "توضیحات ایرادات"} tone={text ? "bg-danger-soft" : ""}>
    {text ? <button type="button" className="line-clamp-2 w-full text-right text-danger" title={full}
      onClick={() => setOpen(true)}>{text}</button> : "—"}
    {open && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setOpen(false)}>
      <section role="dialog" aria-label="توضیحات ایرادات" className="card max-h-[75vh] w-full max-w-lg overflow-auto p-4" onClick={e => e.stopPropagation()}>
        <button type="button" className="btn-ghost float-left" onClick={() => setOpen(false)}>بستن</button>
        <h3 className="mb-4 font-bold">توضیحات ایرادات</h3>
        {notes.map((note, i) => <p key={i} className="whitespace-pre-wrap break-words border-t border-line py-2">{note}</p>)}
      </section>
    </div>}
  </Cell>;
}

function ArrivalNoteFields({ detail, keys, onSaved, children }) {
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [people, setPeople] = useState([]);
  useEffect(() => {
    api.get("/crm/ambassadors", { params: { parcelId: detail.id } }).then(({ data }) => setPeople(data.rows))
      .catch(() => setMessage("فهرست سفیران بارگذاری نشد."));
  }, [detail.id]);
  const changed = keys.some(([key]) => values[key] !== undefined && values[key] !== (detail[key] || ""));
  async function saveNotes() {
    setSaving(true); setMessage("");
    try {
      const payload = Object.fromEntries(keys.map(([key]) => [key, values[key] ?? detail[key] ?? ""]));
      const { data } = await api.put(`/crm/parcels/${detail.id}/arrival-notes`, payload);
      onSaved(data);
      api.get("/crm/ambassadors", { params: { parcelId: detail.id } }).then(({ data }) => setPeople(data.rows)).catch(() => {});
      setValues({});
      setMessage("ثبت شد.");
    } catch (error) { setMessage(error.response?.data?.error || "ثبت انجام نشد."); }
    finally { setSaving(false); }
  }
  return <>
    {keys.map(([key, label]) => <Cell key={key} label={label}>
      {key === "ambassador"
        ? <div className="flex items-center gap-1">
            <input className="input min-w-0 flex-1" aria-label={label} maxLength={191} value={values[key] ?? detail[key] ?? ""}
              onChange={e => setValues({ ...values, ambassador: e.target.value })} />
            <label className="relative grid h-7 w-7 shrink-0 place-items-center rounded border border-line bg-accent-soft focus-within:ring-2">
              <ChevronDown size={16} />
              <select aria-label="انتخاب سفیر ثبت‌شده" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value=""
                onChange={e => {
                  const person = people.find(p => p.id === Number(e.target.value));
                  if (person) setValues({ ambassador: person.name, ambassadorNote: person.notes || "" });
                }}>
                <option value="" disabled>{people.length ? "انتخاب سفیر" : "سفیری برای این شهر ثبت نشده"}</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
        : <textarea className="input w-full" aria-label={label} maxLength={5000} rows={2} value={values[key] ?? detail[key] ?? ""} onChange={(e) => setValues((draft) => ({ ...draft, [key]: e.target.value }))} />}
    </Cell>)}
    {children}
    <div className="arrival-ambassador-actions">
      <button data-ambassador-dirty={changed ? "true" : undefined} className="btn-ghost h-8 w-full px-2 text-xs" type="button" disabled={!changed || saving} onClick={saveNotes}><Save size={13} /> ذخیره سفیر</button>
      {message && <small role="status">{message}</small>}
    </div>
  </>;
}

export default function ArrivalStatus() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [tab, setTab] = useState("sent");
  const [f, setF] = useState(BASE);
  const [applied, setApplied] = useState(BASE);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], total: 0, pageSize: 50, summary: null });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [markDate, setMarkDate] = useState(todayIso());
  const [sendSms, setSendSms] = useState(true);
  const [unlock, setUnlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [details, setDetails] = useState({});
  const [callsFor, setCallsFor] = useState(null);
  const clickTimer = useRef(null);
  const openRow = useRef(null);
  const focusedRow = useRef(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const load = useCallback(async (opts) => {
    if (!opts?.silent) setLoading(true); // بعد از ثبت تغییر، بی‌رفرش به‌روز می‌شود
    setErr("");
    try {
      const params = Object.fromEntries(Object.entries(applied).filter(([, v]) => v !== ""));
      const { data: d } = await api.get("/arrivals", { params: { ...params,arrivalIssues:tab==="issues"?"1":undefined,...(tab==="returnPickup"?{returnLoad:"1"}:{}), page, pageSize: 50 } });
      setData(d);
    } catch (e) { setErr(e.response?.data?.error || "بارگذاری نشد."); }
    finally { setLoading(false); }
  }, [applied, page,tab]);
  useEffect(() => { load(); }, [load]);

  const pickTab = (t) => { setTab(t.key); const n = { ...f, ...t.patch }; setF(n); setApplied(n); setPage(1); setSel(new Set()); };
  const search = (e) => { e?.preventDefault(); setPage(1); setApplied(f); setSel(new Set()); };
  const reset = () => { const n = { ...BASE }; setTab("sent"); setF(n); setApplied(n); setPage(1); setSel(new Set()); };

  const loadDetail = useCallback(async (id) => {
    try { const { data: d } = await api.get(`/crm/parcels/${id}`); setDetails((m) => ({ ...m, [id]: d.parcel })); } catch { /* ignore */ }
  }, []);
  const rowClick = (row) => {
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      focusedRow.current = row;
      setOpenId((current) => current === row.id ? null : row.id);
      loadDetail(row.id);
    }, 220);
  };
  useEffect(() => {
    const element = openRow.current;
    if (openId && element && element.getBoundingClientRect().bottom > window.innerHeight) {
      element.scrollIntoView({ block: element.offsetHeight > window.innerHeight ? "start" : "end", inline: "nearest", behavior: "smooth" });
    }
  }, [openId, Boolean(details[openId])]);
  const rowDouble = (id) => { clearTimeout(clickTimer.current); setCallsFor(id); };

  const ARR_COLS = [["#"], ["فاکتور / فرستنده", "invoice"], ["گیرنده", "name"], ["شماره گیرنده", "phone"],
    ["شهر مقصد گیرنده", "city"], ["مقصد باربری", "hub"], ["باربری", "carrier"], ["رسید/بیجک", "receipt"],
    ["تاریخ ارسال", "send"], ["روز از ارسال", "days"], ["مرحله", "stage"], ["تاریخ موعود", "promised"],
    ["پیگیری گیرنده"], ["ایراد", "issue"], [""]];
  const { sorted: rows, sort, onSort } = useSort(data.rows, {
    invoice: r => r.invoiceNumber, name: r => r.receiverName, phone: r => r.phone, city: r => r.city,
    hub: r => r.destinationHub, carrier: r => r.carrierName, receipt: r => r.bijakNumber || r.receiptNumber,
    send: r => r.isSend ? r.dispatchDate : null, days: r => r.waiting ? r.daysSinceDispatch : null,
    stage: r => r.stage, promised: r => r.promisedDeliveryDate, issue: r => Number(r.hasIssue),
  });
  const visibleRows = openId && !rows.some((row) => row.id === openId) && focusedRow.current?.id === openId ? [...rows, { ...focusedRow.current, ...details[openId] }] : rows;
  const ids = visibleRows.map(r => r.id).join(",");
  const [tickets, setTickets] = useState({});
  const ticketRequest = useRef(null);
  const refreshTickets = useCallback(async () => {
    ticketRequest.current?.abort();
    if (!ids) return;
    const controller = new AbortController();
    ticketRequest.current = controller;
    try {
      const { data } = await api.get("/tickets", { params: { summaryIds: ids }, signal: controller.signal });
      if (!controller.signal.aborted) setTickets(data.summary || {});
    } catch { if (!controller.signal.aborted) setTickets(null); }
  }, [ids]);
  useEffect(() => {
    refreshTickets();
    return () => ticketRequest.current?.abort();
  }, [refreshTickets]);
  useLiveRefresh(["tickets"], refreshTickets);
  const allOnPage = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggleAll = () => setSel((s) => { const n = new Set(s); if (allOnPage) rows.forEach((r) => n.delete(r.id)); else rows.forEach((r) => n.add(r.id)); return n; });
  const toggleOne = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  function tickOne(r, arrived, date) {
    return tickFlags(r,{arrivedAtDestination:arrived,arrivedDate:arrived?(date||markDate):undefined});
  }
  async function arrivalProblem(r){
    try{
      await api.put("/operations/parcels/"+r.id+"/arrival-issue",{resolved:!!r.arrivalIssue});
      setNotice({ok:true,text:r.arrivalIssue?"مشکل حل شد":"در امور مشکلات مقصد ثبت شد"});
      await load({silent:true});
    }catch(e){setErr(e.response?.data?.error||"خطای ثبت مشکل")}
  }
  async function tickFlags(r, patch) {
    setErr(""); setNotice(null);
    try {
      const { data: updated } = await api.put(`/crm/parcels/${r.id}/flags`, { ...patch, sendSms, allowFoxpro: unlock && isAdmin });
      if (openId === r.id) focusedRow.current = { ...r, ...updated.row };
      await load({ silent: true });
      if (openId === r.id) {
        await loadDetail(r.id);
      }
    } catch (e) { if(patch.isTahvil!==undefined)throw e; setErr(e.response?.data?.error || "ثبت تیک انجام نشد."); }
  }

  async function bulk(arrived) {
    if (!sel.size) return;
    const txt = arrived ? `رسیدن ${sel.size} گیرنده به مقصد (تاریخ ${formatDate(markDate)}) ثبت شود؟${sendSms ? " پیامک مرحله برای گیرنده‌ها ارسال می‌شود." : ""}` : `تیک رسیدن ${sel.size} گیرنده برداشته شود؟`;
    if (!window.confirm(txt)) return;
    setBusy(true); setErr(""); setNotice(null);
    try {
      const { data: r } = await api.post("/arrivals/mark", { ids: Array.from(sel), arrived, arrivedDate: arrived ? markDate : undefined, sendSms, allowFoxpro: unlock && isAdmin });
      setNotice({ ok: r.failed === 0 && r.locked === 0, text: `${r.done} گیرنده ثبت شد${r.locked ? `، ${r.locked} مورد از فاکس‌پرو قفل است` : ""}${r.failed ? `، ${r.failed} مورد ناموفق` : ""}.` });
      setSel(new Set());
      await load({ silent: true });
      if (openId && sel.has(openId)) await loadDetail(openId);
    } catch (e) { setErr(e.response?.data?.error || "ثبت گروهی انجام نشد."); }
    finally { setBusy(false); }
  }

  const pages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const sm = data.summary;
  const txt = (ph, key, w = "w-[92px]") => <input className={`input ${w}`} placeholder={ph} title={ph} value={f[key]} onChange={(e) => set(key, e.target.value)} />;
  const th = "whitespace-nowrap px-2 py-3 text-right text-xs font-bold";
  const td = "whitespace-nowrap px-2 py-2.5 align-middle";
  const cols = ARR_COLS.length + 1;

  return (
    <Layout wide>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy text-white"><PackageCheck size={16} /></div>
        <h1 className="text-lg font-extrabold text-navy">وضعیت رسیدن محموله به مقصد</h1>
        <span className="text-[11px] text-ink-soft">یک کلیک روی ردیف: اطلاعات • دو کلیک: تماس‌ها</span>
        <span className="me-auto" />
        {sm && (
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            <span className="rounded-lg border border-line-strong bg-white px-2 py-1">ارسال‌شده <b className="text-navy">{sm.sent}</b></span>
            <span className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1">منتظر رسیدن <b className="text-amber-800">{sm.waiting}</b></span>
            <span className="rounded-lg border border-danger/40 bg-danger/10 px-2 py-1">تاخیردار <b className="text-danger">{sm.late}</b></span>
            <span className="rounded-lg border border-line-strong bg-white px-2 py-1">رسیده <b className="text-navy">{sm.arrived}</b></span>
            <span className="rounded-lg border border-line-strong bg-white px-2 py-1">تحویل‌شده <b className="text-navy">{sm.delivered}</b></span>
          </div>
        )}
      </div>

      <div className="mb-2 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => pickTab(t)}
            className={`rounded-full border px-3 py-1 text-xs font-bold ${tab === t.key ? "border-navy bg-navy text-white" : "border-line-strong bg-white text-navy hover:bg-accent-soft"}`}>{t.label}</button>
        ))}
      </div>

      <form onSubmit={search} className="card compact mb-2 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">از<JalaliDateInput value={f.from} onChange={(v) => set("from", v)} /></div>
          <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">تا<JalaliDateInput value={f.to} onChange={(v) => set("to", v)} /></div>
          {txt("از فاکتور", "invoiceFrom", "w-[78px]")}{txt("تا فاکتور", "invoiceTo", "w-[78px]")}
          {txt("فرستنده", "sender")}{txt("گیرنده", "receiver")}{txt("شهر مقصد", "city", "w-[96px]")}{txt("باربری", "carrier", "w-[84px]")}{txt("رسید باربری / بیجک", "bijak", "w-[120px]")}
          <ShipmentFilters value={f} onChange={set} omit={["from", "to", "invoiceFrom", "invoiceTo", "sender", "receiver", "city", "carrier", "payment"]} />
          <select className="input w-auto" title="ایراد" value={f.hasIssue} onChange={(e) => set("hasIssue", e.target.value)}>
            <option value="">ایراد: همه</option><option value="1">ایراددار</option><option value="0">بدون ایراد</option>
          </select>
          <select className="input w-auto" title="ایراد برطرف" value={f.issueResolved} onChange={(e) => set("issueResolved", e.target.value)}>
            <option value="">برطرف: همه</option><option value="1">ایراد برطرف شده</option><option value="0">ایراد برطرف نشده</option>
          </select>
          <select className="input w-auto" title="کرایه" value={f.payment} onChange={(e) => set("payment", e.target.value)}>
            <option value="">کرایه: همه</option><option value="PREPAID">پیش‌کرایه</option><option value="POSTPAID">پس‌کرایه</option>
          </select>
          <select className="input w-auto" title="مرتب‌سازی" value={f.sort} onChange={(e) => set("sort", e.target.value)}>
            <option value="oldest">قدیمی‌ترین ارسال اول</option><option value="latest">جدیدترین ارسال اول</option>
          </select>
          <button type="submit" className="btn-primary h-8 px-3 text-xs"><Search size={13} /> جستجو</button>
          <button type="button" onClick={reset} className="btn-ghost h-8 border border-line-strong px-2 text-xs" title="پاک کردن فیلترها"><RotateCcw size={13} /></button>
          {isAdmin && (
            <label className="flex items-center gap-1 text-[11px] text-danger" title="مرسوله‌های فاکس‌پرو مرحله را از فاکس‌پرو می‌گیرند؛ با باز کردن قفل، تیک دستی روی آن‌ها هم ثبت می‌شود.">
              <input type="checkbox" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} /> باز کردن قفل فاکس‌پرو
            </label>
          )}
        </div>
      </form>

      <div className="card compact mb-2 flex flex-wrap items-center gap-2 p-2 text-xs">
        <b className="text-navy">{sel.size ? `${sel.size} گیرنده انتخاب شده` : "برای ثبت گروهی، ردیف‌ها را تیک بزنید"}</b>
        <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">تاریخ رسیدن<JalaliDateInput value={markDate} onChange={setMarkDate} /></div>
        <label className="flex items-center gap-1 text-[11px]"><input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} /> پیامک با ثبت</label>
        <button type="button" disabled={!sel.size || busy} onClick={() => bulk(true)} className="btn-primary h-8 px-3 text-xs disabled:opacity-50">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />} ثبت رسید به مقصد
        </button>
        <button type="button" disabled={!sel.size || busy} onClick={() => bulk(false)} className="btn-ghost h-8 border border-line-strong px-3 text-xs disabled:opacity-50"><Undo2 size={13} /> برداشتن رسیدن</button>
        {sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="text-[11px] text-ink-soft underline">لغو انتخاب</button>}
        <span className="me-auto" />
        <span className="font-bold text-navy">{data.total} گیرنده</span>
      </div>

      {err && <div className="mb-2 rounded-lg bg-danger/10 p-2 text-sm text-danger">{err}</div>}
      {notice && <div className={`mb-2 rounded-lg p-2 text-sm ${notice.ok ? "bg-success/10 text-success" : "bg-amber-50 text-amber-800"}`}>{notice.text}</div>}

      <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
        <div className="max-h-[calc(100vh-290px)] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-xs text-ink">
            <thead className="sticky top-0 z-10 bg-navy text-white [&_th]:border-b [&_th]:border-navy">
              <tr>
                <th className={th}><input type="checkbox" className="h-4 w-4 accent-teal" aria-label="انتخاب همهٔ گیرنده‌ها" checked={allOnPage} onChange={toggleAll} title="انتخاب همه‌ی این صفحه" /></th>
                {ARR_COLS.map(([h, id], i) => (id ? <SortTh key={i} id={id} sort={sort} onSort={onSort} className={`${th} hover:!bg-white/10 [&_svg]:text-white/70`}>{h}</SortTh> : <th key={i} className={th}>{h}</th>))}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={cols} className="py-6 text-center"><Loader2 className="mx-auto animate-spin" /></td></tr>}
              {!loading && visibleRows.map((r, i) => {
                const locked = r.fromFoxpro && !(unlock && isAdmin);
                const open = openId === r.id;
                const d = details[r.id];
                return [
                  <tr data-post={r.paymentMethod==="POSTPAID"} data-unloader={!!r.settleByUnloader} key={r.id} onClick={() => rowClick(r)} onDoubleClick={() => rowDouble(r.id)} title="یک کلیک: اطلاعات • دو کلیک: تماس‌ها"
                    className={`group cursor-pointer transition-colors [&>td]:border-b [&>td]:border-line ${open ? "bg-teal-soft" : i % 2 ? "bg-bg/60 hover:bg-accent-soft" : "bg-white hover:bg-accent-soft"}`}>
                    <td className={td} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="h-4 w-4 accent-teal" aria-label={`انتخاب ${r.receiverName}`} checked={sel.has(r.id)} onChange={() => toggleOne(r.id)} />
                    </td>
                    <td className={`${td} tabular-nums text-ink-soft`}>{(page - 1) * data.pageSize + i + 1}</td>
                    <td className={td}>
                      <div dir="ltr" className="text-right font-bold tabular-nums text-navy">{r.invoiceNumber || "—"}</div>
                      <div className="mt-1 max-w-[120px] truncate text-[11px] text-ink-soft" title={r.sender}>{r.sender || "—"}</div>
                    </td>
                    <td className={td}>
                      <div className="max-w-[13rem] truncate font-extrabold text-navy" title={r.receiverName}>{r.receiverName}<span className="block">{r.paymentMethod==="POSTPAID"&&<small className="me-1 rounded bg-orange-100 px-1 text-orange-900">پس‌کرایه</small>}{r.settleByUnloader&&<small className="me-1 rounded bg-cyan-100 px-1 text-cyan-900">تسویه تخلیه</small>}</span></div>
                      {r.isReturnLoad && <span className="mt-1 inline-block rounded-md bg-gold-soft px-1.5 py-0.5 text-[10px] font-bold text-gold-dark">{returnLabel(r)}</span>}
                    </td>
                    <td className={`${td} tabular-nums`}><span dir="ltr">{r.phone || "—"}</span></td>
                    <td className={td}><span className="rounded-md bg-accent-soft px-2 py-1 font-semibold text-navy">{r.city || "—"}</span></td>
                    <td className={td}>{r.destinationHub || "—"}</td>
                    <td className={`${td} max-w-[110px] truncate`} title={r.carrierName}>{r.carrierName}</td>
                    <td className={`${td} tabular-nums text-ink-soft`}><span dir="ltr">{r.bijakNumber || r.receiptNumber || "—"}</span></td>
                    <td className={td}>{r.isSend ? formatDate(r.dispatchDate) : "—"}</td>
                    <td className={td}>
                      {r.waiting && r.daysSinceDispatch != null ? (
                        <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${r.lateDays > 0 ? "bg-danger/15 text-danger" : "bg-gray-100 text-ink"}`}
                          title={r.maxDays != null ? `حداکثر مجاز این شهر: ${r.maxDays} روز` : "برای این شهر «حداکثر زمان رسیدن» ثبت نشده"}>
                          {r.daysSinceDispatch} روز{r.maxDays != null ? ` / ${r.maxDays}` : ""}{r.lateDays > 0 ? ` (+${r.lateDays})` : ""}
                        </span>
                      ) : "—"}
                    </td>
                    <td className={td}><span className="rounded-full bg-navy px-2 py-1 text-[11px] font-bold text-white">{r.stageLabel}</span></td>
                    <td className={td}>{r.promisedDeliveryDate ? formatDate(r.promisedDeliveryDate) : "—"}</td>
                    <td className={td} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                      <Link key={tickets?.[r.id]?.latest || 0} to={`/tickets?parcelId=${r.id}`}
                        aria-label={`تیکت‌های ${r.receiverName}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-bold ${tickets?.[r.id]?.active ? "border-danger/30 bg-danger-soft text-danger" : "border-line bg-white text-navy"} ${tickets?.[r.id]?.latest ? "recipient-ticket-shake" : ""}`}>
                        <MessageSquare size={13} /> {tickets?.[r.id]?.total ?? (tickets ? "…" : "—")}
                        {tickets?.[r.id]?.active > 0 && <small>{tickets[r.id].active} فعال</small>}
                      </Link>
                    </td>
                    <td className={td}>{r.hasIssue ? <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] ${r.issueResolved ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}><AlertTriangle size={10} />{r.issueResolved ? "برطرف" : "ایراد"}</span> : ""}</td>
                    <td className={td}>
                      <button type="button" aria-label={`جزئیات ${r.receiverName}`} aria-expanded={open} onClick={(event) => { event.stopPropagation(); rowClick(r); }}
                        className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-lg border border-line bg-white px-1 text-navy hover:border-teal">
                        {locked && <Lock size={11} className="text-ink-soft" title="مرحله از فاکس‌پرو می‌آید" />}
                        <ChevronDown size={14} className={open ? "rotate-180 transition-transform" : "transition-transform"} />
                      </button>
                    </td>
                  </tr>,
                  open && (
                    <tr key={`${r.id}-d`} ref={openRow} className="border-t border-gold bg-gold-soft/40">
                      <td colSpan={cols} className="p-0">
                        {!d ? <div className="py-2 text-center"><Loader2 size={16} className="mx-auto animate-spin" /></div> : (
                          <ArrivalCostEditor key={r.id} detail={{ ...d, id: r.id }} isAdmin={isAdmin}
                            onSaved={(costs) => setDetails((current) => ({ ...current, [r.id]: { ...current[r.id], ...costs } }))}
                            actions={<>
                              <button type="button" className="btn-ghost h-9 px-3 text-xs text-red-700" disabled={r.arrivalIssue&&!d.receiptNote?.trim()} title={r.arrivalIssue&&!d.receiptNote?.trim()?"ابتدا توضیحات رسید را ثبت کنید":""} onClick={()=>arrivalProblem(r)}><AlertTriangle size={14} />{r.arrivalIssue?"رفع مشکل مقصد":"مشکل‌دار در مقصد"}</button>
                              <button type="button" onClick={() => setCallsFor(r.id)} className="btn-primary h-9 px-3 text-xs"><PhoneCall size={14} /> تماس‌ها ({d.callsCount}){d.issuesCount ? ` · ${d.issuesCount} اشکال` : ""}</button>
                            </>}>
                            {({ field, notesField, unloadFeeField, total }) => <>
                            <div className="arrival-detail-banner">
                              <span className="arrival-detail-banner-icon"><ClipboardList size={19} aria-hidden="true" /></span>
                              <div><h2>جزئیات محموله</h2><p>{r.receiverName} · {r.invoiceNumber || "—"}</p></div>
                              <span className="arrival-stage-chip">{r.stageLabel}</span>
                            </div>
                            <div className="recipient-fields arrival-detail-grid" role="region" aria-label="جزئیات گیرنده">
                              <ArrivalDetailColumn title="وضعیت و تحویل" icon={PackageCheck}>
                                {r.isReturnLoad&&<Cell label="بار برگشتی"><label className="flex items-center gap-1"><input type="checkbox" checked={!!r.receivedFromReceiver} disabled={r.isSend&&r.receivedFromReceiver} onChange={e=>tickFlags(r,{receivedFromReceiver:e.target.checked})}/>بار برگشتی تحویل گرفته شد</label></Cell>}
                                {r.isReturnLoad&&<Cell label="ارسال برگشتی"><label className="flex items-center gap-1"><input type="checkbox" checked={!!r.isSend} disabled={!r.receivedFromReceiver||stepsOf(r).arrived} onChange={e=>tickFlags(r,{isSend:e.target.checked})}/>ارسال به باربری</label></Cell>}
                                <Cell label={r.isReturnLoad?"رسیده به باربری":"رسیده به مقصد"} tone={stepsOf(r).arrived ? "bg-success/5" : ""}>
                                  <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
                                    <label className="inline-flex cursor-pointer items-center gap-1 font-bold text-navy"><input type="checkbox" className="h-3.5 w-3.5" checked={stepsOf(r).arrived} disabled={r.isReturnLoad&&(!r.isSend||!!r.returnWarehouseAt)} onChange={(e) => tickOne(r, e.target.checked)} /> {stepsOf(r).arrived ? "رسیده" : "رسیده؟"}</label>
                                    {stepsOf(r).arrived && <JalaliDateInput value={r.arrivedDate ? String(r.arrivedDate).slice(0, 10) : ""} onChange={(v) => v && tickOne(r, true, v)} />}
                                  </span>
                                </Cell>
                                <Cell label={r.isReturnLoad?"تحویل به فرستنده":"تحویل به گیرنده"}>
                                  <DeliveryProof key={r.id} row={r} detail={d} onTick={patch=>tickFlags(r,patch)}/>
                                </Cell>
                                {d.paymentMethod==="POSTPAID"&&<Cell label="مبلغ وصول پس‌کرایه (ریال)">{money(d.postDue)}</Cell>}<Cell label="توضیحات رسید">{d.receiptNote}</Cell>
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="اطلاعات بار" icon={Package}>
                                <Cell label="کالا">{(d.items || []).map((it) => `${it.title}${it.quantity ? ` ×${it.quantity}` : ""}`).join("، ") || d.content}</Cell>
                                <Cell label="نوع کرایه و تحویل">{d.paymentMethod === "POSTPAID" ? "پس‌کرایه" : "پیش‌کرایه"} · {d.deliveryMethod === "AT_ADDRESS" ? "در محل" : "در باربری"}</Cell>
                                <Cell label="ش حواله"><span dir="ltr">{d.havaleNumber}</span></Cell>
                                <Cell label="آدرس گیرنده">{d.receiverAddress}</Cell>
                                <Cell label="آدرس فرستنده">{d.senderAddress}</Cell><Cell label="توضیح فرستنده">{d.senderNote}</Cell>
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="انبار و متصدی" icon={Warehouse}>
                                <Cell label="انبار تخلیه">{d.destinationHub}</Cell>
                                <Cell label="نام تخلیه بار">{d.unloadName}</Cell><Cell label="آدرس تخلیه بار">{d.unloadAddress}</Cell><Cell label="توضیح تخلیه بار">{d.unloadNote}</Cell>
                                <Cell label="نام و شماره متصدی">{d.operatorContact}</Cell>
                                {d.tehranContact&&d.tehranContact!==d.operatorContact&&<Cell label="متصدی تهران">{d.tehranContact}</Cell>}
                                <IssueSummary notes={d.issueNotes} offset={0} />
                                <Cell label="توضیحات موعود">{d.promisedDeliveryNote}</Cell>
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="هزینه‌های جانبی" icon={Wallet}>
                                {d.arrivalShowOutOfCity !== false && field("outOfCityExtraFreightCost", "هزینه اضافه خارج از شهر", { editable: true })}
                                {d.arrivalShowWaiting !== false && field("waitingCost", "هزینه معطلی", { editable: true })}
                                {d.arrivalShowPickupTrip && field("unloadCarryToTrip", "رفت و برگشت نیسان")}
                                {notesField}
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="کرایه باربری" icon={Truck}>
                                {field("carrierFreightCost", "کرایه قراردادی باربری", { editable: false })}
                                {field("carrierOtherCosts", "سایر هزینه باربری")}
                                {field("declaredCarrierFreightCost", "کرایه اعلامی باربری")}
                                {field("carrierCityCost", "طلب خرج شهری از باربری")}
                                <IssueSummary notes={d.issueNotes} offset={1} />
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="هزینه تخلیه" icon={Calculator}>
                                {field("unloadPercent", "درصد کف تخلیه")}
                                {unloadFeeField}
                                {field("unloadCarryToSite", "هزینه حمل تا محل")}
                                <Cell label="جمع کل هزینه‌های تخلیه بار (ریال)" tone="bg-gold-soft"><div className="input font-bold text-gold-dark">{money(total)}</div></Cell>
                              </ArrivalDetailColumn>
                              <ArrivalDetailColumn title="اطلاعات سفیر" icon={UserRound}>
                                <ArrivalNoteFields detail={{ ...d, id: r.id }} keys={[["ambassador", "نام سفیر"], ["ambassadorNote", "توضیح سفیر"]]}
                                  onSaved={(patch) => setDetails((current) => ({ ...current, [r.id]: { ...current[r.id], ...patch } }))}>
                                  {field("ambassadorCost", "هزینه سفیر")}
                                </ArrivalNoteFields>
                              </ArrivalDetailColumn>
                            </div>
                            <section className="arrival-reminder-strip" aria-label="یادآوری">
                              <header><Bell size={17} aria-hidden="true" /><h3>یادآوری</h3></header>
                              <RecipientReminder key={r.id} parcelId={r.id} />
                            </section>
                            </>}
                          </ArrivalCostEditor>
                        )}
                      </td>
                    </tr>
                  ),
                ];
              })}
              {!loading && !rows.length && <tr><td colSpan={cols} className="py-8 text-center text-ink-soft">گیرنده‌ای پیدا نشد.</td></tr>}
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
    </Layout>
  );
}
