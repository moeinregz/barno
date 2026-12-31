import { usePettyCashPicker } from "./PettyCashPicker";
import { Grid, Column, Cell } from "./DetailGrid";
import { useEffect, useMemo, useRef, useState } from "react";
import { Save, Loader2, Lock } from "lucide-react";
import api from "../api/axios";
import JalaliDateInput from "./JalaliDateInput";
import { fileUrl } from "../constants";
import MoneyInput from "./MoneyInput";

// کشوی انبار: با یک کلیک روی هر گیرنده در «انبار» زیر همان ردیف باز می‌شود (مثل CRM).
// باربری، شماره رسید باربری، توضیحات، «ارسال شده به مقصد» (با تاریخ)، شماره بیجک و بدهی‌های باربری.
// ماشین (نوع، پلاک، ساعت ورود/خروج) در «ثبت فاکتور» ثبت می‌شود؛ رسیدن به مقصد و تحویل به گیرنده از CRM/ERM.
const COSTS = ["carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost"];


const toIso = (v) => (v ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(v)) : "");
const todayIso = () => toIso(new Date());
const num = (v) => Number(String(v ?? "").replace(/,/g, "")) || 0;
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const str = (v) => (v === null || v === undefined ? "" : String(v));

const draftOf = (p) => ({
  carrierName: str(p.carrierName), receiptNumber: str(p.receiptNumber), notes: str(p.notes), settleByUnloader: Boolean(p.settleByUnloader),
  promisedDeliveryNote: str(p.promisedDeliveryNote),
  ...Object.fromEntries(COSTS.map((k) => [k, str(p[k])])),
});

