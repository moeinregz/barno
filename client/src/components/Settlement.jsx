import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import JalaliDateInput from "./JalaliDateInput";
import { formatIsoDate } from "../stages";
import api from "../api/axios";

const Context = createContext(null);
const local = iso => new Date(Date.parse(iso) + 210 * 60000).toISOString().slice(0,16);
export function Schedule({ kind, children }) {
  const [values, setValues] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    let live = true;
    setValues(null); setEdit(null); setError("");
    api.get("/admin/finance/settlements/" + kind).then(({data}) => {
      if (live) setValues(Object.fromEntries(data.rows.map(r => [r.partyKey, local(r.scheduledAt)])));
    }).catch(() => { if (live) setError("خواندن موعدهای تسویه ناموفق بود."); });
    return () => { live = false; };
  },[kind]);
  async function save(clear) {
    setBusy(true); setError("");
    try {
      const value = clear ? null : edit.date + "T" + edit.time;
      await api.put("/admin/finance/settlements/" + kind, { partyKey: edit.key, value });
      setValues(prev => ({ ...prev, [edit.key]:value })); setEdit(null);
    } catch (e) { setError(e.response?.data?.error || "ثبت موعد ناموفق بود."); }
    finally { setBusy(false); }
  }
  return <Context.Provider value={{values, open(key, name) {
    const [date,time] = (values[key] || local(new Date().toISOString())).split("T");
    setError(""); setEdit({key,name,date,time});
  }}}>
    {!edit && error && <p className="text-danger">{error}</p>}
    {children}
    {edit && createPortal(<div dir="rtl" className="fixed inset-0 z-[100] grid place-items-center bg-navy/50 p-4">
      <section role="dialog" aria-label="موعد تسویه" className="card w-full max-w-sm space-y-4 p-5">
        <h2 className="font-bold">موعد تسویه · {edit.name}</h2>
        <JalaliDateInput value={edit.date} onChange={date => setEdit({...edit,date})}/>
        <label className="label">ساعت تهران<input type="time" className="input w-full" value={edit.time} onChange={e => setEdit({...edit,time:e.target.value})}/></label>
        <p className="text-xs text-ink-soft">این زمان فقط برای برنامه‌ریزی است و پرداختی ثبت نمی‌کند.</p>
        {error && <p className="text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2"><button disabled={busy || !edit.date || !edit.time} className="btn-primary" onClick={() => save(false)}>ثبت موعد</button>
          {values[edit.key] && <button className="btn-ghost text-danger" disabled={busy} onClick={() => save(true)}>حذف موعد</button>}
          <button className="btn-ghost" disabled={busy} onClick={() => setEdit(null)}>انصراف</button>
        </div>
      </section>
    </div>, document.body)}
  </Context.Provider>;
}
export function Settlement({ id, name }) {
  const { values,open } = useContext(Context);
  const time = values?.[id];
  return <td onClick={e => e.stopPropagation()} className="p-2">
    <button className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold ${time && Date.parse(time + ":00+03:30") < Date.now() ? "bg-danger-soft text-danger" : "bg-accent-soft text-navy"}`}
      disabled={!values} onClick={() => open(String(id),name)}>
      {time ? <bdi dir="ltr">{formatIsoDate(time.slice(0,10))} · {time.slice(11)}</bdi> : "تعیین موعد"}
    </button>
  </td>;
}
