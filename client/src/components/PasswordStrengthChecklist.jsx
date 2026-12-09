import { Check, X } from "lucide-react";
import { checkPasswordRules, PASSWORD_RULE_LABELS } from "../utils/password";

// چک‌لیست زنده‌ی قدرت رمز عبور - زیر هر فیلد «رمز عبور جدید» نمایش داده
// می‌شود (هم موقع ساخت کاربر جدید، هم ویرایش کاربر، هم فراموشی رمز).
export default function PasswordStrengthChecklist({ password }) {
  const rules = checkPasswordRules(password);
  return (
    <ul className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
      {PASSWORD_RULE_LABELS.map(({ key, label }) => {
        const ok = rules[key];
        return (
          <li key={key} className={`flex items-center gap-1.5 ${ok ? "text-success" : "text-ink-soft"}`}>
            {ok ? <Check size={12} /> : <X size={12} className="opacity-50" />}
            {label}
          </li>
        );
      })}
    </ul>
  );
}
