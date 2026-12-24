import PettyBalance from "../components/PettyBalance";
import { useCallback, useEffect, useRef, useState } from "react";
import {AccountLayout as Layout} from "../components/Accounts";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatDate } from "../stages";

const emptyEntry = { title: "", location: "", amount: "", type: "EXPENSE" };
const money = (value) => BigInt(value).toLocaleString("fa-IR");

export default function PettyCash() {
  const entryKey = useRef(null);
  const [accounts, setAccounts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [entries, setEntries] = useState({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [name, setName] = useState("");
  const [form, setForm] = useState(emptyEntry);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const account = accounts.find((row) => row.id === selected);
  const projected = account && /^[0-9]+$/.test(form.amount) && Number.isSafeInteger(Number(form.amount))
    ? BigInt(account.balance) + BigInt(form.type === "DEPOSIT" ? form.amount : "-"+form.amount) : null;
  const loadAccounts = async () => setAccounts((await api.get("/operations/petty-cash")).data.rows);
  const loadEntries = useCallback(async () => {
    if (selected) setEntries((await api.get(`/operations/petty-cash/${selected}/entries`, { params: { page } })).data);
  }, [selected, page]);
  const showError = (err) => setError(err.response?.data?.error || "عملیات انجام نشد.");
  useEffect(() => { loadAccounts().catch(showError); }, []);
  useEffect(() => { loadEntries().catch(showError); }, [loadEntries]);
  async function save(e, create) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      if (create) {
        const { data } = await api.post("/operations/petty-cash", { name });
        setName(""); setSelected(data.account.id); setEntries({ rows: [], total: 0 }); setPage(1);
      } else {
        entryKey.current ||= crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, "0")).join("");
        await api.post(`/operations/petty-cash/${selected}/entries`, { ...form, requestKey: entryKey.current, amount: Number(String(form.amount).replaceAll(",", "")) });
        entryKey.current = null;
        setForm(emptyEntry);
        if (page === 1) await loadEntries();
        else setPage(1);
      }
      await loadAccounts();
    } catch (err) { showError(err); }
    finally { setBusy(false); }
  }
  async function removeAccount() {
    if (!account || !window.confirm(`تنخواه «${account.name}» حذف شود؟`)) return;
    setBusy(true); setError("");
    try {
      await api.delete(`/operations/petty-cash/${account.id}`);
      entryKey.current = null;
      setSelected(null); setEntries({ rows: [], total: 0 }); setPage(1); setForm(emptyEntry);
      await loadAccounts();
    } catch (err) { showError(err); }
    finally { setBusy(false); }
  }
  const set = (key, value) => {
    entryKey.current = null;
    setForm((current) => ({ ...current, [key]: value }));
  };

  return <Layout>
    <h1 className="mb-4 text-2xl font-extrabold text-navy">مدیریت تنخواه</h1>
    {error && <p role="alert" className="mb-3 text-danger">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
      <div className="card self-start space-y-3 p-4">
        <form className="space-y-2" onSubmit={(e) => save(e, true)}>
          <label className="label" htmlFor="petty-cash-name">نام مسئول تنخواه</label>
          <input id="petty-cash-name" className="input" required maxLength={191} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary w-full" disabled={busy}>افزودن تنخواه</button>
        </form>
        {accounts.map((row) => <button key={row.id} className={`w-full rounded-lg border p-2 text-start ${selected === row.id ? "border-navy bg-accent-soft" : "border-line"}`} onClick={() => { if (!busy && selected !== row.id) { entryKey.current = null; setEntries({ rows: [], total: 0 }); setSelected(row.id); setPage(1); setForm(emptyEntry); } }}>
          <span className="block font-bold">{row.name}</span><span className="text-sm"><PettyBalance value={row.balance} /></span>
        </button>)}
      </div>
      {account && <div className="card min-w-0 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{account.name} · <PettyBalance value={account.balance} /></h2>
          <button type="button" className="btn-ghost text-danger" disabled={busy} onClick={removeAccount}>حذف تنخواه</button>
        </div>
        <form className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5" onSubmit={(e) => save(e, false)}>
          <select className="input" aria-label="نوع تراکنش" value={form.type} onChange={(e) => set("type", e.target.value)}><option value="EXPENSE">هزینه</option><option value="DEPOSIT">شارژ تنخواه</option></select>
          <input className="input" required maxLength={191} aria-label="عنوان تراکنش" placeholder="عنوان، مثلاً خرید شام" value={form.title} onChange={(e) => set("title", e.target.value)} />
          <input className="input" maxLength={191} aria-label="محل هزینه" placeholder="محل هزینه" value={form.location} onChange={(e) => set("location", e.target.value)} />
          <MoneyInput className="input" aria-label="مبلغ به ریال" placeholder="مبلغ (ریال)" value={form.amount} onChange={(e) => set("amount", e.target.value)} />
          <button className="btn-primary justify-center" disabled={busy}>ثبت تراکنش</button>
        </form>
        {projected !== null && <p role="status" className="mb-3 text-sm">
          پس از ثبت · <PettyBalance value={projected} />
        </p>}
        <div className="overflow-x-auto"><table className="table-modern w-full text-sm">
          <thead><tr><th>تاریخ</th><th>نوع</th><th>عنوان</th><th>محل</th><th>مبلغ (ریال)</th></tr></thead>
          <tbody>{entries.rows.map((row) => <tr key={row.id}><td>{formatDate(row.createdAt)}</td><td>{Number(row.amount) < 0 ? "هزینه" : row.source ? "برگشت هزینه" : "شارژ"}</td><td>{row.title}</td><td>{row.location || "—"}</td><td dir="ltr" className={Number(row.amount) < 0 ? "text-danger" : "text-success"}>{money(row.amount)}</td></tr>)}</tbody>
        </table></div>
        <div className="flex justify-center gap-2 pt-3">
          <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</button>
          <button className="btn-ghost" disabled={page * 50 >= entries.total} onClick={() => setPage(page + 1)}>بعدی</button>
        </div>
      </div>}
    </div>
  </Layout>;
}
