import { useEffect, useMemo, useState } from "react";
import { FileText, Play, Download, Printer, Sigma, Loader2, Inbox } from "lucide-react";
import ReportShell, { fmt, PAYMENT_TEXT, defaultYearRange } from "../components/ReportShell";
import JalaliDateInput from "../components/JalaliDateInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { downloadCsv } from "../utils/csv";
import { todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// صورت‌حساب مشتریان: صورت‌حساب یک شرکت (فرستنده) در بازه + «سرجمع فاکتورهای کل» برای همه‌ی فرستنده‌ها.
const FREIGHT = [["PREPAID", "پیش‌کرایه"], ["POSTPAID", "پس‌کرایه"], ["BOTH", "هر دو"]];

export default function ReportStatement() {
  const d = useMemo(() => defaultYearRange(todayJalali, jalaliToIso, jalaliMonthLength), []);
  const [sender, setSender] = useState("");
  const [names, setNames] = useState([]);
  const [from, setFrom] = useState(d.from);
  const [to, setTo] = useState(d.to);
  const [freight, setFreight] = useState("PREPAID");
  const [merged, setMerged] = useState(true);
  const [data, setData] = useState(null); // {mode:"statement"|"totals", ...}
  const [loading, setLoading] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/admin/finance/parties/customers").then(({ data: r }) => setNames(r.parties.map((p) => p.name))).catch(() => {}); }, []);

  const run = async () => {
    setLoading("run"); setErr("");
    try {
      const { data: r } = await api.get("/admin/reports/statement", { params: { sender, from, to, freight } });
      setData({ mode: "statement", ...r });
    } catch (ex) { setErr(ex.response?.data?.error || "تهیه‌ی صورت‌حساب ناموفق بود."); }
    finally { setLoading(""); }
  };
  const runTotals = async () => {
    setLoading("totals"); setErr("");
    try {
      const { data: r } = await api.get("/admin/reports/statement-totals", { params: { from, to, freight } });
      setData({ mode: "totals", ...r });
    } catch (ex) { setErr(ex.response?.data?.error || "تهیه‌ی گزارش ناموفق بود."); }
    finally { setLoading(""); }
  };

  const allRows = data?.mode === "statement" ? data.invoices.flatMap((i) => i.rows) : [];

  const exportCsv = () => {
    if (data?.mode === "statement") {
      downloadCsv(`صورتحساب-${sender}.csv`, ["شماره فاکتور", "تاریخ", "شماره رسید", "گیرنده", "شهر مقصد", "نوع کرایه", "تعداد", "مبلغ"],
        allRows.map((r) => [r.invoiceNumber, formatIsoDate(r.date), r.receiptNumber, r.receiver, r.city, PAYMENT_TEXT[r.payment], r.qty, r.total]));
    } else if (data?.mode === "totals") {
      downloadCsv("سرجمع-فاکتورها.csv", ["فرستنده", "تعداد فاکتور", "تعداد مرسوله", "پیش‌کرایه", "پس‌کرایه", "جمع کل"],
        data.groups.map((g) => [g.name, g.invoices, g.parcels, g.prepaid, g.postpaid, g.amount]));
    }
  };

  const Tr = ({ r }) => (
    <tr>
      <td dir="ltr" className="text-right tabular-nums text-ink-soft">{r.invoiceNumber}</td>
      <td className="tabular-nums">{formatIsoDate(r.date)}</td>
      <td dir="ltr" className="text-right tabular-nums">{r.receiptNumber || "—"}</td>
      <td className="font-bold text-navy">{r.receiver}</td>
      <td>{r.city || "—"}</td>
      <td>{PAYMENT_TEXT[r.payment]}</td>
      <td className="tabular-nums">{r.qty}</td>
      <td dir="ltr" className="text-right money-amount tabular-nums text-navy">{fmt(r.total)}</td>
    </tr>
  );
  const Head = () => (<thead><tr><th>شماره فاکتور</th><th>تاریخ</th><th>شماره رسید</th><th>گیرنده</th><th>شهر مقصد</th><th>نوع کرایه</th><th>تعداد</th><th>مبلغ</th></tr></thead>);

  return (
    <ReportShell icon={FileText} title="صورت‌حساب مشتریان" subtitle="صورت‌حساب هر فرستنده در بازه‌ی زمانی، به تفکیک پیش‌کرایه و پس‌کرایه" tone="from-[#C27A1E] to-[#E3A04B]">
      {err && <div className="print:hidden mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}

      <div className="print:hidden mb-4 grid gap-4 rounded-xl2 border border-line bg-white p-4 shadow-card md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="label">نام شرکت (فرستنده)</label>
          <input className="input" list="stmt-senders" value={sender} onChange={(e) => setSender(e.target.value)} placeholder="نام فرستنده را بنویسید یا انتخاب کنید" />
          <datalist id="stmt-senders">{names.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
        <div><label className="label">از تاریخ</label><JalaliDateInput value={from} onChange={setFrom} /></div>
        <div><label className="label">تا تاریخ</label><JalaliDateInput value={to} onChange={setTo} /></div>
        <div>
          <div className="label">نوع کرایه</div>
          <div className="flex flex-wrap gap-2">
            {FREIGHT.map(([k, l]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${freight === k ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-accent-soft"}`}>
                <input type="radio" className="hidden" checked={freight === k} onChange={() => setFreight(k)} /> {l}
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-col justify-end gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-navy"><input type="checkbox" checked={merged} onChange={(e) => setMerged(e.target.checked)} /> مرج شده (همه‌ی فاکتورها در یک جدول)</label>
        </div>
        <div className="md:col-span-2 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={runTotals} disabled={!!loading} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft">
            {loading === "totals" ? <Loader2 size={16} className="animate-spin" /> : <Sigma size={16} />} سرجمع فاکتورهای کل
          </button>
          <button type="button" onClick={exportCsv} disabled={!data} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft disabled:opacity-40"><Download size={16} /> خروجی اکسل</button>
          <button type="button" onClick={() => window.print()} disabled={!data} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft disabled:opacity-40"><Printer size={16} /> چاپ</button>
          <button type="button" onClick={run} disabled={!!loading} className="btn-primary inline-flex items-center gap-1.5">{loading === "run" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} اجرا</button>
        </div>
      </div>

      {!data && <p className="rounded-xl2 border border-line bg-white py-10 text-center text-sm text-ink-soft shadow-card">فرستنده را وارد و «اجرا» را بزنید، یا «سرجمع فاکتورهای کل» را بزنید.</p>}

      {data?.mode === "statement" && (
        <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
          <div className="border-b border-line bg-bg/60 px-4 py-3">
            <h2 className="text-base font-extrabold text-navy">صورت‌حساب {sender}</h2>
            <p className="text-xs text-ink-soft">از {formatIsoDate(from)} تا {formatIsoDate(to)} — {FREIGHT.find(([k]) => k === freight)[1]}</p>
          </div>
          {allRows.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-10 text-ink-soft"><Inbox size={22} /><p className="text-sm font-bold">فاکتوری در این بازه نیست.</p></div>
          ) : merged ? (
            <div className="overflow-x-auto"><table className="table-modern w-full text-sm"><Head /><tbody>{allRows.map((r) => <Tr key={r.id} r={r} />)}</tbody></table></div>
          ) : (
            data.invoices.map((inv) => (
              <div key={inv.invoiceNumber} className="border-b border-line last:border-0">
                <div className="flex items-center gap-3 bg-accent-soft/60 px-4 py-2 text-sm font-extrabold text-navy">
                  <span>فاکتور {inv.invoiceNumber}</span><span className="text-xs font-normal text-ink-soft">{formatIsoDate(inv.date)}</span>
                  <span className="ms-auto tabular-nums" dir="ltr">{fmt(inv.total)}</span>
                </div>
                <div className="overflow-x-auto"><table className="table-modern w-full text-sm"><Head /><tbody>{inv.rows.map((r) => <Tr key={r.id} r={r} />)}</tbody></table></div>
              </div>
            ))
          )}
          {allRows.length > 0 && (
            <div className="grid gap-2 border-t border-line bg-navy p-4 text-sm text-white sm:grid-cols-5">
              <div><div className="text-[11px] opacity-70">تعداد فاکتور</div><b className="tabular-nums">{fmt(data.totals.invoices)}</b></div>
              <div><div className="text-[11px] opacity-70">تعداد مرسوله</div><b className="tabular-nums">{fmt(data.totals.parcels)}</b></div>
              <div><div className="text-[11px] opacity-70">پیش‌کرایه</div><b className="tabular-nums" dir="ltr">{fmt(data.totals.prepaid)}</b></div>
              <div><div className="text-[11px] opacity-70">پس‌کرایه</div><b className="tabular-nums" dir="ltr">{fmt(data.totals.postpaid)}</b></div>
              <div><div className="text-[11px] opacity-70">جمع کل</div><b className="text-lg tabular-nums" dir="ltr">{fmt(data.totals.amount)}</b></div>
            </div>
          )}
        </div>
      )}

      {data?.mode === "totals" && (
        <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
          <div className="border-b border-line bg-bg/60 px-4 py-3"><h2 className="text-base font-extrabold text-navy">سرجمع فاکتورهای کل</h2><p className="text-xs text-ink-soft">از {formatIsoDate(from)} تا {formatIsoDate(to)}</p></div>
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead><tr><th>فرستنده</th><th>تعداد فاکتور</th><th>تعداد مرسوله</th><th>پیش‌کرایه</th><th>پس‌کرایه</th><th>جمع کل</th></tr></thead>
              <tbody>
                {data.groups.map((g) => (
                  <tr key={g.name}>
                    <td className="font-extrabold text-navy">{g.name}</td><td className="tabular-nums">{g.invoices}</td><td className="tabular-nums">{g.parcels}</td>
                    <td dir="ltr" className="text-right tabular-nums">{fmt(g.prepaid)}</td><td dir="ltr" className="text-right tabular-nums">{fmt(g.postpaid)}</td>
                    <td dir="ltr" className="text-right money-amount tabular-nums text-navy">{fmt(g.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="bg-navy text-white">
                <td className="px-4 py-3 font-extrabold">سر جمع</td><td className="px-4 py-3 tabular-nums">{fmt(data.totals.invoices)}</td><td className="px-4 py-3 tabular-nums">{fmt(data.totals.parcels)}</td>
                <td className="px-4 py-3 text-right tabular-nums" dir="ltr">{fmt(data.totals.prepaid)}</td><td className="px-4 py-3 text-right tabular-nums" dir="ltr">{fmt(data.totals.postpaid)}</td>
                <td className="px-4 py-3 text-right font-black tabular-nums" dir="ltr">{fmt(data.totals.amount)}</td>
              </tr></tfoot>
            </table>
          </div>
        </div>
      )}
    </ReportShell>
  );
}
