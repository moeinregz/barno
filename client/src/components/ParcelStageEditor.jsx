import { useState } from "react";
import { Pencil, Check, X } from "lucide-react";
import api from "../api/axios";
import StageBadge from "./StageBadge";
import { stagesFor } from "../stages";

// نمایش مرحله‌ی مرسوله + (فقط برای ادمین) تغییر دستی آن. مرحله به‌صورت
// پیش‌فرض خودکار است؛ اگر سیستم آن را عوض نکرد، ادمین می‌تواند یکی از ۴ مرحله
// (برای بار برگشتی ۵ مرحله) را انتخاب کند یا با گزینه‌ی «خودکار» به محاسبه‌ی خودکار برگردد.
export default function ParcelStageEditor({ parcel, canEdit, onSaved }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(parcel.stage));
  const [sendSms, setSendSms] = useState(true);
  const [saving, setSaving] = useState(false);

  function openEditor() {
    setValue(String(parcel.stage));
    setSendSms(true);
    setOpen(true);
  }

  async function save() {
    const isAuto = value === "auto";
    if (!isAuto && Number(value) === parcel.stage && parcel.stageManual) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/parcels/${parcel.id}/status`, isAuto ? { auto: true, sendSms } : { stage: Number(value), sendSms });
      setOpen(false);
      await onSaved?.();
    } catch (err) {
      alert(err.response?.data?.error || "تغییر مرحله ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <StageBadge stage={parcel.stage} isReturnLoad={parcel.isReturnLoad} />
        {parcel.stageManual && (
          <span className="badge bg-accent-soft text-navy text-[10px]" title="مرحله را ادمین دستی تعیین کرده است">دستی</span>
        )}
        {canEdit && (
          <button type="button" onClick={openEditor} className="text-ink-soft hover:text-navy" title="تغییر دستی مرحله">
            <Pencil size={14} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 min-w-[170px]">
      <select className="input !py-1.5 text-xs" value={value} onChange={(e) => setValue(e.target.value)}>
        {stagesFor(parcel.isReturnLoad).map((s) => (
          <option key={s.stage} value={s.stage}>
            {s.stage}. {s.label}
          </option>
        ))}
        <option value="auto">خودکار (از روی اطلاعات مرسوله)</option>
      </select>
      <label className="flex items-center gap-1.5 text-[11px] text-ink-soft cursor-pointer">
        <input type="checkbox" className="h-3.5 w-3.5 accent-brand" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} />
        ارسال پیامک برای گیرنده
      </label>
      <div className="flex items-center gap-2">
        <button type="button" onClick={save} disabled={saving} className="btn-primary !py-1 !px-2.5 text-xs">
          <Check size={13} /> {saving ? "..." : "ذخیره"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost border border-line !py-1 !px-2.5 text-xs">
          <X size={13} /> انصراف
        </button>
      </div>
    </div>
  );
}
