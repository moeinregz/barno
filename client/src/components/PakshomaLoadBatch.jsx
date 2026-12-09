import { useEffect, useState } from "react";
import api from "../api/axios";
import JalaliDateInput from "./JalaliDateInput";
import { todayIso } from "../utils/jalali";

const newRow = () => ({ pelak: "", dateKhoroj: todayIso(), exitTime: "" });
const endpoint = "/admin/pakshoma-test";
const summary = (s) => s && `به‌روزشده ${s.updated || 0} · بدون تغییر ${s.unchanged || 0} · پیدا نشد ${s.unmatched || 0} · نیاز به بررسی ${s.ambiguous || 0}`;

export default function PakshomaLoadBatch({ renderItems }) {
  const [rows, setRows] = useState([newRow()]);
  const [schedule, setSchedule] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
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

  async function submit(action) {
    setBusy(action); setError("");
    try {
      if (action === "fetch") {
        const { data } = await api.post(`${endpoint}/fetch-batch`, { loads });
        setResult(data);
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
        <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
          <label className="block text-xs font-bold">پلاک
            <input className="input w-full" dir="ltr" value={row.pelak} onChange={(e) => setRow(index, { pelak: e.target.value })} />
          </label>
          <div className="text-xs font-bold">تاریخ خروج
            <JalaliDateInput value={row.dateKhoroj} onChange={(dateKhoroj) => setRow(index, { dateKhoroj })} />
          </div>
          <label className="block text-xs font-bold">ساعت خروج (خودکار)
            <input className="input w-full" type="time" value={row.exitTime || ""} onChange={(e) => setRow(index, { exitTime: e.target.value })} />
          </label>
          <button type="button" className="btn-ghost" disabled={rows.length === 1 || Boolean(busy)} onClick={() => setRows((current) => current.filter((_, i) => i !== index))}>حذف</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" disabled={rows.length >= 10 || Boolean(busy)} onClick={() => setRows((current) => [...current, newRow()])}>افزودن پلاک</button>
        <button type="button" className="btn-primary" disabled={!valid || Boolean(busy)} onClick={() => submit("fetch")}>{busy === "fetch" ? "در حال دریافت…" : "دریافت اطلاعات بار گروهی"}</button>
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
      {result?.results.map((row) => (
        <details key={`${row.dateKhoroj}|${row.pelak}`} className="rounded-lg border border-line p-2" open={Boolean(row.error)}>
          <summary className="cursor-pointer text-sm font-bold"><bdi>{row.pelak} · {row.dateKhoroj}</bdi> · {row.error ? "خطا" : `${row.items.length} قلم`}</summary>
          {row.error ? <p className="text-sm text-danger">{row.error}</p> : renderItems(row.items)}
        </details>
      ))}
    </section>
  );
}
