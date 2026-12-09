// ارقام فارسی (۰-۹) و عربی (٠-٩) را به انگلیسی تبدیل می‌کند؛ جداکننده‌ی هزارگان/اعشار فارسی هم عادی می‌شود.
export function toLatinDigits(str) {
  return String(str ?? "")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
}

const HAS_NON_LATIN = /[۰-۹٠-٩٫٬]/;

// یک‌بار در main.jsx: هر چیزی که کاربر در هر input/textarea (به‌جز رمز) تایپ یا paste کند، ارقامش انگلیسی می‌شود
// تا «۱۲۳» و «123» همه‌جا یک مقدار باشند. قبل از React اجرا می‌شود (capture)، پس state هم مقدار انگلیسی می‌گیرد.
export function installDigitNormalizer() {
  if (typeof document === "undefined" || window.__digitNormalizer) return;
  window.__digitNormalizer = true;
  document.addEventListener(
    "input",
    (e) => {
      const el = e.target;
      if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) return;
      if (el.type === "password" || el.type === "file" || el.type === "checkbox" || el.type === "radio") return;
      const v = el.value;
      if (typeof v !== "string" || !HAS_NON_LATIN.test(v)) return;
      const pos = el.selectionStart;
      const proto = el.tagName === "INPUT" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      // setter اصلی (نه setter ردیاب React) تا React تغییر را ببیند و onChange بزند
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, toLatinDigits(v));
      try { if (pos !== null) el.setSelectionRange(pos, pos); } catch { /* type=email و مانند آن */ }
    },
    true
  );
}
