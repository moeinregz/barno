import { createPortal } from "react-dom";
import { useState } from "react";
import api from "../api/axios";

const costFields = [
  "ambassadorCost", "unloadFee",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "waitingCost",
  "outOfCityExtraFreightCost", "loadingCost", "otherCosts", "extraFreightCost",
  "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra",
];
const number = (value) => Number(String(value ?? "").replaceAll(",", "")) || 0;

export function usePettyCashPicker() {
  const [dialog, setDialog] = useState(null);
  const [choice, setChoice] = useState("");
  const pick = async (before, after, { required = false } = {}) => {
    const amount = costFields.reduce((total, key) =>
      total + (after[key] === undefined ? 0 : Math.max(0, number(after[key]) - number(before[key]))), 0);
    if (!amount) return null;
    const { data } = await api.get("/operations/petty-cash");
    setChoice("");
    return new Promise((resolve) => setDialog({ resolve, amount, rows: data.rows, required }));
  };
  const finish = (value) => {
    dialog.resolve(value);
    setDialog(null);
  };
  return {
    pick,
    picker: dialog && createPortal(
      <div className="fixed inset-0 z-[90] grid place-items-center bg-navy/55 p-4">
        <section className="card w-full max-w-sm space-y-4 p-5" role="dialog" aria-modal="true" aria-labelledby="petty-cash-picker-title">
          <h2 id="petty-cash-picker-title" className="text-lg font-extrabold text-navy">کدام تنخواه پرداخت کرده؟</h2>
          <p className="text-sm text-ink-soft">{dialog.amount.toLocaleString("fa-IR")} ریال هزینهٔ جدید</p>
          <select className="input" aria-label="تنخواه پرداخت‌کننده" autoFocus value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">انتخاب تنخواه</option>
            {dialog.rows.map((row) => <option key={row.id} value={row.id} disabled={Number(row.balance) < dialog.amount}>{row.name} · {Number(row.balance).toLocaleString("fa-IR")} ریال</option>)}
            {!dialog.required && <option value="none">پرداخت از تنخواه نبوده</option>}
          </select>
          {dialog.required && !dialog.rows.some((row) => Number(row.balance) >= dialog.amount) && (
            <p className="text-sm text-danger">تنخواهی با موجودی کافی پیدا نشد.</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => finish(undefined)}>انصراف</button>
            <button type="button" className="btn-primary" disabled={!choice} onClick={() => finish(choice === "none" ? null : Number(choice))}>ادامه</button>
          </div>
        </section>
      </div>,
      document.body,
    ),
  };
}
