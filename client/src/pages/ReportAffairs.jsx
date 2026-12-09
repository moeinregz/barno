import { useMemo, useState } from "react";
import { ClipboardList, Play, Download, Loader2, Inbox } from "lucide-react";
import ReportShell, { fmt, PAYMENT_TEXT, STATUS_TEXT, STATUS_STYLE, defaultYearRange } from "../components/ReportShell";
import JalaliDateInput from "../components/JalaliDateInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { downloadCsv } from "../utils/csv";
import { todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// گزارش امور مشتریان: فهرست گیرنده‌ها/مرسوله‌ها با فیلتر وضعیت ارسال، شماره رسید، فرستنده، گیرنده، شهر و تلفن.
export default function ReportAffairs() {
  const d = useMemo(() => defaultYearRange(todayJalali, jalaliToIso, jalaliMonthLength), []);
  const [f, setF] = useState({ from: d.from, to: d.to, notSent: true, sent: false, arrived: false, receiptFrom: "", receiptTo: "", sender: "", receiver: "", city: "", phone: "" });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const run = async () => {
    setLoading(true); setErr("");
    try {
      const { data: r } = await api.get("/admin/reports/customer-affairs", {
        params: { ...f, notSent: f.notSent ? "1" : "0", sent: f.sent ? "1" : "0", arrived: f.arrived ? "1" : "0" },
      });
      setData(r);
    } catch (ex) { setErr(ex.response?.data?.error || "تهیه‌ی گزارش ناموفق بود."); }
    finally { setLoading(false); }
  };

  const exportCsv = () => data && downloadCsv("امور-مشتریان.csv",
    ["تاریخ", "شماره فاکتور", "شماره رسید", "فرستنده", "گیرنده", "شهر مقصد", "تلفن گیرنده", "نوع کرایه", "وضعیت", "تعداد", "مبلغ"],
    data.rows.map((r) => [formatIsoDate(r.date), r.invoiceNumber, r.receiptNumber, r.sender, r.receiver, r.city, r.phone, PAYMENT_TEXT[r.payment], STATUS_TEXT[r.status], r.qty, r.total]));

  const Check = ({ k, label }) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-navy"><input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {label}</label>
  );

  return (
    <ReportShell icon={ClipboardList} title="گزارش امور مشتریان" subtitle="مرسوله‌ها بر اساس وضعیت ارسال، شماره رسید، فرستنده، گیرنده و شهر" tone="from-[#7A4FB8] to-[#9C78D4]">
      {err && <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}
      <div className="mb-4 grid gap-4 rounded-xl2 border border-line bg-white p-4 shadow-card lg:grid-cols-[auto_1fr]">
        <div className="flex flex-col gap-2 rounded-2xl bg-bg/70 p-3">
          <Check k="notSent" label="ارسال نشده" /><Check k="sent" label="ارسال شده" /><Check k="arrived" label="به مقصد رسیده" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><label className="label">از تاریخ</label><JalaliDateInput value={f.from} onChange={(v) => set("from", v)} /></div>
          <div><label className="label">تا تاریخ</label><JalaliDateInput value={f.to} onChange={(v) => set("to", v)} /></div>
          <div><label className="label">از شماره رسید</label><input className="input" dir="ltr" value={f.receiptFrom} onChange={(e) => set("receiptFrom", e.target.value)} /></div>
          <div><label className="label">تا شماره رسید</label><input className="input" dir="ltr" value={f.receiptTo} onChange={(e) => set("receiptTo", e.target.value)} /></div>
          <div><label className="label">فرستنده</label><input className="input" value={f.sender} onChange={(e) => set("sender", e.target.value)} /></div>
          <div><label className="label">گیرنده</label><input className="input" value={f.receiver} onChange={(e) => set("receiver", e.target.value)} /></div>
          <div><label className="label">شهر مقصد</label><input className="input" value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
          <div><label className="label">تلفن گیرنده</label><input className="input" dir="ltr" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
            <button type="button" onClick={exportCsv} disabled={!data?.rows.length} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft disabled:opacity-40"><Download size={16} /> خروجی اکسل</button>
            <button type="button" onClick={run} disabled={loading} className="btn-primary inline-flex items-center gap-1.5">{loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} اجرا</button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="table-modern w-full text-sm">
            <thead><tr>
              <th>تاریخ</th><th>شماره فاکتور</th><th>شماره رسید</th><th>فرستنده</th><th>گیرنده</th><th>شهر مقصد</th><th>تلفن گیرنده</th><th>نوع کرایه</th><th>وضعیت</th><th>تعداد</th><th>مبلغ</th>
            </tr></thead>
            <tbody>
              {(data?.rows || []).map((r) => (
                <tr key={r.id}>
                  <td className="tabular-nums">{formatIsoDate(r.date)}</td>
                  <td dir="ltr" className="text-right tabular-nums text-ink-soft">{r.invoiceNumber}</td>
                  <td dir="ltr" className="text-right tabular-nums">{r.receiptNumber || "—"}</td>
                  <td className="font-bold text-navy">{r.sender}</td>
                  <td>{r.receiver}</td>
                  <td>{r.city || "—"}</td>
                  <td dir="ltr" className="text-right tabular-nums">{r.phone || "—"}</td>
                  <td>{PAYMENT_TEXT[r.payment] || r.payment}</td>
                  <td><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLE[r.status]}`}>{STATUS_TEXT[r.status]}</span></td>
                  <td className="tabular-nums">{r.qty}</td>
                  <td dir="ltr" className="text-right money-amount tabular-nums text-navy">{fmt(r.total)}</td>
                </tr>
              ))}
            </tbody>
            {data?.rows.length > 0 && (
              <tfoot><tr className="bg-navy text-white">
                <td colSpan={9} className="px-4 py-3 font-extrabold">سر جمع ({fmt(data.totals.count)} مرسوله)</td>
                <td className="px-4 py-3 font-black tabular-nums">{fmt(data.totals.qty)}</td>
                <td className="px-4 py-3 text-right font-black tabular-nums" dir="ltr">{fmt(data.totals.amount)}</td>
              </tr></tfoot>
            )}
          </table>
          {data && data.rows.length === 0 && <div className="flex flex-col items-center gap-1 py-10 text-ink-soft"><Inbox size={22} /><p className="text-sm font-bold">موردی پیدا نشد.</p></div>}
          {!data && <p className="py-10 text-center text-sm text-ink-soft">شرایط را انتخاب و «اجرا» را بزنید.</p>}
        </div>
      </div>
    </ReportShell>
  );
}
