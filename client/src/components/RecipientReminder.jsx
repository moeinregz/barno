import { useEffect, useState } from "react";
import AlarmTime from "./AlarmTime";
import api from "../api/axios";

const nextTime = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });

export default function RecipientReminder({ parcelId }) {
  const [reminder, setReminder] = useState(null);
  const [start,setStart]=useState({});
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const endpoint = `/crm/parcels/${parcelId}/reminder`;

  useEffect(() => {
    const request = new AbortController();
    api.get(endpoint, { signal: request.signal }).then(({ data }) => {
      if (request.signal.aborted) return;
      setReminder(data.reminder);
      setMinutes(data.reminder?.intervalMinutes ?? "");
    }).catch((err) => {
      if (!request.signal.aborted) setError(err.response?.data?.error || "یادآوری بارگذاری نشد.");
    }).finally(() => {
      if (!request.signal.aborted) setBusy(false);
    });
    return () => request.abort();
  }, [endpoint]);

  async function save(remove = false) {
    setBusy(true); setError("");
    try {
      const { data } = remove ? await api.delete(endpoint) : await api.put(endpoint, { intervalMinutes: Number(minutes), startAt:start.iso });
      setStart({}); setReminder(data.reminder);
      setMinutes(data.reminder?.intervalMinutes ?? "");
    } catch (err) {
      setError(err.response?.data?.error || "تغییر یادآوری ثبت نشد.");
    } finally { setBusy(false); }
  }

  return <div className="space-y-1">
    <AlarmTime value={start} change={setStart}/>
    <label className="flex items-center gap-1">
      <input className="input w-full min-w-0" type="number" min="1" step="1" aria-label="فاصله یادآوری به دقیقه" placeholder="فاصله" value={minutes}
        disabled={busy} onChange={(event) => setMinutes(event.target.value)} />
      <span className="text-[10px] text-ink-soft">دقیقه</span>
    </label>
    <div className="recipient-inline">
      <button type="button" className="btn-primary h-7 px-2 text-[10px]" disabled={busy || !Number.isInteger(Number(minutes)) || Number(minutes) < 1}
        onClick={() => save()}>{reminder ? "تغییر زمان" : "فعال کردن"}</button>
      {reminder && <button type="button" className="btn-ghost h-7 px-2 text-[10px]" disabled={busy} onClick={() => save(true)}>توقف</button>}
    </div>
    {reminder && <p className="text-[10px] text-ink-soft" role="status">هر {reminder.intervalMinutes} دقیقه · شروع از {nextTime.format(new Date(reminder.nextAt))}</p>}
    {error && <p className="text-[10px] text-danger" role="alert">{error}</p>}
  </div>;
}
