import { useMemo, useState } from "react";
import { Sparkles, Users, Truck, MapPin, Download, Loader2, Inbox } from "lucide-react";
import ReportShell, { fmt, defaultYearRange } from "../components/ReportShell";
import JalaliDateInput from "../components/JalaliDateInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { downloadCsv } from "../utils/csv";
import { todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// گزارش ویژه: بر اساس بازه‌ی تاریخ فاکتور، سه گزارش جمع‌بندی: فرستنده، باربری، آمار شهرها.
const TYPES = [
  ["sender", "گزارش فرستنده", Users, "فرستنده"],
  ["carrier", "گزارش باربری", Truck, "باربری"],
  ["city", "گزارش آمار شهرها", MapPin, "شهر مقصد"],
];

export default function ReportSpecial() {
  const d = useMemo(() => defaultYearRange(todayJalali, jalaliToIso, jalaliMonthLength), []);
  const [from, setFrom] = useState(d.from);
  const [to, setTo] = useState(d.to);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState("");
  const [err, setErr] = useState("");

  const run = async (type) => {
    setLoading(type); setErr("");
    try {
      const { data: r } = await api.get("/admin/reports/special", { params: { type, from, to } });
      setData(r);
    } catch (ex) { setErr(ex.response?.data?.error || "تهیه‌ی گزارش ناموفق بود."); }
    finally { setLoading(""); }
  };

  const meta = data && TYPES.find(([k]) => k === data.type);
  const max = data ? Math.max(...data.groups.map((g) => g.amount), 1) : 1;

  return (
    <ReportShell icon={Sparkles} title="گزارش ویژه" subtitle="جمع‌بندی فاکتورها بر اساس فرستنده، باربری یا شهر مقصد" tone="from-[#0F766E] to-[#2DA89E]">
      {err && <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl2 border border-line bg-white p-4 shadow-card">
        <div><label className="label">از تاریخ فاکتور</label><JalaliDateInput value={from} onChange={setFrom} /></div>
        <div><label className="label">تا تاریخ فاکتور</label><JalaliDateInput value={to} onChange={setTo} /></div>
        <div className="ms-auto flex flex-wrap gap-2">
          {TYPES.map(([k, label, Icon]) => (
            <button key={k} type="button" onClick={() => run(k)} disabled={!!loading}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-bold transition ${data?.type === k ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:bg-accent-soft"}`}>
              {loading === k ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />} {label}
            </button>
          ))}
        </div>
      </div>

      {!data && <p className="rounded-xl2 border border-line bg-white py-10 text-center text-sm text-ink-soft shadow-card">بازه را انتخاب و یکی از گزارش‌ها را بزنید.</p>}

      {data && (
        <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
          <div className="flex items-center gap-3 border-b border-line bg-bg/60 px-4 py-3">
            <div>
              <h2 className="text-base font-extrabold text-navy">{meta[1]}</h2>
              <p className="text-xs text-ink-soft">از {formatIsoDate(from)} تا {formatIsoDate(to)}</p>
            </div>
            <button type="button" className="ms-auto inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-bold text-navy hover:bg-accent-soft"
              onClick={() => downloadCsv(`${meta[1]}.csv`, [meta[3], "تعداد فاکتور", "تعداد مرسوله", "تعداد کالا", "پیش‌کرایه", "پس‌کرایه", "جمع کل", "سهم (٪)"],
                data.groups.map((g) => [g.name, g.invoices, g.parcels, g.qty, g.prepaid, g.postpaid, g.amount, g.share.toFixed(1)]))}>
              <Download size={15} /> اکسل
            </button>
          </div>
          {data.groups.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-10 text-ink-soft"><Inbox size={22} /><p className="text-sm font-bold">داده‌ای در این بازه نیست.</p></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-modern w-full text-sm">
                <thead><tr><th>{meta[3]}</th><th>تعداد فاکتور</th><th>تعداد مرسوله</th><th>تعداد کالا</th><th>پیش‌کرایه</th><th>پس‌کرایه</th><th>جمع کل</th><th className="min-w-[160px]">سهم</th></tr></thead>
                <tbody>
                  {data.groups.map((g) => (
                    <tr key={g.name}>
                      <td className="font-extrabold text-navy">{g.name}</td>
                      <td className="tabular-nums">{g.invoices}</td><td className="tabular-nums">{g.parcels}</td><td className="tabular-nums">{g.qty}</td>
                      <td dir="ltr" className="text-right tabular-nums">{fmt(g.prepaid)}</td><td dir="ltr" className="text-right tabular-nums">{fmt(g.postpaid)}</td>
                      <td dir="ltr" className="text-right money-amount tabular-nums text-navy">{fmt(g.amount)}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-accent-soft"><div className="h-full rounded-full bg-gradient-to-l from-teal to-accent-dark" style={{ width: `${Math.max((g.amount / max) * 100, 2)}%` }} /></div>
                          <span className="w-12 text-xs tabular-nums text-ink-soft">{g.share.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="bg-navy text-white">
                  <td className="px-4 py-3 font-extrabold">سر جمع ({data.groups.length})</td>
                  <td className="px-4 py-3 tabular-nums">{fmt(data.totals.invoices)}</td><td className="px-4 py-3 tabular-nums">{fmt(data.totals.parcels)}</td><td className="px-4 py-3 tabular-nums">{fmt(data.totals.qty)}</td>
                  <td className="px-4 py-3 text-right tabular-nums" dir="ltr">{fmt(data.totals.prepaid)}</td><td className="px-4 py-3 text-right tabular-nums" dir="ltr">{fmt(data.totals.postpaid)}</td>
                  <td className="px-4 py-3 text-right font-black tabular-nums" dir="ltr">{fmt(data.totals.amount)}</td><td />
                </tr></tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </ReportShell>
  );
}
