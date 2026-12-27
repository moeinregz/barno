import { PlusCircle, Trash2 } from "lucide-react";
import MoneyInput from "./MoneyInput";
import { emptyItem } from "../parcelItems";

/**
 * Dynamic list of product rows for a parcel: عنوان محصول (wide), شماره
 * حواله، ارزش کل و تعداد - هرکدام قلم جدا با دکمه‌ی افزودن پایین لیست.
 *
 * ارزش هر قلم، «ارزش کل» همان قلم است (نه ارزش واحد) - یعنی برای هر محصول
 * و تعدادش، مبلغ کل به‌صورت دستی نوشته می‌شود، بدون ضرب خودکار در تعداد.
 *
 * @param {{title:string, quantity:string|number, receiptNumber?:string, goodsValue?:string|number}[]} items
 * @param {(items) => void} onChange
 */
export default function ParcelItemsEditor({ items, onChange, hideHavale=false, showProductCode = false }) {
  const rows = items && items.length ? items : [emptyItem()];

  function updateRow(index, field, value) {
    onChange(rows.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
  }

  function addRow() {
    onChange([...rows, emptyItem()]);
  }

  function removeRow(index) {
    onChange(rows.length > 1 ? rows.filter((_, i) => i !== index) : [emptyItem()]);
  }

  return (
    <div className="sm:col-span-3 space-y-3">
      <label className="label mb-0">اقلام مرسوله</label>
      <div className="space-y-3">
        {rows.map((it, i) => (
          <div key={i} className={`grid grid-cols-1 gap-2 items-end ${showProductCode ? "sm:grid-cols-[3fr_1.2fr_1.1fr_0.9fr_1.2fr_auto]" : "sm:grid-cols-[3fr_1.2fr_0.9fr_1.2fr_auto]"}`}>
            <div>
              {i === 0 && <p className="text-[11px] text-ink-soft mb-1">عنوان محصول</p>}
              <input
                className="input"
                placeholder="مثلاً: یخچال ۳ فوت"
                value={it.title}
                onChange={(e) => updateRow(i, "title", e.target.value)}
              />
            </div>
            {showProductCode && (
              <div>
                {i === 0 && <p className="text-[11px] text-ink-soft mb-1">کد محصول</p>}
                <input
                  className="input"
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="مثلاً 10101"
                  value={it.productCode ?? ""}
                  onChange={(e) => updateRow(i, "productCode", e.target.value)}
                />
              </div>
            )}
            {!hideHavale&&<div>
              {i === 0 && <p className="text-[11px] text-ink-soft mb-1">شماره حواله</p>}
              <input
                className="input"
                value={it.receiptNumber || ""}
                onChange={(e) => updateRow(i, "receiptNumber", e.target.value)}
              />
            </div>}
            <div>
              {i === 0 && <p className="text-[11px] text-ink-soft mb-1">تعداد</p>}
              <input
                type="number"
                min="0"
                className="input"
                value={it.quantity}
                onChange={(e) => updateRow(i, "quantity", e.target.value)}
              />
            </div>
            <div>
              {i === 0 && <p className="text-[11px] text-ink-soft mb-1">ارزش کل (ریال)</p>}
              <MoneyInput
                className="input"
                value={it.goodsValue ?? ""}
                onChange={(e) => updateRow(i, "goodsValue", e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => removeRow(i)}
              className="text-ink-soft hover:text-danger shrink-0 mb-2.5"
              title="حذف این قلم"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={addRow} className="btn-ghost border border-line text-xs">
        <PlusCircle size={15} /> افزودن قلم دیگر
      </button>
    </div>
  );
}
