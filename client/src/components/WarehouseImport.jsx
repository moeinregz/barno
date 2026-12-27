import { useState } from "react";
import api from "../api/axios";
import { usePettyCashPicker } from "./PettyCashPicker";

const titles = {
  carrierName: "باربری", receiptNumber: "رسید", notes: "توضیحات رسید",
  promisedDeliveryNote: "توضیحات موعود", settleByUnloader: "تسویه توسط تخلیه بار",
  carrierOtherCosts: "سایر هزینه‌ها", carrierCityCost: "خرج شهری",
  declaredCarrierFreightCost: "کرایه اعلامی", declaredCarrierOtherCosts: "سایر هزینه‌های اعلامی",
  declaredCarrierCityCost: "خرج شهری اعلامی", dispatchDate: "ارسال", arrivedDate: "رسیدن",
};

export default function WarehouseImport({ onSaved }) {
  const [rows, setRows] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { pick, picker } = usePettyCashPicker();
  const valid = rows.filter(r => r.fields && !r.error && !r.done);

  async function preview(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setRows([]);
    setMessage("در حال بررسی کدهای رهگیری…");
    try {
      const body = new FormData();
      body.append("file", file);
      const { data } = await api.post("/overview/warehouse-stock/spreadsheet", body);
      setRows(data.rows);
      setMessage(data.rows.length ? "ثبت شامل تاریخ‌های ارسال و رسیدن هم می‌شود. پیامک ارسال نمی‌شود. مبالغ به ریال هستند." : "فایل ردیف اطلاعات ندارد.");
    } catch (error) {
      setMessage(error.response?.data?.error || "بررسی فایل انجام نشد.");
    } finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    let count = 0;
    try {
      const extra = valid.reduce((sum, { fields, before }) => sum +
        ["carrierOtherCosts", "carrierCityCost","declaredCarrierFreightCost","declaredCarrierOtherCosts","declaredCarrierCityCost"].reduce((n, k) =>
          n + Math.max(0, Number(fields[k] ?? 0) - Number(before[k] ?? 0)), 0), 0);
      const pettyCashAccountId = await pick({}, { carrierOtherCosts: extra }, { required: true });
      if (pettyCashAccountId === undefined) return;
      for (const [i, row] of valid.entries()) {
        setMessage(`ثبت ردیف ${i + 1} از ${valid.length}`);
        const { dispatchDate, arrivedDate, ...info } = row.fields;
        let savedInfo = false;
        let result;
        try {
          if (Object.keys(info).length) {
            await api.put(`/parcels/${row.id}/warehouse-info`, { ...info, pettyCashAccountId });
            savedInfo = true;
          }
          if (dispatchDate || arrivedDate) {
            await api.put(`/crm/parcels/${row.id}/flags`, {
              ...(dispatchDate && { isSend: true, dispatchDate }),
              ...(arrivedDate && { arrivedAtDestination: true, arrivedDate }),
              sendSms: false,
            });
          }
          result = { done: true };
          count++;
        } catch (err) {
          result = { error: (savedInfo ? "اطلاعات ذخیره شد، تاریخ ثبت نشد. " : "") +
            (err.response?.data?.error || "وضعیت ثبت را بررسی کنید.") };
        }
        setRows(list => list.map(r => r.index === row.index ? { ...r, ...result } : r));
      }
      setMessage(`${count} ردیف کامل ثبت شد. ${rows.length - count} ردیف نیاز به بررسی دارد.`);
      await onSaved();
    } catch (err) {
      setMessage(err.response?.data?.error || "تنخواه یا فهرست انبار به‌روز نشد.");
    } finally { setBusy(false); }
  }

  return <section className="mb-3 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      <label className="btn-primary cursor-pointer">
        بارگذاری اکسل گروهی
        <input type="file" className="sr-only" accept=".xlsx" disabled={busy} onChange={preview} />
      </label>
      <span className="text-ink-soft">فایل xlsx تا ۵ مگابایت، ستون کد رهگیری در سطر اول</span>
      {valid.length > 0 && <button className="btn-primary" disabled={busy} onClick={save}>تأیید و ثبت {valid.length} ردیف معتبر</button>}
      {rows.length > 0 && <button className="btn-ghost" disabled={busy} onClick={() => { setRows([]); setMessage(""); }}>بستن</button>}
    </div>
    <p role="status" className="mt-1">{message}</p>
    {!!rows.length && <div className="card mt-2 max-h-80 overflow-auto">
      <table className="w-full text-right leading-6">
        <thead className="sticky top-0 bg-navy text-white"><tr>
          {["ردیف", "رهگیری", "گیرنده", "اطلاعات اکسل", "وضعیت"].map(t => <th key={t} className="p-2">{t}</th>)}
        </tr></thead>
        <tbody>{rows.map(r => <tr key={r.index} className="border-b border-line">
          <td className="p-2">{r.index}</td><td dir="ltr">{r.code}</td><td>{r.name}</td>
          <td className="max-w-md break-words p-2">{Object.entries(r.fields || {}).map(([k,v]) =>
            <span className="me-3" key={k}>{titles[k]}: <b>{typeof v === "boolean" ? (v ? "بله" : "خیر") : v}</b></span>)}</td>
          <td className={r.error ? "text-danger" : "text-success"}>{r.error || (r.done ? "ثبت شد" : "آماده ثبت")}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {picker}
  </section>;
}
