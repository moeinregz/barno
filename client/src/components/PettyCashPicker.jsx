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
  const account = dialog?.rows.find(row => String(row.id) === choice);
  const shortage = account ? Math.max(0, dialog.amount - Number(account.balance)) : 0;
  const finish = (value) => {
    dialog.resolve(value);
    setDialog(null);
  };
  return {
    pick,
    picker: dialog && createPortal(
      <div dir="rtl" className="fixed inset-0 z-[9999] grid place-items-center overflow-y-auto bg-navy/55 p-4"
        onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
        onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape") finish(undefined); }}>
        <section className="card w-full max-w-sm space-y-4 p-5" role="dialog" aria-modal="true" aria-labelledby="petty-cash-picker-title">
          <h2 id="petty-cash-picker-title" className="text-lg font-extrabold text-navy">کدام تنخواه پرداخت کرده؟</h2>
          <p className="text-sm text-ink-soft">{dialog.amount.toLocaleString("fa-IR")} ریال هزینهٔ جدید</p>
          <div role="radiogroup" aria-label="تنخواه پرداخت‌کننده" className="max-h-[45vh] space-y-2 overflow-y-auto">
            {dialog.rows.map((row, i) => (
              <label key={row.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${account === row ? "border-teal bg-teal-soft" : "border-line hover:bg-accent-soft"}`}>
                <input type="radio" name="cashAccount" checked={account === row} autoFocus={i === 0}
                  onChange={() => setChoice(String(row.id))} />
                <span className="flex-1 font-bold">{row.name}</span>
                <span className={Number(row.balance) < dialog.amount ? "text-danger" : "text-ink-soft"}>
                  {Number(row.balance).toLocaleString("fa-IR")} ریال
                </span>
              </label>
            ))}
            {!dialog.rows.length && <p>هنوز تنخواهی ثبت نشده است.</p>}
            {!dialog.required && <label className="flex cursor-pointer items-center gap-2 p-2 text-sm">
              <input type="radio" name="cashAccount" checked={choice === "none"} onChange={() => setChoice("none")} />
              پرداخت از تنخواه نبوده
            </label>}
          </div>
          {shortage > 0 && <p role="alert" className="text-sm text-danger">کسری موجودی این تنخواه {shortage.toLocaleString("fa-IR")} ریال است.</p>}
          {!choice && dialog.required && dialog.rows.length > 0 && !dialog.rows.some(row => Number(row.balance) >= dialog.amount) &&
            <p className="text-sm text-danger">هیچ تنخواهی موجودی کافی ندارد.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => finish(undefined)}>انصراف</button>
            <button type="button" className="btn-primary" disabled={!choice || shortage > 0} onClick={() => finish(choice === "none" ? null : Number(choice))}>ادامه</button>
          </div>
        </section>
      </div>,
      document.body,
    ),
  };
}
