import { usePettyCashPicker } from "../components/PettyCashPicker";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Wallet, Search, Save, Loader2, ChevronDown, ChevronUp, Package, CheckCircle2, AlertTriangle, FileText } from "lucide-react";
import {AccountLayout as Layout} from "../components/Accounts";
import MoneyInput from "../components/MoneyInput";
import JalaliDateInput from "../components/JalaliDateInput";
import api from "../api/axios";

// «هزینه‌های فاکتور»: ثبت اطلاعات مالی (کرایه، بیمه، پس‌کرایه، تخلیه بار، تسویه‌ها) به تفکیک هر گیرنده.
// صفحه‌ی «ثبت فاکتور» فقط اطلاعات عملیاتی را می‌گیرد؛ مبالغ بعداً از اینجا وارد می‌شود.
const INSURANCE_RATE = { NORMAL: 1000, GOLDEN: 1500 };
const num = (v) => (v === "" || v === null || v === undefined ? 0 : Number(v) || 0);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const str = (v) => (v === null || v === undefined ? "" : String(v));

const MONEY_KEYS = ["freightCost", "extraFreightCost", "discount", "vatCost", "insuranceCost", "outOfCityExtraFreightCost", "loadingCost", "declaredCityCost", "otherCosts",
  "ambassadorCost", "postInsuranceCost", "postFreightCost", "unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra"];
const SETTLE_KEYS = ["carrierSettleDate", "carrierSettleBy", "unloadSettleDate", "unloadSettleBy"];

const toForm = (x) => {
  const f = {paymentMethod:x.paymentMethod,collector:x.postCollector,carrierFreightCost:x.carrierFreightCost, id: x.id, receiverName: x.receiverName, receiverCity: x.receiverCity, insuranceType: x.insuranceType, goodsValue: x.goodsValue, foxpro: x.foxproRowId != null,
    carrierSettled: Boolean(x.carrierSettled), unloadSettled: Boolean(x.unloadSettled) };
  MONEY_KEYS.forEach((k) => { f[k] = str(x[k]); });
  SETTLE_KEYS.forEach((k) => { f[k] = k.endsWith("Date") && x[k] ? String(x[k]).slice(0, 10) : str(x[k]); });
  return f;
};
const insuranceOf = (p) => (p.insuranceCost !== "" ? num(p.insuranceCost) : Math.round((num(p.goodsValue) / 1e6) * (INSURANCE_RATE[p.insuranceType] || 0)));
const totalOf = (p) => num(p.freightCost) + num(p.extraFreightCost) + num(p.outOfCityExtraFreightCost) + num(p.vatCost) + num(p.loadingCost) + num(p.declaredCityCost) + insuranceOf(p) - num(p.discount) + num(p.otherCosts);
const postTotalOf = p => p.paymentMethod==="POSTPAID"?num(p.freightCost||p.postFreightCost):0;
const unloadDebtOf = (p) => (num(p.unloadPercent) / 100) * num(p.freightCost) + num(p.unloadCarryToSite) + num(p.unloadCarryToTrip) + num(p.unloadOutOfCityExtra);
const snapshot = (p) => JSON.stringify([...MONEY_KEYS, ...SETTLE_KEYS, "carrierSettled", "unloadSettled"].map((k) => p[k]));

