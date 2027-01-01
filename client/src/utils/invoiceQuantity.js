// A quantity is always a positive integer; 1 is the default for a new or cleared row.
// Keep the last valid value for nonnumeric/overflow edits, instead of silently accepting them.
export function invoiceQuantity(value, fallback = "1") {
  const ascii = String(value ?? "").trim().replace(/[۰-۹]/g, d => String(d.charCodeAt(0)-0x06f0)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x0660));
  if (ascii === "" || /^0+$/.test(ascii)) return "1";
  const n = Number(ascii);
  if (/^\d+$/.test(ascii) && Number.isSafeInteger(n) && n > 0) return String(n);
  return fallback;
}