export default function WarehouseDrawer({ parcel: p, isAdmin, carriers = [], onSaved }) {
  const { pick, picker } = usePettyCashPicker();
  const sig = JSON.stringify(draftOf(p));
  const orig = useMemo(() => draftOf(p), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState(orig);
  const prevOrig = useRef(orig);
  const [sendSms, setSendSms] = useState(true);
  const [unlock, setUnlock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  // وقتی اطلاعات ردیف از سرور تازه شد، فقط اگر کاربر چیزی را تغییر نداده باشد فرم به‌روز می‌شود.
  useEffect(() => {
    setDraft((d) => (JSON.stringify(d) === JSON.stringify(prevOrig.current) ? orig : d));
    prevOrig.current = orig;
  }, [orig]);

  const fromFoxpro = p.foxproRowId != null;
  const locked = fromFoxpro && !(unlock && isAdmin);
  const [sendDate, setSendDate] = useState(() => toIso(p.dispatchDate) || todayIso());
  useEffect(() => { setSendDate(toIso(p.dispatchDate) || todayIso()); }, [p.dispatchDate]);
  const [arrivalDate, setArrivalDate] = useState(() => toIso(p.arrivedDate));
  useEffect(() => { setArrivalDate(toIso(p.arrivedDate)); }, [p.arrivedDate]);
  const dispatchChanged = !p.isSend || sendDate !== toIso(p.dispatchDate);
  const arrivalChanged = Boolean(arrivalDate) && (!p.arrivedAtDestination || arrivalDate !== toIso(p.arrivedDate));
  const changed = Object.keys(draft).filter((k) => draft[k] !== orig[k]);
  const dirty = (k) => (changed.includes(k) ? "ring-1 ring-gold" : "");
  const set = (k, v) => { setDraft((x) => ({ ...x, [k]: v })); setMsg(null); };

  const [contract,setContract]=useState(null);
  useEffect(()=>{
    setContract(null);
    if(!isAdmin||!draft.carrierName||p.warehouseExitMode==="DIRECT")return;
    const c=new AbortController();
    const timer=setTimeout(()=>api.post("/accounting/carrier-quote",{id:p.id,carrierName:draft.carrierName},{signal:c.signal})
      .then(({data})=>{if(!c.signal.aborted)setContract(data.cost)})
      .catch(()=>{if(!c.signal.aborted)setMsg({ok:false,text:"استعلام قرارداد ناموفق بود"})}),250);
    return ()=>{clearTimeout(timer);c.abort()};
  },[p.id,p.warehouseExitMode,isAdmin,draft.carrierName]);
  const fare=draft.carrierName===p.carrierName?p.carrierFreightCost??contract:contract;
  const carrierTotal = num(fare) + num(draft.carrierOtherCosts) - num(draft.carrierCityCost);
  const declaredTotal = num(draft.declaredCarrierFreightCost) + num(draft.declaredCarrierOtherCosts) + num(draft.declaredCarrierCityCost);
  async function save(e) {
    e?.preventDefault();
    if (!changed.length) return;
    setSaving(true); setMsg(null);
    try {
      const fields = ["carrierName", "receiptNumber", "notes", "promisedDeliveryNote", "settleByUnloader", ...(isAdmin ? COSTS : [])];
      const infoKeys = fields.filter((key) => changed.includes(key));
      if (infoKeys.length) {
        const body = {};
        for (const k of infoKeys) body[k] = draft[k];
        const pettyCashAccountId = await pick(orig, body, { required: true });
        if (pettyCashAccountId === undefined) return;
        await api.put(`/parcels/${p.id}/warehouse-info`, { ...body, pettyCashAccountId });
      }
      await onSaved?.();
      setMsg({ ok: true, text: "ذخیره شد." });
    } catch (er) {
      setMsg({ ok: false, text: er.response?.data?.error || "ذخیره نشد." });
    } finally { setSaving(false); }
  }

  async function confirmDispatch() {
    if (!sendDate || (dispatchChanged && locked) || saving) return;
    if (arrivalDate && arrivalDate < sendDate) {
      setMsg({ ok: false, text: "تاریخ رسیدن به مقصد نمی‌تواند قبل از تاریخ ارسال باشد." });
      return;
    }
    setSaving(true); setMsg(null);
    try {
      const {data:result}=await api.put(`/crm/parcels/${p.id}/flags`, { reportSms:true,
        ...(dispatchChanged ? { isSend: true, dispatchDate: sendDate } : {}),
        ...(arrivalChanged ? { arrivedAtDestination: true, arrivedDate: arrivalDate } : {}),
        sendSms,
        allowFoxpro: unlock && isAdmin,
      });
      await onSaved?.({ dispatched: dispatchChanged,sms:result.sms });
      setMsg({ ok: true, text: arrivalChanged ? "تاریخ رسیدن به مقصد ثبت شد." : "تاریخ ارسال ثبت شد." });
    } catch (error) {
      setMsg({ ok: false, text: error.response?.data?.error || "تاریخ ارسال ثبت نشد." });
    } finally { setSaving(false); }
  }

  async function fillFromExcel(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setSaving(true); setMsg(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const { data } = await api.post(`/overview/warehouse-stock/${p.id}/spreadsheet`, body);
      const { dispatchDate, arrivedDate, ...fields } = data.fields;
      if (dispatchDate) setSendDate(dispatchDate);
      if (arrivedDate) setArrivalDate(arrivedDate);
      setDraft((current) => ({ ...current, ...fields }));
      setMsg({ ok: true, text: "اطلاعات اکسل وارد فرم شد. پس از بررسی، اطلاعات را ذخیره و تاریخ‌ها را تأیید کنید." });
    } catch (error) {
      setMsg({ ok: false, text: error.response?.data?.error || "اکسل بارگذاری نشد." });
    } finally { input.value = ""; setSaving(false); }
  }

  async function markAsProblem() {
    if (p.warehouseIssue && !window.confirm("مشکل این گیرنده در انبار رفع شده است؟")) return;
    setSaving(true); setMsg(null);
    try {
      await api.put(`/operations/parcels/${p.id}/warehouse-issue`, { resolved: !!p.warehouseIssue });
      await onSaved?.({resolved:p.warehouseIssue});
      setMsg({ ok: true, text: p.warehouseIssue ? "مشکل انبار رفع شد." : "گیرنده در امور مشکل‌داران انبار ثبت شد." });
    } catch (error) {
      setMsg({ ok: false, text: error.response?.data?.error || "ثبت مشکل انجام نشد." });
    } finally { setSaving(false); }
  }

  const inp = (k, ph, ltr = false) => (
    <input className={`input h-8 w-full ${dirty(k)}`} dir={ltr ? "ltr" : undefined} placeholder={ph} value={draft[k]} onChange={(e) => set(k, e.target.value)} />
  );
  const cost = (k, label, editable = isAdmin, amount = draft[k]) => (
    <Cell label={`${label} (ریال)`}>
    {editable
      ? <MoneyInput className={`input h-8 w-full ${dirty(k)}`} value={draft[k]} onChange={(e) => set(k, e.target.value)} />
      : <div className="input" dir="ltr">{amount == null || amount === "" ? "" : fmt(amount)}</div>}
    </Cell>
  );

  const receipts = [
    { path: p.carrierReceiptUrl, label: "رسید باربری" },
    { path: p.deliveryProofPhotoUrl, label: "رسید تحویل" },
  ];

  return (
    <form onSubmit={save} className="recipient-details warehouse-recipient-details">
      <Grid>
        <Column wide>
          <Cell label="نام باربری">
            <input className={`input h-8 w-full ${dirty("carrierName")}`} list="wh-drawer-carriers" value={draft.carrierName} onChange={(e) => set("carrierName", e.target.value)} />
            <datalist id="wh-drawer-carriers">{carriers.map((c) => <option key={c} value={c} />)}</datalist>
          </Cell>
          <Cell label="شماره رسید باربری">{inp("receiptNumber", "", true)}</Cell>
          <Cell label={p.isSend ? "تاریخ ارسال ثبت‌شده" : "تاریخ ارسال به مقصد"}>
            <div className="recipient-inline warehouse-dispatch-controls">
              <JalaliDateInput value={sendDate} onChange={setSendDate} disabled={locked} />
              <label className="input inline-flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" className="h-3.5 w-3.5 shrink-0" checked={draft.settleByUnloader} onChange={(e) => set("settleByUnloader", e.target.checked)} /> این مورد توسط تخلیه بار تسویه می‌شود
              </label>
            </div>
            <div className="mt-1 grid min-w-0 grid-cols-[auto_auto_1fr_1fr] items-center gap-1 text-[10px]">
              <button type="button" className="rounded bg-navy px-1 text-white leading-6 disabled:opacity-50"
                disabled={saving || (dispatchChanged && locked) || !sendDate || !(dispatchChanged || arrivalChanged)}
                onClick={confirmDispatch}>{arrivalChanged ? "تأیید تاریخ‌ها" : "تأیید ارسال"}</button>
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} /> پیامک</label>
              <label className="cursor-pointer rounded border border-line bg-white text-center leading-6">
                بارگذاری اکسل
                <input type="file" accept=".xlsx" className="sr-only" aria-label="بارگذاری اکسل انبار" disabled={saving} onChange={fillFromExcel} />
              </label>
              <button type="button" className="rounded border border-danger/30 text-danger leading-6" disabled={saving||(p.warehouseIssue&&!p.notes?.trim())} title={p.warehouseIssue&&!p.notes?.trim()?"ابتدا توضیحات رسید را ذخیره کنید":""} onClick={markAsProblem}>
                {p.warehouseIssue ? "رفع مشکل انبار" : "مشکل‌دار"}
              </button>
            </div>
            {fromFoxpro && (
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] font-normal text-amber-800">
                <Lock size={11} /> گیرنده‌ی فاکس‌پرو
                {isAdmin && <label className="inline-flex items-center gap-1 text-danger"><input type="checkbox" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} /> باز کردن قفل</label>}
              </span>
            )}
          </Cell>
          {arrivalChanged && <Cell label="تاریخ رسیدن به مقصد">
            <JalaliDateInput value={arrivalDate} onChange={setArrivalDate} disabled={saving} />
          </Cell>}
        </Column>
        <Column>
          {cost("carrierFreightCost", "کرایه قراردادی باربری", false, fare)}
          {cost("carrierOtherCosts", "سایر هزینه‌ها")}
          {cost("carrierCityCost", "طلب خرج شهری از باربری")}
          <Cell label="جمع بدهی این رسید (ریال)" tone="bg-danger-soft"><div className="input tabular-nums text-danger" dir="ltr">{fmt(carrierTotal)}</div></Cell>
        </Column>
        <Column>
          {cost("declaredCarrierFreightCost", "کرایه اعلامی باربری")}
          {cost("declaredCarrierOtherCosts", "سایر هزینه‌های اعلامی")}
          {cost("declaredCarrierCityCost", "خرج شهری اعلامی")}
          <Cell label="جمع بدهی اعلامی (ریال)" tone="bg-gold-soft"><div className="input tabular-nums text-gold-dark" dir="ltr">{fmt(declaredTotal)}</div></Cell>
        </Column>
        <Column>
          <Cell label="رسید بارگذاری‌شده">
            <div className="input">
              {receipts.filter(({ path }) => path).map(({ path, label }) => (
                <a key={label} className="recipient-inline py-0.5 text-xs font-semibold text-teal underline" href={fileUrl(path)} target="_blank" rel="noreferrer">
                  {/\.(jpg|jpeg|png|webp|gif)$/i.test(path) && <img className="h-10 w-10 rounded object-cover" src={fileUrl(path)} alt="" loading="lazy" />}
                  {label}
                </a>
              ))}
            </div>
          </Cell>
        </Column>
      </Grid>

      <div className="warehouse-recipient-notes">
        <Cell label="توضیحات رسید">
          <textarea className={`input w-full ${dirty("notes")}`} aria-label="توضیحات رسید" rows={2} value={draft.notes} onChange={(event) => set("notes", event.target.value)} />
        </Cell>
        <Cell label="توضیحات موعود">
          <textarea className={`input w-full ${dirty("promisedDeliveryNote")}`} aria-label="توضیحات موعود" rows={2} value={draft.promisedDeliveryNote} onChange={(event) => set("promisedDeliveryNote", event.target.value)} />
        </Cell>
      </div>

      <div className="recipient-actions">
        <button type="submit" disabled={!changed.length || saving} className="btn-primary h-8 px-4 text-xs disabled:opacity-40">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} ذخیره{changed.length ? ` (${changed.length})` : ""}
        </button>
        {changed.length > 0 && <button type="button" onClick={() => setDraft(orig)} className="btn-ghost h-8 border border-line-strong px-3 text-xs">انصراف</button>}
        {msg && <span className={`text-[11px] font-bold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      </div>
      {picker}
    </form>
  );
}
