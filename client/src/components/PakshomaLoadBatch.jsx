import { useEffect, useState } from "react";
import api from "../api/axios";
import JalaliDateInput from "./JalaliDateInput";
import { todayIso } from "../utils/jalali";

const newRow = () => ({ pelak: "", dateKhoroj: todayIso() });
const endpoint = "/admin/pakshoma-test";
const summary = (s) => s && `به‌روزشده ${s.updated || 0} · بدون تغییر ${s.unchanged || 0} · پیدا نشد ${s.unmatched || 0} · نیاز به بررسی ${s.ambiguous || 0}`;

export default function PakshomaLoadBatch({ renderItems }) {
  const [rows, setRows] = useState([newRow()]);
  const [schedule, setSchedule] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const read = async (initial) => {
      try {
        const { data } = await api.get(`${endpoint}/load-schedule`);
        if (!active) return;
        setSchedule(data);
        if (initial) {
          setEnabled(data.enabled);
          if (data.loads?.length) setRows(data.loads);
        }
      } catch {
        if (active && initial) setError("خواندن زمان‌بندی پاکشوما ممکن نشد.");
      }
    };
    read(true);
    const timer = setInterval(() => read(false), 30000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  const setRow = (index, change) => setRows((current) => current.map((row, i) => i === index ? { ...row, ...change } : row));
  const loads = rows.filter((row) => row.pelak.trim());
  const valid = loads.length > 0 && loads.every((row) => row.dateKhoroj);

  function removeRow(index) {
    const row = rows[index];
    if (row.pelak.trim() && (!window.confirm(`از حذف پلاک ${row.pelak} مطمئن هستید؟`) ||
      !window.confirm("مطمئن هستید این مورد از فهرست دریافت گروهی پاک شود؟"))) return;
    setRows((current) => current.filter((_, i) => i !== index));
  }

  async function submit(action) {
    setBusy(action); setError("");
    try {
      if (action === "fetch") {
        const unique = [...new Map(loads.map((row) => [`${row.dateKhoroj}|${row.pelak.trim()}`, row])).values()];
        const sync = { updated: 0, unchanged: 0, unmatched: 0, ambiguous: 0 };
        setResult({ results: [], sync });
        setExpanded({});
        setProgress({ done: 0, total: unique.length });
        for (let i = 0; i < unique.length; i += 3) {
          const batch = unique.slice(i, i + 3);
          let data;
          try {
            ({ data } = await api.post(`${endpoint}/fetch-batch`, { loads: batch }));
          } catch (err) {
            const error = err.response?.data?.error || "دریافت این گروه انجام نشد.";
            data = { results: batch.map((row) => ({ ...row, error })), sync: {} };
          }
          setResult((previous) => ({
            results: [...previous.results, ...data.results],
            sync: Object.fromEntries(Object.keys(sync).map((key) => [key, previous.sync[key] + (data.sync[key] || 0)])),
          }));
          setProgress({ done: i + batch.length, total: unique.length });
        }
      } else {
        const { data } = await api.put(`${endpoint}/load-schedule`, { loads, enabled });
        setSchedule(data);
      }
    } catch (err) {
      setError(err.response?.data?.error || "درخواست انجام نشد.");
    } finally { setBusy(""); }
  }

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-bold text-navy">دریافت اطلاعات بار گروهی</h2>
      {rows.map((row, index) => (
        <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className="block text-xs font-bold">پلاک
            <input className="input w-full" dir="ltr" value={row.pelak} onChange={(e) => setRow(index, { pelak: e.target.value })} />
          </label>
          <div className="text-xs font-bold">تاریخ خروج
            <JalaliDateInput value={row.dateKhoroj} onChange={(dateKhoroj) => setRow(index, { dateKhoroj })} />
          </div>
          <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => removeRow(index)}>حذف</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => setRows((current) => [...current, newRow()])}>افزودن پلاک</button>
        <button type="button" className="btn-primary" disabled={!valid || Boolean(busy)} onClick={() => submit("fetch")}>{busy === "fetch" ? `دریافت ${progress?.done ?? 0} از ${progress?.total ?? loads.length}` : "دریافت اطلاعات بار گروهی"}</button>
      </div>
      <div className="space-y-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> دریافت خودکار هر ۱۰ دقیقه</label>
          <button type="button" className="btn-ghost" disabled={!schedule || Boolean(busy) || (enabled && !valid)} onClick={() => submit("save")}>ذخیره زمان‌بندی</button>
        </div>
        {schedule && <p className="text-xs text-ink-soft">
          {schedule.enabled ? "زمان‌بندی فعال است" : "زمان‌بندی غیرفعال است"}
          {schedule.lastRunAt && ` · آخرین اجرا ${new Date(schedule.lastRunAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}`}
        </p>}
        {schedule?.lastResult && <p className="text-xs">{summary(schedule.lastResult)}</p>}
        {schedule?.lastResult?.errors?.map((row, i) => <p key={i} className="text-xs text-danger">{row.pelak} {row.dateKhoroj} {row.error}</p>)}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {result && <p className="text-sm">{summary(result.sync)}</p>}
      {result?.results.map((row) => {
        const key = `${row.dateKhoroj}|${row.pelak}`;
        return (
          <details key={key} className="rounded-lg border border-line p-2" open={row.error ? true : undefined} onToggle={(e) => {
            const open = e.currentTarget.open;
            if (!row.error) setExpanded((previous) => previous[key] === open ? previous : { ...previous, [key]: open });
          }}>
            <summary className="cursor-pointer text-sm font-bold"><bdi>{row.pelak} · {row.dateKhoroj}</bdi> · {row.error ? "خطا" : `${row.items.length} قلم`}</summary>
            {row.error ? <p className="text-sm text-danger">{row.error}</p> : expanded[key] && renderItems(row.items)}
          </details>
        );
      })}
    </section>
  );
}
