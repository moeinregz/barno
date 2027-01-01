import { Schedule, Settlement } from "../components/Settlement";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  Wallet, ArrowRight, Truck, Warehouse, Play, Search, Trash2, Loader2, CheckSquare, Square, Inbox, TrendingUp, TrendingDown,
} from "lucide-react";
import {AccountLayout as Layout} from "../components/Accounts";
import JalaliDateInput from "../components/JalaliDateInput";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { todayIso } from "../utils/jalali";
import PartyReceiptPanel, { GroupSummary, accountCities, accountMoney } from "../components/PartyReceiptPanel";

// صندوق طرف‌های حمل‌ونقل (فقط مدیر).
const KINDS = {
  carriers: {
    title: "صندوق مالی باربری‌ها", short: "باربری‌ها", icon: Truck, tone: "from-[#0E2138] to-[#1D3A61]",
    accrualLabel: "جمع دریافت / سفارش", settledLabel: "جمع پرداخت / سفارش", claimLabel: "مانده طلب", debtLabel: "مانده بدهی",
    settleHint: "پرداخت = پولی که به باربری داده‌اید ؛ دریافت = پولی که از باربری گرفته‌اید.",
    cols: [["code", "کد باربری", "code"], ["name", "نام باربری", "name"], ["cityCode", "کد شهر", "code"], ["personName", "نام شخص", "name"]],
    side: "نام باربری",
  },
  unloadings: {
    title: "صندوق مالی تخلیه بارها", short: "تخلیه بارها", icon: Warehouse, tone: "from-[#C27A1E] to-[#E3A04B]",
    accrualLabel: "جمع دریافت / سفارش", settledLabel: "جمع پرداخت / سفارش", claimLabel: "مانده طلب", debtLabel: "مانده بدهی",
    settleHint: "پرداخت = پولی که به تخلیه بار داده‌اید ؛ دریافت = پولی که از تخلیه بار گرفته‌اید.",
    cols: [["code", "کد", "code"], ["name", "نام باربری", "name"], ["unloadName", "نام تخلیه بار", "name"], ["cityCode", "کد شهر", "code"], ["personName", "نام شخص", "name"]],
    side: "نام باربری",
  },
};

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const ENTRY_LABEL = { SHIPMENT:"هزینه مرسوله", DIRECT_FREIGHT: "کرایه دربستی", ACCRUAL: "ثبت سفارش دستی", RECEIPT: "دریافت", PAYMENT: "پرداخت", DAMAGE: "خسارت مرسوله" };

function Money({ value, tone }) {
  if (!value) return <span className="text-ink-soft/40" dir="ltr">0</span>;
  return <span dir="ltr" className={`money-amount tabular-nums ${tone || "text-navy"}`}>{fmt(value)}</span>;
}