function Field({ label, children, hint, className = "" }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-ink-soft">{hint}</p>}
    </div>
  );
}
function Toggle({ checked, onChange, children }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${checked ? "border-teal bg-teal-soft text-teal" : "border-line-strong bg-white text-ink-soft hover:bg-accent-soft"}`}>
      <input type="checkbox" className="accent-[#2C5490]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}
    </label>
  );
}

export default function FinanceInvoiceCosts() {
  const { pick, picker } = usePettyCashPicker();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("n") || "");
  const [matches, setMatches] = useState([]);
  const [invoice, setInvoice] = useState(null);
  const [forms, setForms] = useState([]);
  const [saved, setSaved] = useState({});   // id -> فرم ذخیره‌شده
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    const t = q.trim();
    if (!t) { setMatches([]); return undefined; }
    const h = setTimeout(() => api.get("/invoices/meta/search-number", { params: { q: t } }).then(({ data }) => setMatches(data.items || [])).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [q]);

  async function load(id) {
    setBusy(true); setErr(""); setOk("");
    try {
      const { data } = await api.get(`/invoices/${id}`);
      const inv = data.invoice;
      setInvoice(inv);
      const fs = (inv.parcels || []).map(toForm);
      setForms(fs);
      setSaved(Object.fromEntries(fs.map((f) => [f.id, f])));
      setOpen(fs.length === 1 ? fs[0].id : null);
      setQ(inv.invoiceNumber);
      setParams({ id: String(inv.id) }, { replace: true });
    } catch (ex) { setErr(ex.response?.data?.error || "خواندن فاکتور ناموفق بود."); }
    finally { setBusy(false); }
  }

  useEffect(() => { const id = params.get("id"); if (id) load(id); /* eslint-disable-next-line */ }, []);

  function search() {
    const exact = matches.find((m) => m.invoiceNumber === q.trim()) || (matches.length === 1 ? matches[0] : null);
    if (exact) load(exact.id); else setErr("فاکتوری با این شماره پیدا نشد؛ از لیست پیشنهادی انتخاب کنید.");
  }

  const setF = (id, patch) => setForms((l) => l.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const upd = (id, k) => (e) => setF(id, { [k]: e && e.target ? e.target.value : e });
  const dirty = (f) => !saved[f.id] || snapshot(saved[f.id]) !== snapshot(f);

  async function saveOne(f) {
    setSavingId(f.id); setErr(""); setOk("");
    const body = {};
    MONEY_KEYS.forEach((k) => { body[k] = f[k] === "" ? null : Number(f[k]); });
    body.carrierSettled = f.carrierSettled; body.unloadSettled = f.unloadSettled;
    SETTLE_KEYS.forEach((k) => { body[k] = f[k] === "" ? null : f[k]; });
    try {
      const pettyCashAccountId = await pick(saved[f.id] || {}, body);
      if (pettyCashAccountId === undefined) return false;
      await api.put(`/parcels/${f.id}`, { ...body, pettyCashAccountId });
      setSaved((s) => ({ ...s, [f.id]: f }));
      setOk(`اطلاعات مالی «${f.receiverName}» ذخیره شد.`);
      return true;
    } catch (ex) { setErr(ex.response?.data?.error || `ذخیره‌ی «${f.receiverName}» ناموفق بود.`); return false; }
    finally { setSavingId(null); }
  }
  async function saveAll() {
    let n = 0;
    for (const f of forms.filter(dirty)) { if (!(await saveOne(f))) return; n += 1; }
    if (n) setOk(`اطلاعات مالی ${n} گیرنده ذخیره شد.`);
  }

  const sums = useMemo(() => ({
    total: forms.reduce((s, f) => s + totalOf(f), 0),
    post: forms.reduce((s, f) => s + postTotalOf(f), 0),
    unload: forms.reduce((s, f) => s + unloadDebtOf(f), 0),
  }), [forms]);
  const dirtyCount = forms.filter(dirty).length;

  return (
    <Layout wide>
      <div className="relative mb-5 overflow-hidden rounded-xl2 bg-gradient-to-l from-[#128A56] to-[#3DB383] p-5 text-white shadow-bold-sm sm:p-6">
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><Wallet size={24} /></div>
          <div>
            <h1 className="text-2xl font-extrabold">هزینه‌های فاکتور</h1>
            <p className="text-sm opacity-85">ثبت کرایه، بیمه، پس‌کرایه، تخلیه بار و تسویه‌ها به تفکیک هر گیرنده</p>
          </div>
        </div>
      </div>

      {err && <div className="mb-3 flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> {err}</div>}
      {ok && <div className="mb-3 flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm text-success"><CheckCircle2 size={16} /> {ok}</div>}

      <div className="mb-4 rounded-xl2 border border-line-strong bg-white p-4 shadow-card">
        <label className="label">شماره فاکتور</label>
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-xs" dir="ltr" list="fin-numbers" value={q} autoComplete="off" placeholder="مثلاً 830"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
          <datalist id="fin-numbers">{matches.map((m) => <option key={m.id} value={m.invoiceNumber}>{m.senderName} • {m.receivers} گیرنده</option>)}</datalist>
          <button type="button" onClick={search} disabled={busy} className="btn-primary inline-flex items-center gap-2">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} نمایش گیرنده‌ها
          </button>
        </div>
      </div>

      {invoice && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl2 border border-line-strong bg-white p-3 shadow-card">
              <div className="text-xs text-ink-soft">فاکتور</div>
              <div className="font-extrabold text-navy">{invoice.invoiceNumber} <span className="text-xs font-medium text-ink-soft">• {invoice.senderName}</span></div>
              <Link to={`/invoices/${invoice.id}`} className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-teal hover:underline"><FileText size={13} /> مشاهده فاکتور</Link>
            </div>
            <div className="rounded-xl2 bg-navy p-3 text-white shadow-card"><div className="text-xs opacity-80">جمع طلب (همه‌ی گیرنده‌ها)</div><div className="text-lg font-black tabular-nums" dir="ltr">{fmt(sums.total)}</div></div>
            <div className="rounded-xl2 bg-gold-soft p-3 text-gold-dark shadow-card"><div className="text-xs">جمع پس‌کرایه</div><div className="text-lg font-black tabular-nums" dir="ltr">{fmt(sums.post)}</div></div>
            <div className="rounded-xl2 bg-danger-soft p-3 text-danger shadow-card"><div className="text-xs">بدهی تخلیه بار</div><div className="text-lg font-black tabular-nums" dir="ltr">{fmt(sums.unload)}</div></div>
          </div>

          <div className="space-y-3">
            {forms.map((f, i) => {
              const isOpen = open === f.id;
              return (
                <section key={f.id} className={`overflow-hidden rounded-2xl border bg-white shadow-card ${isOpen ? "border-navy" : "border-line-strong"}`}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-right hover:bg-accent-soft/60">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy text-xs font-bold text-white">{i + 1}</span>
                    <b className="text-navy">{f.receiverName}</b>
                    <span className="text-xs text-ink-soft">{f.receiverCity || "—"}</span>
                    {dirty(f) && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[11px] font-bold text-gold-dark">ذخیره نشده</span>}
                    <span className="ms-auto flex items-center gap-4 text-sm tabular-nums">
                      <span>طلب: <b dir="ltr">{fmt(totalOf(f))}</b></span>
                      <span className="text-gold-dark">پس‌کرایه: <b dir="ltr">{fmt(postTotalOf(f))}</b></span>
                      <span className="text-danger">تخلیه: <b dir="ltr">{fmt(unloadDebtOf(f))}</b></span>
                      {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-line-strong p-4">
                      {f.foxpro && <p className="rounded-xl bg-accent-soft px-3 py-2 text-xs leading-6 text-navy">این گیرنده از فاکس‌پرو آمده؛ تا وقتی مبالغ را در فاکس‌پرو عوض نکنید همین مقدارها می‌ماند، اما همگام‌سازی بعدی ممکن است مقدارِ فاکس‌پرو را دوباره جایگزین کند.</p>}
                      <div className="grid gap-4 lg:grid-cols-3">
                        <div className="rounded-xl border border-line-strong p-3">
                          <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-navy"><Wallet size={15} /> هزینه‌های رسید (طلب)</h3>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Field label="کرایه"><MoneyInput className="input" value={f.freightCost} onChange={upd(f.id, "freightCost")} /></Field>
                            <Field label="اضافه کرایه (+)"><MoneyInput className="input" value={f.extraFreightCost} onChange={upd(f.id, "extraFreightCost")} /></Field>
                            <Field label="تخفیفات (−)"><MoneyInput className="input" value={f.discount} onChange={upd(f.id, "discount")} /></Field>
                            <Field label="ارزش افزوده (+)"><MoneyInput className="input" value={f.vatCost} onChange={upd(f.id, "vatCost")} /></Field>
                            <Field label="بیمه (+)" hint={f.insuranceCost === "" ? `خودکار: ${fmt(insuranceOf(f))}` : "مقدار دستی"}><MoneyInput className="input" value={f.insuranceCost} onChange={upd(f.id, "insuranceCost")} /></Field>
                            <Field label="اضافه خارج شهر (+)"><MoneyInput className="input" value={f.outOfCityExtraFreightCost} onChange={upd(f.id, "outOfCityExtraFreightCost")} /></Field>
                            <Field label="کرایه بارگیری (+)"><MoneyInput className="input" value={f.loadingCost} onChange={upd(f.id, "loadingCost")} /></Field>
                            <Field label="کرایه / خرج شهری (+)"><MoneyInput className="input" value={f.declaredCityCost} onChange={upd(f.id, "declaredCityCost")} /></Field>
                            <Field label="سایر هزینه" className="sm:col-span-2"><MoneyInput className="input" value={f.otherCosts} onChange={upd(f.id, "otherCosts")} /></Field>
                          </div>
                          <div className="mt-3 flex items-center justify-between rounded-xl bg-navy px-3 py-2 text-white"><span className="text-xs font-bold">جمع طلب این رسید</span><b className="tabular-nums" dir="ltr">{fmt(totalOf(f))}</b></div>
                        </div>

                        <div className="rounded-xl border border-line-strong p-3">
                          <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-gold-dark"><Wallet size={15} /> پس‌کرایه</h3>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Field label="بیمه پس‌کرایه"><MoneyInput className="input" value={f.postInsuranceCost} onChange={upd(f.id, "postInsuranceCost")} /></Field>
                            {f.paymentMethod==="POSTPAID"&&<p className="col-span-full rounded-xl bg-orange-50 p-2 text-orange-900">پس‌کرایه · {f.collector==="CARRIER"?(f.carrierFreightCost==null?"کرایه حمل نامشخص":"خرج شهری قابل وصول از باربری "+fmt(postTotalOf(f)-f.carrierFreightCost)+" ریال"):f.collector==="OFFICE"?"وصول مستقیم از گیرنده":"روش وصول تعیین نشده"} · <Link to="/postpaid">پیگیری وصول</Link></p>}
                    <Field label="پس‌کرایه"><MoneyInput className="input" value={f.postFreightCost} onChange={upd(f.id, "postFreightCost")} /></Field>
                          </div>
                          <p className="mt-1 text-[11px] text-ink-soft">«سایر هزینه» در جمع پس‌کرایه هم حساب می‌شود.</p>
                          <div className="mt-3 flex items-center justify-between rounded-xl bg-gold-soft px-3 py-2 text-gold-dark"><span className="text-xs font-bold">جمع کل پس‌کرایه</span><b className="tabular-nums" dir="ltr">{fmt(postTotalOf(f))}</b></div>
                        </div>

                        <div className="rounded-xl border border-line-strong p-3">
                          <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-navy"><Package size={15} /> تخلیه بار</h3>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Field label="هزینه تخلیه بار (٪)"><input className="input" dir="ltr" inputMode="decimal" value={f.unloadPercent} onChange={upd(f.id, "unloadPercent")} /></Field>
                            <Field label="حمل تا محل به تخلیه بار"><MoneyInput className="input" value={f.unloadCarryToSite} onChange={upd(f.id, "unloadCarryToSite")} /></Field>
                            <Field label="هزینه سفیر"><MoneyInput className="input" value={f.ambassadorCost} onChange={upd(f.id, "ambassadorCost")} /></Field>
                            <Field label="حمل تا محل به سفر"><MoneyInput className="input" value={f.unloadCarryToTrip} onChange={upd(f.id, "unloadCarryToTrip")} /></Field>
                            <Field label="اضافه خارج شهر"><MoneyInput className="input" value={f.unloadOutOfCityExtra} onChange={upd(f.id, "unloadOutOfCityExtra")} /></Field>
                          </div>
                          <div className="mt-3 flex items-center justify-between rounded-xl bg-danger-soft px-3 py-2 text-danger"><span className="text-xs font-bold">جمع بدهی به تخلیه بار</span><b className="tabular-nums" dir="ltr">{fmt(unloadDebtOf(f))}</b></div>
                        </div>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        {[["carrier", "تسویه باربری"], ["unload", "تسویه تخلیه بار"]].map(([k, label]) => (
                          <div key={k} className="grid items-end gap-2 rounded-xl border border-line-strong p-3 sm:grid-cols-[auto_1fr_1fr]">
                            <Toggle checked={f[`${k}Settled`]} onChange={(v) => setF(f.id, { [`${k}Settled`]: v })}>{label}</Toggle>
                            <Field label="تاریخ تسویه"><JalaliDateInput value={f[`${k}SettleDate`]} onChange={(v) => setF(f.id, { [`${k}SettleDate`]: v })} /></Field>
                            <Field label="کد تسویه‌کننده"><input className="input" dir="ltr" value={f[`${k}SettleBy`]} onChange={upd(f.id, `${k}SettleBy`)} /></Field>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <button type="button" onClick={() => saveOne(f)} disabled={savingId !== null || !dirty(f)} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
                          {savingId === f.id ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} ذخیره‌ی این گیرنده
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <div className="sticky bottom-3 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-line-strong bg-white/95 px-4 py-3 shadow-card backdrop-blur">
            <span className="text-sm text-ink-soft">{dirtyCount ? `${dirtyCount} گیرنده تغییر ذخیره‌نشده دارد` : "همه‌چیز ذخیره است"}</span>
            <button type="button" onClick={saveAll} disabled={!dirtyCount || savingId !== null} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
              <Save size={16} /> ذخیره‌ی همه
            </button>
          </div>
        </>
      )}
      {picker}
    </Layout>
  );
}
