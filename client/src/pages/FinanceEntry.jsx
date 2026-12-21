import { useEffect, useMemo, useState } from "react";
import { HandCoins, Play, Trash2, Plus, Loader2, Inbox } from "lucide-react";
import {AccountLayout as Layout} from "../components/Accounts";
import JalaliDateInput from "../components/JalaliDateInput";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { todayIso, todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// «امور مالی»: ثبت دریافت / پرداخت برای یک طرف‌حساب (فرستنده، باربری یا تخلیه بار).
const KIND_OPTS = [["customers", "ارسال کننده"], ["carriers", "باربری"], ["unloadings", "تخلیه بار"]];
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const TYPE_LABEL = { ACCRUAL: "سفارش", RECEIPT: "دریافت", PAYMENT: "پرداخت" };

export default function FinanceEntry() {
  const defaults = useMemo(() => {
    const jy = todayJalali().jy;
    return { from: jalaliToIso(jy, 1, 1), to: jalaliToIso(jy, 12, jalaliMonthLength(jy, 12)) };
  }, []);
  const [kind, setKind] = useState("customers");
  const [parties, setParties] = useState([]);
  const [partyKey, setPartyKey] = useState("");
  const [partyQ, setPartyQ] = useState("");
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [receiptFilter, setReceiptFilter] = useState("");
  const [entries, setEntries] = useState(null);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState({ entryDate: todayIso(), receiptNo: "", receipt: "", payment: "", trackingCode: "", note: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setParties([]); setPartyKey(""); setPartyQ(""); setEntries(null); setBalance(null);
    api.get(`/admin/finance/parties/${kind}`).then(({ data }) => setParties(data.parties)).catch(() => setErr("خواندن لیست طرف‌حساب ناموفق بود."));
  }, [kind]);

  const party = parties.find((p) => p.key === partyKey) || null;
  const filteredParties = useMemo(() => {
    const n = partyQ.trim();
    return n ? parties.filter((p) => `${p.code} ${p.name}`.includes(n)) : parties;
  }, [parties, partyQ]);

  const run = async (key = partyKey) => {
    if (!key) { setErr("ابتدا طرف حساب را انتخاب کنید."); return; }
    setLoading(true); setErr("");
    try {
      const [{ data: e }, { data: s }] = await Promise.all([
        api.get(`/admin/finance/${kind}/entries`, { params: { partyKey: key, from, to, receiptNo: receiptFilter } }),
        api.get(`/admin/finance/${kind}`, { params: { from, to } }),
      ]);
      setEntries(e.entries);
      setBalance(s.rows.find((r) => r.key === key) || null);
    } catch (ex) { setErr(ex.response?.data?.error || "خواندن اطلاعات ناموفق بود."); }
    finally { setLoading(false); }
  };

  async function save() {
    if (!party) { setErr("ابتدا طرف حساب را انتخاب کنید."); return; }
    const jobs = [];
    if (Number(draft.receipt) > 0) jobs.push("RECEIPT");
    if (Number(draft.payment) > 0) jobs.push("PAYMENT");
    if (!jobs.length) { setErr("مبلغ دریافت یا پرداخت را وارد کنید."); return; }
    setSaving(true); setErr("");
    try {
      for (const t of jobs) {
        await api.post(`/admin/finance/${kind}/entries`, {
          partyKey: party.key, partyName: party.name, entryType: t, amount: t === "RECEIPT" ? draft.receipt : draft.payment,
          entryDate: draft.entryDate, receiptNo: draft.receiptNo, trackingCode: draft.trackingCode, note: draft.note,
        });
      }
      setDraft((d) => ({ ...d, receiptNo: "", receipt: "", payment: "", trackingCode: "", note: "" }));
      await run();
    } catch (ex) { setErr(ex.response?.data?.error || "ثبت ناموفق بود."); }
    finally { setSaving(false); }
  }

  async function del(id) {
    if (!window.confirm("این ردیف حذف شود؟")) return;
    try { await api.delete(`/admin/finance/${kind}/entries/${id}`); await run(); } catch { setErr("حذف ناموفق بود."); }
  }

  const sum = (t) => (entries || []).filter((e) => e.entryType === t).reduce((s, e) => s + e.amount, 0);
  const setD = (k, v) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <Layout wide>
      <div className="relative mb-5 overflow-hidden rounded-xl2 bg-gradient-to-l from-[#128A56] to-[#3DB383] p-5 text-white shadow-bold-sm sm:p-6">
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><HandCoins size={24} /></div>
          <div>
            <h1 className="text-2xl font-extrabold">امور مالی</h1>
            <p className="text-sm opacity-85">ثبت دریافت و پرداخت برای فرستنده، باربری یا تخلیه بار</p>
          </div>
        </div>
      </div>

      {err && <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}

      <div className="mb-4 grid gap-4 rounded-xl2 border border-line bg-white p-4 shadow-card lg:grid-cols-[auto_1fr_auto]">
        <div>
          <div className="label">طرف حساب</div>
          <div className="flex gap-2 lg:flex-col">
            {KIND_OPTS.map(([k, l]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${kind === k ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-accent-soft"}`}>
                <input type="radio" className="hidden" checked={kind === k} onChange={() => setKind(k)} /> {l}
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">انتخاب {KIND_OPTS.find(([k]) => k === kind)[1]}</label>
            <input className="input mb-2" placeholder="جستجوی نام یا کد..." value={partyQ} onChange={(e) => setPartyQ(e.target.value)} />
            <select className="input" value={partyKey} onChange={(e) => { setPartyKey(e.target.value); setEntries(null); setBalance(null); }} size={1}>
              <option value="">— انتخاب —</option>
              {filteredParties.map((p) => <option key={p.key} value={p.key}>{p.code} — {p.name}</option>)}
            </select>
          </div>
          <div><label className="label">از تاریخ</label><JalaliDateInput value={from} onChange={setFrom} /></div>
          <div><label className="label">تا تاریخ</label><JalaliDateInput value={to} onChange={setTo} /></div>
          <div><label className="label">شماره رسید</label><input className="input" dir="ltr" value={receiptFilter} onChange={(e) => setReceiptFilter(e.target.value)} /></div>
        </div>

        <div className="flex items-end">
          <button type="button" onClick={() => run()} disabled={loading || !partyKey} className="btn-primary inline-flex items-center gap-1.5 disabled:opacity-40">
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} اجرا
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="table-modern w-full text-sm">
            <thead>
              <tr>
                <th className="w-14 text-center">حذف</th>
                <th>تاریخ</th>
                <th>شماره رسید / بیجک</th>
                <th>دریافت / سفارش</th>
                <th>پرداخت / سفارش</th>
                <th>کد رهگیری</th>
                <th>توضیحات</th>
              </tr>
            </thead>
            <tbody>
              {(entries || []).map((e) => (
                <tr key={e.id}>
                  <td className="text-center"><button type="button" onClick={() => del(e.id)} className="rounded-lg p-1.5 text-danger hover:bg-danger-soft" title="حذف"><Trash2 size={15} /></button></td>
                  <td className="tabular-nums">{formatIsoDate(e.entryDate)}</td>
                  <td dir="ltr" className="text-right">{e.receiptNo || "—"}</td>
                  <td dir="ltr" className="money-amount tabular-nums text-success text-right">{e.entryType === "RECEIPT" ? fmt(e.amount) : e.entryType === "ACCRUAL" ? <span className="text-gold-dark">{fmt(e.amount)}</span> : ""}</td>
                  <td dir="ltr" className="money-amount tabular-nums text-danger text-right">{e.entryType === "PAYMENT" ? fmt(e.amount) : ""}</td>
                  <td dir="ltr" className="text-right">{e.trackingCode || "—"}</td>
                  <td className="max-w-[260px] truncate">{e.entryType === "ACCRUAL" && <span className="me-1 rounded-full bg-gold-soft px-2 py-0.5 text-[11px] font-bold text-gold-dark">{TYPE_LABEL.ACCRUAL}</span>}{e.note || ""}</td>
                </tr>
              ))}

              {/* ردیف ثبت جدید */}
              <tr className="!bg-accent-soft/60 align-top">
                <td className="text-center"><Plus size={16} className="mx-auto mt-2 text-teal" /></td>
                <td><JalaliDateInput value={draft.entryDate} onChange={(v) => setD("entryDate", v)} /></td>
                <td><input className="input" dir="ltr" value={draft.receiptNo} onChange={(e) => setD("receiptNo", e.target.value)} /></td>
                <td><MoneyInput className="input" value={draft.receipt} onChange={(e) => setD("receipt", e.target.value)} /></td>
                <td><MoneyInput className="input" value={draft.payment} onChange={(e) => setD("payment", e.target.value)} /></td>
                <td><input className="input" dir="ltr" value={draft.trackingCode} onChange={(e) => setD("trackingCode", e.target.value)} /></td>
                <td><input className="input" value={draft.note} onChange={(e) => setD("note", e.target.value)} /></td>
              </tr>
            </tbody>
          </table>
          {entries && entries.length === 0 && (
            <div className="flex flex-col items-center gap-1 py-8 text-ink-soft"><Inbox size={22} /><p className="text-sm font-bold">در این بازه ثبتی نیست.</p></div>
          )}
          {!entries && <p className="py-6 text-center text-sm text-ink-soft">طرف حساب را انتخاب و «اجرا» را بزنید.</p>}
        </div>

        <div className="grid gap-3 border-t border-line bg-bg/50 p-4 sm:grid-cols-[1fr_auto]">
          <div className="grid max-w-xl grid-cols-2 gap-3">
            <div className="col-span-2 flex items-center gap-3 text-sm font-extrabold text-navy">
              <span className="w-24">مجموع :</span>
              <span className="flex-1 rounded-xl border border-line bg-white px-3 py-2 tabular-nums text-success" dir="ltr">{fmt(sum("RECEIPT"))}</span>
              <span className="flex-1 rounded-xl border border-line bg-white px-3 py-2 tabular-nums text-danger" dir="ltr">{fmt(sum("PAYMENT"))}</span>
            </div>
            <div className="col-span-2 flex items-center gap-3 text-sm font-extrabold text-navy">
              <span className="w-24">تسویه حساب :</span>
              <span className="flex-1 rounded-xl bg-success-soft px-3 py-2 tabular-nums text-success" dir="ltr" title={kind === "customers" ? "طلب بارنو" : "مانده طلب"}>{fmt(balance?.claim)}</span>
              <span className="flex-1 rounded-xl bg-danger-soft px-3 py-2 tabular-nums text-danger" dir="ltr" title={kind === "customers" ? "بدهی بارنو" : "مانده بدهی"}>{fmt(balance?.debt)}</span>
            </div>
          </div>
          <div className="flex items-end justify-end gap-2">
            <button type="button" onClick={save} disabled={saving || !partyKey} className="btn-primary inline-flex min-w-[110px] items-center justify-center gap-1.5 disabled:opacity-40">
              {saving ? <Loader2 size={16} className="animate-spin" /> : null} ذخیره
            </button>
          </div>
        </div>
      </div>
    </Layout>
  );
}