function PartyFund({ kind, cfg, row, from, to, onClose, onChanged }) {
  const [entries, setEntries] = useState(null);
  const [form, setForm] = useState({ entryType: "RECEIPT", amount: "", entryDate: todayIso(), note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setForm((x) => ({ ...x, [k]: v }));

  const load = () =>
    api.get(`/admin/finance/${kind}/entries`, { params: { partyKey: row.key, from, to } })
      .then(({ data }) => setEntries(data.entries)).catch(() => setErr("خواندن سوابق ناموفق بود."));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [row.key]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api.post(`/admin/finance/${kind}/entries`, { ...form, partyKey: row.key, partyName: row.name });
      setForm((x) => ({ ...x, amount: "", note: "",receiptNo:"" }));
      await load(); onChanged();
    } catch (ex) { setErr(ex.response?.data?.error || "ثبت ناموفق بود."); }
    finally { setBusy(false); }
  }
  async function del(id) {
    if (!window.confirm("این ثبت حذف شود؟")) return;
    try { await api.delete(`/admin/finance/${kind}/entries/${id}`); await load(); onChanged(); }
    catch { setErr("حذف ناموفق بود."); }
  }

  const Icon = cfg.icon;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="w-full overflow-hidden rounded-xl2 bg-white shadow-card">
        <div className={`flex items-center gap-3 bg-gradient-to-l ${cfg.tone} px-5 py-4 text-white`}>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20"><Icon size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs opacity-80">{cfg.title}</div>
            <h2 className="truncate text-lg font-extrabold">{row.name}{row.unloadName ? ` — ${row.unloadName}` : ""}</h2>
          </div>
          <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 rounded-lg p-2 hover:bg-white/20" aria-label="بازگشت به فهرست صندوق‌ها"><ArrowRight size={18} /> بازگشت</button>
        </div>

        <div className="space-y-4 bg-bg/40 p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {[...(kind==="carriers"?[["قراردادی",row.contract],["اعلامی",row.declared],["اختلاف اقلام قابل مقایسه",row.difference],["طلب خرج شهری",row.cityClaim]]:[]),[cfg.accrualLabel, row.accrual], ["واریزی / دریافت", row.deposits], ["پرداخت", row.payments], ["خسارت", row.damage], [cfg.claimLabel, row.claim, "text-success"], [cfg.debtLabel, row.debt, "text-danger"]].map(([l, v, t]) => (
              <div key={l} className="rounded-2xl border border-line bg-white p-3">
                <div className="text-[11px] font-bold text-ink-soft">{l}</div>
                <div className="mt-1 text-sm"><Money value={v} tone={t} /></div>
              </div>
            ))}
          </div>

          <form onSubmit={submit} className="rounded-2xl border border-line bg-white p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-navy"><span className="h-4 w-1 rounded-full bg-accent-dark" />ثبت جدید</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">نوع</label>
                <select className="input" value={form.entryType} onChange={(e) => set("entryType", e.target.value)}>
                  <option value="RECEIPT">واریزی / دریافت</option>
                  <option value="PAYMENT">پرداخت</option>
                  <option value="ACCRUAL">ثبت سفارش / بدهکاری دستی</option>
                </select>
              </div>
              <div>
                <label className="label">مبلغ (ریال)</label>
                <MoneyInput className="input" value={form.amount} onChange={(e) => set("amount", e.target.value)} />
              </div>
              <div>
                <label className="label">تاریخ</label>
                <JalaliDateInput value={form.entryDate} onChange={(v) => set("entryDate", v)} />
              </div>
              <div>
                {kind==="carriers"&&<label className="label">شماره رسید<input className="input" value={form.receiptNo||""} onChange={e=>set("receiptNo",e.target.value)}/></label>}
                <label className="label">توضیحات</label>
                <input className="input" value={form.note} onChange={(e) => set("note", e.target.value)} />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-ink-soft">{cfg.settleHint}</p>
            {err && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
            <div className="mt-3 flex justify-end">
              <button type="submit" disabled={busy || !form.amount} className="btn-primary min-w-[110px] disabled:opacity-40">{busy ? "..." : "ثبت"}</button>
            </div>
          </form>

          <div className="overflow-hidden rounded-2xl border border-line bg-white">
            <div className="border-b border-line bg-bg/60 px-4 py-2 text-xs font-extrabold text-navy">تراکنش‌های این حساب</div>
            {entries === null ? (
              <div className="py-6 text-center text-ink-soft"><Loader2 className="inline animate-spin" size={16} /></div>
            ) : entries.length === 0 ? (
              <div className="py-6 text-center text-sm text-ink-soft">سابقه‌ای ثبت نشده.</div>
            ) : (
              <ul className="divide-y divide-line">
                {entries.map((en) => (
                  <li key={en.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${en.entryType === "RECEIPT" ? "bg-success-soft text-success" : en.entryType === "PAYMENT" ? "bg-danger-soft text-danger" : "bg-gold-soft text-gold-dark"}`}>{ENTRY_LABEL[en.entryType]}</span>
                    <span className="tabular-nums text-xs text-ink-soft">{formatIsoDate(en.entryDate)}</span>
                    <div className="min-w-0 flex-1 break-words text-xs text-ink-soft">
                      {kind==="carriers"&&<div className="font-bold">شماره رسید · {en.damageDetail?.receiptNumber||(en.entryType==="DAMAGE"?null:en.receiptNo)||"—"}</div>}
                      {kind==="carriers"&&en.entryType==="DAMAGE"?en.note?.split("فاکتور")[0]:en.note}
                      {en.entryType==="SHIPMENT"&&<div className="mt-1 font-semibold text-navy">{kind==="carriers"?<>
                       قراردادی {en.contract==null?"—":fmt(en.contract)} · اعلامی {en.declared==null?"—":fmt(en.declared)} · اختلاف {en.difference==null?"—":fmt(en.difference)+(en.difference>0?" بیشتر":en.difference<0?" کمتر":"")} · سایر {fmt(en.other)} · طلب شهری {fmt(en.cityClaim)}
                      </>:<>تخلیه {fmt(en.unloading)} · حمل تا محل {fmt(en.carry)}</>} ریال</div>}
                      {en.damageDetail?.goods && <div>کالا · {en.damageDetail.goods}</div>}
                      {en.damageDetail?.issueText && <div className="whitespace-pre-wrap">مشکل · {en.damageDetail.issueText}</div>}
                    </div>
                    <Money value={en.amount} />
                    {!en.protectedPayment && !["DAMAGE","DIRECT_FREIGHT","SHIPMENT"].includes(en.entryType) && <button type="button" onClick={() => del(en.id)} className="rounded-lg p-1.5 text-danger hover:bg-danger-soft" title="حذف"><Trash2 size={15} /></button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FinanceLedger() {
  const { kind } = useParams();
  if (!Object.hasOwn(KINDS, kind)) return <Navigate to="/fund" replace />;
  return <FinanceFunds key={kind} kind={kind} />;
}

function FinanceFunds({ kind: curKind }) {
 const cfg=KINDS[curKind],Icon=cfg.icon;
 const [from,setFrom]=useState(""),[to,setTo]=useState(""),[data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const [q,setQ]=useState(""),[onlyActive,setOnlyActive]=useState(false),[selected,choose]=useState(""),[account,setAccount]=useState(null),[applied,setApplied]=useState({from:"",to:""});
 async function run(range={from,to}){
  if(range.from&&range.to&&range.from>range.to){setError("تاریخ ابتدا نباید بعد از تاریخ انتها باشد.");return;}
  setLoading(true);setError("");
  try{const {data:d}=await api.get(`/admin/finance/${curKind}/groups`,{params:{from:range.from||undefined,to:range.to||undefined}});setData(d);setApplied({...range});return d;}
  catch(e){setError(e.response?.data?.error||"خواندن اطلاعات ناموفق بود.");}finally{setLoading(false);}
 }
 useEffect(()=>{run()},[curKind]);
 const rows=useMemo(()=>(data?.rows||[]).filter(r=>{
   if(onlyActive&&!r.accrual&&!r.payments&&!r.damage&&!r.debt&&!r.claim&&!r.entries)return false;
   const text=[r.name,r.personName,r.code,...accountCities(r),...(r.accounts||[]).flatMap(a=>[a.name,a.code])].join(" ");
   return !q.trim()||text.includes(q.trim());
 }),[data,q,onlyActive]);
 const current=(data?.rows||[]).find(r=>r.key===selected);
 async function openAccount(a){
  setError("");
  try{const {data:d}=await api.get(`/admin/finance/${curKind}`,{params:{from:applied.from||undefined,to:applied.to||undefined}});
   const exact=d.rows.find(r=>r.key===a.key);if(!exact){setError("حساب تاریخی پیدا نشد.");return;}setAccount(exact);}
  catch(e){setError(e.response?.data?.error||"خواندن دفتر حساب ناموفق بود.");}
 }
 const metrics=[["accrual",curKind==="carriers"?"جمع کرایه":"جمع هزینه"],...(curKind==="carriers"?[["contract","قراردادی"],["declared","اعلامی"],["difference","اختلاف اعلامی / قراردادی"],["cityClaim","خرج شهری"]]:[]),["payments","پرداختی"],["damage","خسارت"],["deposits","دریافت طرف حساب"],["receiverCollections","وصول گیرنده"],["debt","مانده بدهی"],["claim","مانده طلب"]];
 const value=(r,k)=>k==="receiverCollections"?(r.receiverCollections??r.receiverCollected):k==="deposits"?(r.extraReceived??r.deposits):r[k];
 const total=k=>{const numeric=rows.map(r=>value(r,k)).filter(v=>v!=null);return numeric.length?numeric.reduce((n,v)=>n+Number(v),0):null};
 const header=(title,subtitle)=><header className={`rounded-xl2 bg-gradient-to-l ${cfg.tone} p-5 text-white shadow-card flex items-center gap-3`}><div className="rounded-xl bg-white/20 p-3"><Icon size={26}/></div><div className="min-w-0 flex-1"><h1 className="text-xl font-extrabold">{title}</h1><p className="text-sm opacity-85">{subtitle}</p></div>{current&&<button className="rounded-lg bg-white/15 p-2" onClick={()=>{choose("");setAccount(null)}}><ArrowRight size={18}/> بازگشت</button>}</header>;
 if(current)return <Layout wide>
  {header(current.name,cfg.title)}
  {error&&<p role="alert" className="rounded-xl bg-danger-soft p-3 text-danger">{error}</p>}
  <GroupSummary row={current} kind={curKind}/>
  <PartyReceiptPanel key={current.key} kind={curKind} group={current} from={applied.from} to={applied.to} onChanged={()=>run(applied)}/>
  <section className="card p-4 space-y-3" aria-label="حساب‌های زیرمجموعه"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-extrabold">حساب‌های زیرمجموعه</h2><p className="text-xs text-ink-soft">موعد و دفتر حساب با شناسه تاریخی هر حساب محفوظ است.</p></div><Link className="btn-ghost text-sm" to={`/finance-entry?kind=${curKind}&partyKey=${encodeURIComponent(current.key)}&from=${encodeURIComponent(applied.from)}&to=${encodeURIComponent(applied.to)}`}>صفحه دریافت و پرداخت</Link></div>
  <div className="overflow-x-auto"><Schedule kind={curKind}><table className="table-modern w-full text-sm"><thead><tr><th>نام / کد حساب</th><th>شهر</th><th>موعد تسویه</th><th>دفتر حساب</th></tr></thead><tbody>{(current.accounts||[]).map(a=><tr key={a.key}><td>{a.name||a.key} <small>{a.code||""}</small></td><td>{a.cityName||"—"}</td><Settlement id={a.key} name={a.name||a.key}/><td><button className="btn-ghost text-xs" onClick={()=>openAccount(a)}>ثبت دستی / دفتر</button></td></tr>)}</tbody></table></Schedule></div></section>
  {account&&<PartyFund key={account.key} kind={curKind} cfg={cfg} row={account} from={applied.from} to={applied.to} onClose={()=>setAccount(null)} onChanged={async()=>{await run(applied);await openAccount(account)}}/>}
 </Layout>;
 return <Layout wide>
  {header(cfg.title,"طرف حساب به تفکیک شخص، شهرها و ریز رسیدهای قابل پرداخت")}
  {error&&<p role="alert" className="rounded-xl bg-danger-soft p-3 text-danger">{error}</p>}
  <div className="card flex flex-wrap items-end gap-3 p-4"><label className="label">از تاریخ<JalaliDateInput value={from} onChange={setFrom}/></label><label className="label">تا تاریخ<JalaliDateInput value={to} onChange={setTo}/></label><button type="button" onClick={()=>run()} disabled={loading} className="btn-primary flex items-center gap-1">{loading?<Loader2 size={16} className="animate-spin"/>:<Play size={16}/>} اجرا</button><input className="input !w-64" placeholder="جستجوی شخص، باربری، کد یا شهر" value={q} onChange={e=>setQ(e.target.value)}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyActive} onChange={e=>setOnlyActive(e.target.checked)}/> فقط دارای گردش</label></div>
  <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card"><div className="overflow-x-auto"><table className="table-modern w-full whitespace-nowrap text-sm" aria-label={cfg.title}><thead><tr><th>{curKind==="carriers"?"باربری / شخص":"تخلیه بار / شخص"}</th><th>تعداد شهر</th><th>نام شهرها</th>{metrics.map(([k,l])=><th key={k}>{l}</th>)}<th>جزئیات</th></tr></thead><tbody>
  {rows.map(r=><tr key={r.key}><td><button className="font-extrabold text-navy text-right whitespace-normal" onClick={()=>{choose(r.key);setAccount(null)}}>{r.name}</button>{r.personName&&r.personName!==r.name&&<div className="text-xs text-ink-soft">{r.personName}</div>}{r.carrierNames?.length>0&&<div className="max-w-52 whitespace-normal text-[11px] text-ink-soft">{r.carrierNames.join("، ")}</div>}</td><td>{r.cityCount??accountCities(r).length}</td><td className="max-w-56 whitespace-normal text-xs">{accountCities(r).join("، ")||"نامشخص"}</td>{metrics.map(([k])=><td key={k} className={k==="debt"||k==="damage"?"text-danger":k==="claim"?"text-success":""}>{accountMoney(value(r,k))}</td>)}<td><button className="btn-ghost text-xs" onClick={()=>{choose(r.key);setAccount(null)}}>ریز رسیدها ←</button></td></tr>)}</tbody>
  {rows.length>0&&<tfoot><tr className="bg-navy text-white font-semibold"><td colSpan={3}>جمع {rows.length} طرف حساب</td>{metrics.map(([k])=><td key={k}>{accountMoney(total(k))}</td>)}<td/></tr></tfoot>}</table></div>
  {!rows.length&&<p className="py-10 text-center text-sm text-ink-soft">{loading?"در حال محاسبه…":"طرف حسابی با این شرایط پیدا نشد."}</p>}<p className="border-t border-line p-3 text-xs text-ink-soft">مبالغ ریال. وصول گیرنده مبلغ خالص ثبت‌شده از مسیر باربری است، نه مبلغ ناخالص حدسی؛ خط تیره یعنی اطلاعات قابل استناد نداریم. حساب‌های فاقد ارتباط معتبر با شخص جدا نگه داشته می‌شوند.</p></div>
 </Layout>;
}
