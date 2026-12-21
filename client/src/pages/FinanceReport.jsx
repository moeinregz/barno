import { useEffect, useMemo, useState } from "react";
import { BookOpen, Play, Printer, Loader2, Inbox } from "lucide-react";
import {AccountLayout as Layout} from "../components/Accounts";
import JalaliDateInput from "../components/JalaliDateInput";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// «گزارشات مالی» = دفتر حساب. حساب کل: همه‌ی طرف‌حساب‌ها ؛ حساب معین: یک نوع (فرستنده/باربری/تخلیه بار) ؛ لایه آخر: یک طرف‌حساب.
const LEVELS = [["all", "حساب کل"], ["kind", "حساب معین"], ["party", "لایه آخر"]];
const KINDS = [["customers", "فرستندگان (مشتریان)"], ["carriers", "باربری‌ها"], ["unloadings", "تخلیه بارها"]];
const ORDERS = [["normal", "عادی"], ["asc-credit", "صعودی - بستانکار"], ["desc-credit", "نزولی - بستانکار"], ["asc-debit", "صعودی - بدهکار"], ["desc-debit", "نزولی - بدهکار"]];
const fmt = (n) => (n ? Number(n).toLocaleString("en-US") : "0");

function Side({ debit, credit }) {
  if (!debit && !credit) return <span className="text-ink-soft/40">0</span>;
  return debit ? <span className="text-danger">{fmt(debit)} <small>بد</small></span> : <span className="text-success">{fmt(credit)} <small>بس</small></span>;
}

