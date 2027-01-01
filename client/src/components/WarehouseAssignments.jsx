import { useEffect, useState } from "react";
import api from "../api/axios";

export default function WarehouseAssignments({ warehouseId, onSaved }) {
  const [open, setOpen] = useState(false), [row, setRow] = useState(null), [options, setOptions] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState("");
  const [added, setAdded] = useState({ operators: "", carriers: "" });
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRow(null); setOptions(null); setError(""); setOk("");
    Promise.all([api.get(`/warehouses/${warehouseId}/assignments`), api.get("/warehouses/assignment-options")])
      .then(([r,o]) => { if (alive) {setRow(r.data); setOptions(o.data);} })
      .catch(() => { if (alive) setError("خواندن تخصیص‌ها ناموفق بود."); });
    return () => { alive = false; };
  }, [open, warehouseId]);
  const title = { operators: "متصدیان تخلیه", carriers: "باربری‌ها" };
  function field(kind) {
    const key = kind === "operators" ? "id" : "code";
    const primary = kind === "operators" ? "defaultOperatorId" : "defaultCarrierCode";
    const label = item => `${item.name} (${item[key]})`;
    const list = row[kind];
    const free = options[kind].filter(item => !list.some(x => x[key] === item[key]));
    const append = () => {
      const item = free.find(x => String(x[key]) === added[kind]);
      if (!item || busy) return;
      setRow(prev => ({ ...prev, [kind]: [...prev[kind], item], [primary]: prev[primary] ?? item[key] }));
      setAdded(prev => ({ ...prev, [kind]: "" }));
      setOk("");
    };
    return <fieldset className="rounded-xl border border-line p-2 min-w-0">
      <legend className="px-1 font-bold">{title[kind]}</legend>
      <div className="flex gap-1">
        <select className="input text-xs min-w-0" aria-label={`انتخاب از ${title[kind]}`} value={added[kind]}
          onChange={e => setAdded(prev => ({ ...prev, [kind]: e.target.value }))} disabled={busy}>
          <option value="">انتخاب از اطلاعات پایه</option>
          {free.map(item => <option key={item[key]} value={item[key]}>{label(item)}</option>)}
        </select>
        <button type="button" className="btn-secondary whitespace-nowrap" disabled={busy || !added[kind]} onClick={append}>افزودن</button>
      </div>
      <ul className="mt-2 space-y-1">
        {!list.length && <li className="text-ink-soft text-xs">هنوز انتخاب نشده</li>}
        {list.map(item => <li className="flex gap-2 items-center justify-between" key={item[key]}>
          <label className="flex min-w-0 items-center gap-1">
            <input type="radio" name={`warehouse-${warehouseId}-${kind}`} checked={row[primary] === item[key]} disabled={busy}
              onChange={() => {setRow(prev => ({...prev,[primary]:item[key]})); setOk("");}} />
            <span className="break-words">{label(item)}{row[primary] === item[key] ? " · پیش‌فرض" : ""}</span>
          </label>
          <button type="button" className="btn-ghost text-danger shrink-0" disabled={busy} aria-label={`برداشتن ${label(item)}`} onClick={() => {
            const remaining = list.filter(x => x[key] !== item[key]);
            setRow(prev => ({ ...prev, [kind]: remaining, [primary]: prev[primary] === item[key] ? remaining[0]?.[key] ?? null : prev[primary] }));
            setOk("");
          }}>×</button>
        </li>)}
      </ul>
    </fieldset>;
  }
  async function save() {
    setBusy(true); setError(""); setOk("");
    try {
      const { data } = await api.put(`/warehouses/${warehouseId}/assignments`, {
        operatorIds: row.operators.map(x => x.id), carrierCodes: row.carriers.map(x => x.code),
        defaultOperatorId: row.defaultOperatorId, defaultCarrierCode: row.defaultCarrierCode,
      });
      setRow(data); setOk("تخصیص‌ها ذخیره شد."); onSaved?.(data);
    } catch (e) { setError(e.response?.data?.error || "ذخیره انجام نشد."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2 text-sm">
    <button type="button" className="btn-secondary" aria-expanded={open} disabled={busy} onClick={() => setOpen(x => !x)}>
      {open ? "بستن تخصیص‌ها" : "متصدیان و باربری‌های انبار"}
    </button>
    {open && <>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!row && !error && <p>در حال دریافت…</p>}
      {row && options && <>
        <p className="text-xs text-ink-soft">برای هر گروه یک پیش‌فرض انتخاب کنید. مورد جدید را در <a className="underline" href="/base-data/persons" target="_blank" rel="noopener">اشخاص</a> یا <a className="underline" href="/base-data/carriers" target="_blank" rel="noopener">باربری‌ها</a> ثبت کنید، سپس این بخش را دوباره باز کنید.</p>
        <div className="grid gap-2 md:grid-cols-2">{field("operators")}{field("carriers")}</div>
        <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? "در حال ذخیره…" : "ذخیرهٔ تخصیص‌ها"}</button>
        {ok && <span role="status" className="mr-2 text-success">{ok}</span>}
      </>}
    </>}
  </div>;
}
