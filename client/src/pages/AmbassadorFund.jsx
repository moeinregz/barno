import { Schedule, Settlement } from "../components/Settlement";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {AccountLayout as Layout} from "../components/Accounts";
import api from "../api/axios";
import { formatDate } from "../stages";
import { toLatinDigits } from "../utils/digits";

const money = value => value.toLocaleString("fa-IR");
const norm = value => toLatinDigits(String(value ?? "")).replace(/[يى]/g,"ی").replace(/ك/g,"ک").trim();
const total = rows => rows.reduce((sum, row) => sum + row.amount, 0);

export default function AmbassadorFund() {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState("*");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const load = useCallback(async () => {
    setStatus("در حال دریافت هزینه‌ها…");
    try {
      const { data } = await api.get("/admin/finance/ambassadors/fund");
      setRows(data.rows);
      setSelected("*");
      setPage(1);
      setStatus("");
    } catch { setStatus("دریافت اطلاعات صندوق انجام نشد."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const names = useMemo(() => [...new Set(rows.map(r => r.name))].sort((a,b) => a.localeCompare(b,"fa")), [rows]);
  const term = norm(query);
  const visible = rows.filter(r => (selected === "*" || r.name === selected) &&
    (!term || [r.name, r.receiver, r.city, r.code, r.invoiceNumber, r.goods, ...r.payments.map(p => p.account)].some(v => norm(v).includes(term))));
  const pages = Math.max(1, Math.ceil(visible.length / 50));
  const funded = visible.reduce((sum,r) => sum + total(r.payments), 0);
  return <Layout wide>
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="text-xl font-extrabold text-navy">صندوق مالی سفیرها</h1>
      <button className="btn-ghost ms-auto" onClick={load}>به‌روزرسانی</button>
    </div>
    <div className="card mb-3 flex flex-wrap gap-2 p-3">
      <select className="input" aria-label="فیلتر سفیر" value={selected} onChange={e => { setSelected(e.target.value); setPage(1); }}>
        <option value="*">همه سفیرها</option>
        {names.map(n => <option key={n} value={n}>{n || "بدون نام سفیر"}</option>)}
      </select>
      <input className="input min-w-0 flex-1" aria-label="جستجوی هزینه" placeholder="سفیر، گیرنده، شهر، کد رهگیری، فاکتور، کالا یا تنخواه"
        value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />
    </div>
    <div className="mb-3 flex flex-wrap gap-2 text-sm font-bold">
      <span className="rounded-lg bg-navy px-3 py-2 text-white">{money(visible.length)} مرسوله</span>
      <span className="rounded-lg bg-accent-soft px-3 py-2 text-navy">جمع هزینه سفیر · {money(total(visible))} ریال</span>
      <span className="rounded-lg bg-teal-soft px-3 py-2 text-navy">خالص پرداخت از تنخواه · {money(funded)} ریال</span>
    </div>
    <div className="card overflow-x-auto">
      <Schedule kind="ambassadors"><table className="w-full text-right text-sm">
        <thead className="bg-navy text-white"><tr>
          {["سفیر", "گیرنده و مقصد", "فاکتور", "رهگیری", "کالا", "هزینه سفیر (ریال)", "گردش تنخواه (ریال)", "موعد تسویه"].map(t => <th className="p-3" key={t}>{t}</th>)}
        </tr></thead>
        <tbody>{visible.slice((page-1)*50, page*50).map(r => <tr key={r.id} className="border-b border-line hover:bg-accent-soft">
          <td className="max-w-xs break-words p-3 font-bold">{r.name || "نامشخص"}
            {r.inferred && <small className="block text-ink-soft">پیش‌فرض شهر</small>}
            {r.note && <div className="text-xs font-normal text-ink-soft">{r.note}</div>}</td>
          <td className="p-3">{r.receiver}<div className="text-xs text-ink-soft">{r.city}</div></td>
          <td className="p-3"><Link className="text-accent underline" to={`/invoices/${r.invoiceId}`}>{r.invoiceNumber || r.invoiceId}</Link></td>
          <td className="p-3" dir="ltr">{r.code}</td>
          <td className="max-w-xs break-words p-3">{r.goods || "—"}</td>
          <td className="p-3 font-bold">{money(r.amount)}</td>
          <td className="p-3 text-xs leading-6">{r.payments.length ? r.payments.map((p,i) =>
            <div key={i} className={p.amount < 0 ? "text-danger" : ""}>{formatDate(p.date)} · {p.account} · {p.amount < 0 ? "برگشت" : "پرداخت"} {money(Math.abs(p.amount))}</div>
          ) : "بدون تراکنش تنخواه"}</td>
          <Settlement id={r.id} name={r.name || r.receiver}/>
        </tr>)}</tbody>
      </table></Schedule>
      {(status || !visible.length) && <p role="status" className="p-6 text-center">{status || "هزینه‌ای پیدا نشد."}</p>}
    </div>
    {pages > 1 && <div className="mt-3 flex items-center gap-2">
      <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(page-1)}>قبلی</button>
      {page} از {pages}
      <button className="btn-ghost" disabled={page === pages} onClick={() => setPage(page+1)}>بعدی</button>
    </div>}
  </Layout>;
}