export default function FinanceReport() {
  const defaults = useMemo(() => {
    const jy = todayJalali().jy;
    return { from: jalaliToIso(jy, 1, 1), to: jalaliToIso(jy, 12, jalaliMonthLength(jy, 12)) };
  }, []);
  const [level, setLevel] = useState("all");
  const [kind, setKind] = useState("customers");
  const [parties, setParties] = useState([]);
  const [partyKey, setPartyKey] = useState("");
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [showDebit, setShowDebit] = useState(true);
  const [showCredit, setShowCredit] = useState(true);
  const [showOpening, setShowOpening] = useState(true);
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [order, setOrder] = useState("normal");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setPartyKey(""); setParties([]);
    if (level === "party") api.get(`/admin/finance/parties/${kind}`).then(({ data: d }) => setParties(d.parties)).catch(() => {});
  }, [level, kind]);

  const run = async () => {
    if (level === "party" && !partyKey) { setErr("طرف حساب را انتخاب کنید."); return; }
    setLoading(true); setErr("");
    try {
      const { data: d } = await api.get("/admin/finance/ledger", {
        params: {
          kind: level === "all" ? "" : kind, partyKey: level === "party" ? partyKey : "", from, to,
          showDebit: showDebit ? "1" : "0", showCredit: showCredit ? "1" : "0", minAmount, maxAmount, order,
        },
      });
      setData(d);
    } catch (ex) { setErr(ex.response?.data?.error || "خواندن دفتر ناموفق بود."); }
    finally { setLoading(false); }
  };

  const wide = level !== "party";

  return (
    <Layout wide>
      <div className="print:hidden relative mb-5 overflow-hidden rounded-xl2 bg-gradient-to-l from-[#0E2138] via-[#1D3A61] to-[#2C5490] p-5 text-white shadow-bold-sm sm:p-6">
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><BookOpen size={24} /></div>
          <div>
            <h1 className="text-2xl font-extrabold">گزارشات مالی — دفتر حساب</h1>
            <p className="text-sm opacity-85">گردش بدهکار / بستانکار و مانده‌ی هر حساب در بازه‌ی انتخابی</p>
          </div>
        </div>
      </div>

      {err && <div className="print:hidden mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}

      <div className="print:hidden mb-4 grid gap-4 rounded-xl2 border border-line bg-white p-4 shadow-card lg:grid-cols-[auto_1fr]">
        <div className="flex gap-2 lg:flex-col">
          {LEVELS.map(([k, l]) => (
            <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${level === k ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-accent-soft"}`}>
              <input type="radio" className="hidden" checked={level === k} onChange={() => setLevel(k)} /> {l}
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {level !== "all" && (
            <div>
              <label className="label">نوع حساب</label>
              <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </div>
          )}
          {level === "party" && (
            <div className="sm:col-span-2">
              <label className="label">حساب مورد نظر را انتخاب کنید</label>
              <select className="input" value={partyKey} onChange={(e) => setPartyKey(e.target.value)}>
                <option value="">— انتخاب —</option>
                {parties.map((p) => <option key={p.key} value={p.key}>{p.code} — {p.name}</option>)}
              </select>
            </div>
          )}
          <div><label className="label">از تاریخ</label><JalaliDateInput value={from} onChange={setFrom} /></div>
          <div><label className="label">تا تاریخ</label><JalaliDateInput value={to} onChange={setTo} /></div>
          <div><label className="label">حد پایین مبلغ</label><MoneyInput className="input" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} /></div>
          <div><label className="label">حد بالای مبلغ</label><MoneyInput className="input" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} /></div>
          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex items-center gap-1.5 text-sm font-bold text-navy"><input type="checkbox" checked={showDebit} onChange={(e) => setShowDebit(e.target.checked)} /> بدهکار</label>
            <label className="flex items-center gap-1.5 text-sm font-bold text-navy"><input type="checkbox" checked={showCredit} onChange={(e) => setShowCredit(e.target.checked)} /> بستانکار</label>
            <label className="flex items-center gap-1.5 text-sm font-bold text-navy"><input type="checkbox" checked={showOpening} onChange={(e) => setShowOpening(e.target.checked)} /> مانده از قبل نمایش داده شود</label>
            <span className="mx-2 h-5 w-px bg-line" />
            {ORDERS.map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-ink-soft">
                <input type="radio" checked={order === k} onChange={() => setOrder(k)} /> {l}
              </label>
            ))}
            <div className="ms-auto flex gap-2">
              <button type="button" onClick={() => window.print()} disabled={!data} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft disabled:opacity-40"><Printer size={16} /> چاپ دفتر</button>
              <button type="button" onClick={run} disabled={loading} className="btn-primary inline-flex items-center gap-1.5">{loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} اجرا</button>
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
        {data && showOpening && (
          <div className="flex flex-wrap items-center gap-4 border-b border-line bg-bg/60 px-4 py-3 text-sm">
            <span className="font-extrabold text-navy">مانده از قبل</span>
            <span>بدهکار: <b className="tabular-nums text-danger" dir="ltr">{fmt(data.opening.debit)}</b></span>
            <span>بستانکار: <b className="tabular-nums text-success" dir="ltr">{fmt(data.opening.credit)}</b></span>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="table-modern w-full text-sm">
            <thead>
              <tr>
                <th>ش سند</th><th>تاریخ سند</th>{wide && <th>طرف حساب</th>}<th>شرح</th>
                <th>بدهکار</th><th>بستانکار</th><th>مانده</th>
              </tr>
            </thead>
            <tbody>
              {(data?.rows || []).map((r, i) => (
                <tr key={i}>
                  <td dir="ltr" className="text-right tabular-nums text-ink-soft">{r.docNo}</td>
                  <td className="tabular-nums">{formatIsoDate(r.date)}</td>
                  {wide && <td className="font-bold text-navy">{r.party} <small className="font-normal text-ink-soft">({r.kind})</small></td>}
                  <td className="max-w-[320px] truncate">{r.desc}</td>
                  <td dir="ltr" className="text-right money-amount tabular-nums text-danger">{r.debit ? fmt(r.debit) : ""}</td>
                  <td dir="ltr" className="text-right money-amount tabular-nums text-success">{r.credit ? fmt(r.credit) : ""}</td>
                  <td dir="ltr" className="text-right tabular-nums font-bold"><Side debit={r.balance > 0 ? r.balance : 0} credit={r.balance < 0 ? -r.balance : 0} /></td>
                </tr>
              ))}
            </tbody>
            {data && data.rows.length > 0 && (
              <tfoot>
                <tr className="bg-navy text-white">
                  <td colSpan={wide ? 4 : 3} className="px-4 py-3 font-extrabold">جمع کل عملیات ({data.rows.length} ردیف)</td>
                  <td className="px-4 py-3 text-right font-black tabular-nums" dir="ltr">{fmt(data.totals.debit)}</td>
                  <td className="px-4 py-3 text-right font-black tabular-nums" dir="ltr">{fmt(data.totals.credit)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
          {data && data.rows.length === 0 && (
            <div className="flex flex-col items-center gap-1 py-10 text-ink-soft"><Inbox size={22} /><p className="text-sm font-bold">گردشی با این شرایط نیست.</p></div>
          )}
          {!data && <p className="py-10 text-center text-sm text-ink-soft">شرایط را انتخاب و «اجرا» را بزنید.</p>}
        </div>
        {data && (
          <div className="flex flex-wrap items-center gap-4 border-t border-line bg-bg/60 px-4 py-3 text-sm">
            <span className="font-extrabold text-navy">مانده نهایی</span>
            <span>بدهکار: <b className="tabular-nums text-danger" dir="ltr">{fmt(data.final.debit)}</b></span>
            <span>بستانکار: <b className="tabular-nums text-success" dir="ltr">{fmt(data.final.credit)}</b></span>
            {data.truncated && <span className="text-xs text-gold-dark">فقط ۵٬۰۰۰ ردیف اول نمایش داده شد؛ بازه را کوچک‌تر کنید.</span>}
          </div>
        )}
      </div>
    </Layout>
  );
}
