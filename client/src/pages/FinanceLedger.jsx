import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Users, Truck, Warehouse, Play, Search, HandCoins, X, Trash2, Loader2, CheckSquare, Square, Inbox, TrendingUp, TrendingDown,
} from "lucide-react";
import Layout from "../components/Layout";
import JalaliDateInput from "../components/JalaliDateInput";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { todayIso, todayJalali, jalaliToIso, jalaliMonthLength } from "../utils/jalali";

// طلب و بدهی مشتریان / باربری‌ها / تخلیه بارها (فقط ادمین).
const KINDS = {
  customers: {
    title: "طلب و بدهی مشتریان (فرستندگان)", short: "مشتریان", icon: Users, tone: "from-[#7A4FB8] to-[#9C78D4]",
    accrualLabel: "جمع پرداختی / سفارش", settledLabel: "جمع دریافتی / سفارش", claimLabel: "طلب بارنو", debtLabel: "بدهی بارنو",
    settleHint: "دریافت = پولی که از مشتری گرفته‌اید ؛ پرداخت = پولی که به مشتری برگردانده‌اید.",
    cols: [["code", "کد", "code"], ["name", "نام مشتری", "name"]],
  },
  carriers: {
    title: "طلب و بدهی باربری‌ها", short: "باربری‌ها", icon: Truck, tone: "from-[#0E2138] to-[#1D3A61]",
    accrualLabel: "جمع دریافت / سفارش", settledLabel: "جمع پرداخت / سفارش", claimLabel: "مانده طلب", debtLabel: "مانده بدهی",
    settleHint: "پرداخت = پولی که به باربری داده‌اید ؛ دریافت = پولی که از باربری گرفته‌اید.",
    cols: [["code", "کد باربری", "code"], ["name", "نام باربری", "name"], ["cityCode", "کد شهر", "code"], ["cityName", "نام شهر", "name"]],
    side: "نام باربری",
  },
  unloadings: {
    title: "طلب و بدهی تخلیه بارها", short: "تخلیه بارها", icon: Warehouse, tone: "from-[#C27A1E] to-[#E3A04B]",
    accrualLabel: "جمع دریافت / سفارش", settledLabel: "جمع پرداخت / سفارش", claimLabel: "مانده طلب", debtLabel: "مانده بدهی",
    settleHint: "پرداخت = پولی که به تخلیه بار داده‌اید ؛ دریافت = پولی که از تخلیه بار گرفته‌اید.",
    cols: [["code", "کد", "code"], ["name", "نام باربری", "name"], ["unloadName", "نام تخلیه بار", "name"], ["cityCode", "کد شهر", "code"], ["cityName", "نام شهر", "name"]],
    side: "نام باربری",
  },
};

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const ENTRY_LABEL = { ACCRUAL: "ثبت سفارش دستی", RECEIPT: "دریافت", PAYMENT: "پرداخت" };

function Money({ value, tone }) {
  if (!value) return <span className="text-ink-soft/40" dir="ltr">0</span>;
  return <span dir="ltr" className={`money-amount tabular-nums ${tone || "text-navy"}`}>{fmt(value)}</span>;
}

