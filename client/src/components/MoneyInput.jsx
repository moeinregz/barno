import { useLayoutEffect, useRef } from "react";
import { toLatinDigits } from "../utils/digits";

// فیلد مبلغ: هنگام تایپ، رقم‌ها سه‌تا‌سه‌تا با ویرگول جدا می‌شوند (1,500,000)، ارقام فارسی/عربی هم
// قبول می‌شود، و به onChange مقدار خام انگلیسی (بدون ویرگول) داده می‌شود: e.target.value === "1500000".
// مثل input معمولی استفاده می‌شود: <MoneyInput value={...} onChange={(e) => ...} />
export const groupDigits = (raw) => {
  const s = String(raw ?? "");
  if (!s) return "";
  const [int, dec] = s.split(".");
  const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dec !== undefined ? `${g}.${dec}` : g;
};

export const cleanMoney = (v) => {
  let s = toLatinDigits(String(v ?? "")).replace(/[^\d.]/g, "");
  const i = s.indexOf(".");
  if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, "");
  return s;
};

export default function MoneyInput({ value, onChange, className = "input", min, type, ...rest }) {
  const ref = useRef(null);
  const caretDigits = useRef(null); // تعداد رقم‌های قبل از مکان‌نما پس از آخرین تایپ
  const shown = groupDigits(value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || caretDigits.current === null || document.activeElement !== el) return;
    let seen = 0, pos = 0;
    while (pos < el.value.length && seen < caretDigits.current) {
      if (/[\d.]/.test(el.value[pos])) seen += 1;
      pos += 1;
    }
    el.setSelectionRange(pos, pos);
    caretDigits.current = null;
  });

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode="decimal"
      dir="ltr"
      autoComplete="off"
      className={className}
      value={shown}
      onChange={(e) => {
        const el = e.target;
        const before = el.value.slice(0, el.selectionStart ?? el.value.length);
        caretDigits.current = cleanMoney(before).length;
        const raw = cleanMoney(el.value);
        onChange?.({ ...e, target: { name: el.name, value: raw }, currentTarget: { name: el.name, value: raw } });
      }}
    />
  );
}
