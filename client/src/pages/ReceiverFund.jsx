import { Schedule, Settlement } from "../components/Settlement";
import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {AccountLayout as Layout} from "../components/Accounts";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import { toLatinDigits } from "../utils/digits";

const money = v => v.toLocaleString("fa-IR");
const normalize = s => toLatinDigits(String(s ?? "")).trim().replace(/ي/g,"ی").replace(/ك/g,"ک");

export default function ReceiverFund() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const load = useCallback(async () => {
    setStatus("در حال دریافت تراکنش‌ها…");
    try {
      const { data } = await api.get("/parcel-calls/receiver-fund");
      setRows(data.rows);
      setPage(1);
      setStatus("");
    } catch { setStatus("دریافت تراکنش‌ها انجام نشد."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const term = normalize(search);
  const filtered = rows.filter(r => !term || [r.partyName, r.phone, r.trackingCode, r.invoiceNumber, r.goods]
    .some(value => normalize(value).includes(term)));
  const total = filtered.reduce((sum, r) => sum + r.amount, 0);
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  return <Layout wide><Link className="btn-primary" to="/postpaid">پیگیری وصول پس‌کرایه ↖</Link>
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="text-xl font-extrabold text-navy">صندوق مالی گیرنده‌ها</h1>
      <span className="rounded-lg bg-accent-soft px-3 py-2 text-sm font-bold text-navy">خالص پرداخت اضافی‌ · {money(total)} ریال</span>
      <span className="text-xs text-ink-soft">{money(filtered.length)} تراکنش</span>
      <button className="btn-ghost ms-auto" onClick={load}>به‌روزرسانی</button>
    </div>
    <input className="input mb-3 w-full max-w-lg" aria-label="جستجوی تراکنش" placeholder="نام گیرنده، تلفن، رهگیری، فاکتور یا کالا"
      value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
    <div className="card overflow-x-auto">
      <Schedule kind="receivers"><table className="w-full text-right text-sm">
        <thead className="bg-navy text-white"><tr>
          {["تاریخ", "گیرنده", "فاکتور", "رهگیری", "کالا", "متن اشکال", "شرح", "مبلغ (ریال)", "موعد تسویه"].map(t => <th className="p-3" key={t}>{t}</th>)}
        </tr></thead>
        <tbody>{filtered.slice((page-1)*50, page*50).map(r => <tr key={r.id} className="border-b border-line hover:bg-accent-soft">
          <td className="p-3" dir="ltr">{formatIsoDate(r.entryDate)}</td>
          <td className="p-3 font-bold">{r.partyName}<div className="text-xs font-normal text-ink-soft">{r.phone}</div></td>
          <td className="p-3">{r.invoiceId ? <Link className="text-accent underline" to={`/invoices/${r.invoiceId}`}>{r.invoiceNumber || r.invoiceId}</Link> : "—"}</td>
          <td className="p-3" dir="ltr">{r.trackingCode}</td>
          <td className="max-w-xs break-words p-3">{r.goods || "—"}</td>
          <td className="max-w-xs break-words p-3">{r.issues || "—"}</td>
          <td className="p-3">{r.note}</td>
          <td dir="ltr" className={`p-3 text-right font-bold ${r.amount < 0 ? "text-danger" : "text-success"}`}>{money(r.amount)}</td>
          <Settlement id={r.partyKey} name={r.partyName}/>
        </tr>)}</tbody>
      </table></Schedule>
      {(status || !filtered.length) && <p role="status" className="p-6 text-center">{status || "تراکنشی پیدا نشد."}</p>}
    </div>
    {pages > 1 && <div className="mt-3 flex items-center gap-2">
      <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(page-1)}>قبلی</button>
      {page} از {pages}
      <button className="btn-ghost" disabled={page === pages} onClick={() => setPage(page+1)}>بعدی</button>
    </div>}
  </Layout>;
}