function SettleModal({ kind, cfg, row, from, to, onClose, onChanged }) {
  const [entries, setEntries] = useState(null);
  const [form, setForm] = useState({ entryType: kind === "customers" ? "RECEIPT" : "PAYMENT", amount: "", entryDate: todayIso(), note: "" });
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
      setForm((x) => ({ ...x, amount: "", note: "" }));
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-darker/50 backdrop-blur-sm p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-2xl my-4 overflow-hidden rounded-xl2 bg-white shadow-bold-lg">
        <div className={`flex items-center gap-3 bg-gradient-to-l ${cfg.tone} px-5 py-4 text-white`}>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20"><Icon size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs opacity-80">دریافت / پرداخت</div>
            <h2 className="truncate text-lg font-extrabold">{row.name}{row.unloadName ? ` — ${row.unloadName}` : ""}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-white/20" aria-label="بستن"><X size={18} /></button>
        </div>

        <div className="space-y-4 bg-bg/40 p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[[cfg.accrualLabel, row.accrual], [cfg.settledLabel, row.settled], [cfg.claimLabel, row.claim, "text-success"], [cfg.debtLabel, row.debt, "text-danger"]].map(([l, v, t]) => (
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
                  <option value="RECEIPT">دریافت</option>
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
            <div className="border-b border-line bg-bg/60 px-4 py-2 text-xs font-extrabold text-navy">سوابق این بازه</div>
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
                    <span className="min-w-0 flex-1 truncate text-xs text-ink-soft">{en.note || ""}</span>
                    <Money value={en.amount} />
                    <button type="button" onClick={() => del(en.id)} className="rounded-lg p-1.5 text-danger hover:bg-danger-soft" title="حذف"><Trash2 size={15} /></button>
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
  const { kind = "customers" } = useParams();
  const cfg = KINDS[kind] || KINDS.customers;
  const curKind = KINDS[kind] ? kind : "customers";

  const defaults = useMemo(() => {
    const jy = todayJalali().jy;
    return { from: jalaliToIso(jy, 1, 1), to: jalaliToIso(jy, 12, jalaliMonthLength(jy, 12)) };
  }, []);
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const [excluded, setExcluded] = useState(() => new Set()); // نام‌های باربریِ بی‌تیک (ستون کناری)
  const [modalRow, setModalRow] = useState(null);

  const run = async () => {
    setLoading(true); setError("");
    try {
      const { data: d } = await api.get(`/admin/finance/${curKind}`, { params: { from, to } });
      setData(d);
    } catch (ex) { setError(ex.response?.data?.error || "خواندن اطلاعات ناموفق بود."); }
    finally { setLoading(false); }
  };
  useEffect(() => { setData(null); setExcluded(new Set()); setQ(""); run(); /* eslint-disable-next-line */ }, [curKind]);

  const sideNames = useMemo(() => (data ? [...new Set(data.rows.map((r) => r.name))].sort((a, b) => a.localeCompare(b, "fa")) : []), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = q.trim();
    return data.rows.filter((r) => {
      if (onlyActive && !r.accrual && !r.settled && !r.claim && !r.debt && !r.entries) return false;
      if (cfg.side && excluded.has(r.name)) return false;
      if (needle && ![r.code, r.name, r.cityName, r.unloadName].some((v) => String(v || "").includes(needle))) return false;
      return true;
    });
  }, [data, q, onlyActive, excluded, cfg.side]);

  const totals = useMemo(() => rows.reduce((t, r) => ({
    accrual: t.accrual + r.accrual, settled: t.settled + r.settled, claim: t.claim + r.claim, debt: t.debt + r.debt,
  }), { accrual: 0, settled: 0, claim: 0, debt: 0 }), [rows]);

  const Icon = cfg.icon;
  const allChecked = sideNames.length > 0 && excluded.size === 0;
  const toggleName = (n) => setExcluded((s) => { const x = new Set(s); x.has(n) ? x.delete(n) : x.add(n); return x; });

  return (
    <Layout wide>
      <div className={`relative mb-5 overflow-hidden rounded-xl2 bg-gradient-to-l ${cfg.tone} p-5 text-white shadow-bold-sm sm:p-6`}>
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><Icon size={24} /></div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold">{cfg.title}</h1>
            <p className="text-sm opacity-85">گزارش طلب و بدهی در بازه‌ی انتخابی؛ برای ثبت دریافت/پرداخت روی هر ردیف بزنید.</p>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(KINDS).map(([k, c]) => {
          const I = c.icon;
          return (
            <Link key={k} to={`/finance/${k}`} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition ${k === curKind ? "border-navy bg-navy text-white shadow-bold-navy" : "border-line bg-white text-navy hover:bg-accent-soft"}`}>
              <I size={16} /> {c.short}
            </Link>
          );
        })}
      </div>

      {error && <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl2 border border-line bg-white p-4 shadow-card">
        <div><label className="label">از تاریخ</label><JalaliDateInput value={from} onChange={setFrom} /></div>
        <div><label className="label">تا تاریخ</label><JalaliDateInput value={to} onChange={setTo} /></div>
        <button type="button" onClick={run} disabled={loading} className="btn-primary inline-flex items-center gap-1.5">
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} اجرا
        </button>
        <div className="relative ms-auto min-w-[200px] max-w-xs flex-1">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="input ps-9" placeholder="جستجو..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-navy">
          <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} /> فقط ردیف‌های دارای گردش
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0 overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  {cfg.cols.map(([k, label]) => <th key={k}>{label}</th>)}
                  <th>{cfg.accrualLabel}</th>
                  <th>{cfg.settledLabel}</th>
                  <th>{curKind === "customers" ? cfg.claimLabel : cfg.debtLabel}</th>
                  <th>{curKind === "customers" ? cfg.debtLabel : cfg.claimLabel}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={`cursor-pointer ${modalRow?.key === r.key ? "!bg-accent-soft" : ""}`} onClick={() => setModalRow(r)}>
                    {cfg.cols.map(([k, , type], i) => (
                      <td key={k} className={type === "code" ? "tabular-nums text-ink-soft" : i === 1 ? "font-extrabold text-navy" : ""}>{r[k] ?? "—"}</td>
                    ))}
                    <td><Money value={r.accrual} /></td>
                    <td><Money value={r.settled} /></td>
                    {curKind === "customers"
                      ? (<><td><Money value={r.claim} tone="text-success" /></td><td><Money value={r.debt} tone="text-danger" /></td></>)
                      : (<><td><Money value={r.debt} tone="text-danger" /></td><td><Money value={r.claim} tone="text-success" /></td></>)}
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-navy text-white">
                    <td colSpan={cfg.cols.length} className="px-4 py-3 text-sm font-extrabold">سر جمع ({rows.length} ردیف)</td>
                    <td className="px-4 py-3 font-black tabular-nums" dir="ltr">{fmt(totals.accrual)}</td>
                    <td className="px-4 py-3 font-black tabular-nums" dir="ltr">{fmt(totals.settled)}</td>
                    <td className="px-4 py-3 font-black tabular-nums" dir="ltr">{fmt(curKind === "customers" ? totals.claim : totals.debt)}</td>
                    <td className="px-4 py-3 font-black tabular-nums" dir="ltr">{fmt(curKind === "customers" ? totals.debt : totals.claim)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {!loading && rows.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-14 text-ink-soft">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-dark"><Inbox size={26} /></div>
              <p className="text-sm font-bold">{data ? "ردیفی با این شرایط نیست." : "برای دیدن گزارش «اجرا» را بزنید."}</p>
              {data && curKind !== "customers" && <p className="max-w-md text-center text-xs">باربری‌ها و تخلیه بارها از «اطلاعات پایه» خوانده می‌شوند و بدهی سفارش‌ها با «ثبت سفارش / بدهکاری دستی» وارد می‌شود.</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-bg/40 px-4 py-3">
            <button
              type="button"
              disabled={!modalRow}
              onClick={() => modalRow && setModalRow({ ...modalRow })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft disabled:opacity-40"
            >
              <HandCoins size={16} /> دریافت / پرداخت
            </button>
            <span className="text-[11px] text-ink-soft">یک ردیف را انتخاب کنید یا روی آن بزنید.</span>
            <span className="ms-auto flex items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1 text-success"><TrendingUp size={14} /> طلب‌ها</span>
              <span className="inline-flex items-center gap-1 text-danger"><TrendingDown size={14} /> بدهی‌ها</span>
            </span>
          </div>
        </div>

        {cfg.side && data && (
          <aside className="w-full overflow-hidden rounded-xl2 border border-line bg-white shadow-card lg:w-64">
            <button type="button" className="flex w-full items-center gap-2 border-b border-line bg-bg/60 px-4 py-3 text-sm font-extrabold text-navy" onClick={() => setExcluded(allChecked ? new Set(sideNames) : new Set())}>
              {allChecked ? <CheckSquare size={16} className="text-teal" /> : <Square size={16} />} انتخاب همه‌ی باربری‌ها
            </button>
            <ul className="max-h-[480px] overflow-y-auto">
              {sideNames.map((n) => (
                <li key={n}>
                  <label className="flex cursor-pointer items-center gap-2 px-4 py-2 text-sm text-ink hover:bg-accent-soft/60">
                    <input type="checkbox" checked={!excluded.has(n)} onChange={() => toggleName(n)} /> <span className="truncate">{n}</span>
                  </label>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {modalRow && (
        <SettleModal
          key={modalRow.key} kind={curKind} cfg={cfg} row={modalRow} from={from} to={to}
          onClose={() => setModalRow(null)}
          onChanged={async () => {
            const { data: d } = await api.get(`/admin/finance/${curKind}`, { params: { from, to } });
            setData(d);
            const fresh = d.rows.find((r) => r.key === modalRow.key);
            if (fresh) setModalRow(fresh);
          }}
        />
      )}
    </Layout>
  );
}
