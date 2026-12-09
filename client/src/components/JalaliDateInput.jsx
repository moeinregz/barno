import { useMemo } from "react";
import { X } from "lucide-react";
import { isoToJalali, jalaliToIso, jalaliMonthLength, todayJalali, JALALI_MONTHS } from "../utils/jalali";

// انتخابگر تاریخ شمسی (سال / ماه / روز، همه عددی). مقدار ورودی و خروجی همچنان رشته‌ی میلادی
// "YYYY-MM-DD" است (همان چیزی که input type="date" می‌داد)، پس فرم‌ها و سرور هیچ تغییری نمی‌کنند.
const fa = (n) => Number(n).toLocaleString("en-US", { useGrouping: false });

// تغییر یکی از اجزا؛ اگر هنوز تاریخی نبود از امروز شروع می‌کند. روز به طول ماه محدود می‌شود (مثلاً ۳۱ مهر -> ۳۰).
export function applyPart(valueIso, part, v, today = todayJalali()) {
  const cur = /^\d{4}-\d{2}-\d{2}/.test(valueIso || "") ? isoToJalali(String(valueIso).slice(0, 10)) : today;
  const next = { ...cur, [part]: Number(v) };
  next.jd = Math.min(next.jd, jalaliMonthLength(next.jy, next.jm));
  return jalaliToIso(next.jy, next.jm, next.jd);
}

export default function JalaliDateInput({ value, onChange, disabled = false, className = "" }) {
  const today = useMemo(() => todayJalali(), []);
  const j = useMemo(
    () => (/^\d{4}-\d{2}-\d{2}/.test(value || "") ? isoToJalali(String(value).slice(0, 10)) : null),
    [value]
  );

  const years = useMemo(() => {
    const lo = Math.min(today.jy - 5, j?.jy ?? Infinity);
    const hi = Math.max(today.jy + 5, j?.jy ?? -Infinity);
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  }, [today.jy, j?.jy]);

  const maxDay = jalaliMonthLength(j?.jy ?? today.jy, j?.jm ?? today.jm);
  const set = (part) => (e) => onChange(e.target.value === "" ? "" : applyPart(value, part, e.target.value, today));

  return (
    // ترتیب چپ‌به‌راست «سال / ماه / روز» مثل متن تاریخ (۱۴۰۵/۸/۱)
    <div className={`flex items-center gap-1.5 ${className}`} dir="ltr">
      <select className="input !w-auto !px-2" aria-label="سال" disabled={disabled} value={j?.jy ?? ""} onChange={set("jy")}>
        <option value="">سال</option>
        {years.map((y) => (
          <option key={y} value={y}>{fa(y)}</option>
        ))}
      </select>
      <span className="text-ink-soft">/</span>
      <select
        className="input !w-auto !px-2"
        aria-label="ماه"
        title={j ? JALALI_MONTHS[j.jm - 1] : undefined}
        disabled={disabled}
        value={j?.jm ?? ""}
        onChange={set("jm")}
      >
        <option value="">ماه</option>
        {JALALI_MONTHS.map((name, i) => (
          <option key={name} value={i + 1} title={name}>{fa(i + 1)}</option>
        ))}
      </select>
      <span className="text-ink-soft">/</span>
      <select className="input !w-auto !px-2" aria-label="روز" disabled={disabled} value={j?.jd ?? ""} onChange={set("jd")}>
        <option value="">روز</option>
        {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>{fa(d)}</option>
        ))}
      </select>
      {j && !disabled && (
        <button type="button" onClick={() => onChange("")} className="text-ink-soft hover:text-danger" title="پاک کردن تاریخ">
          <X size={16} />
        </button>
      )}
    </div>
  );
}
