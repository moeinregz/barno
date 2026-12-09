// ذخیره‌ی پیش‌نویس فرم‌ها: وقتی کاربر از صفحه می‌رود و برمی‌گردد (یا صفحه رفرش می‌شود) اطلاعات نپرد.
// پیش‌نویس در localStorage مرورگر نگه داشته می‌شود و بعد از ۲۴ ساعت خودکار دور ریخته می‌شود.
const TTL_MS = 24 * 60 * 60 * 1000;

export function loadDraft(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    if (!raw || typeof raw !== "object" || Date.now() - (raw.savedAt || 0) > TTL_MS) return null;
    return raw.data || null;
  } catch {
    return null;
  }
}

export function saveDraft(key, data) {
  try { localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data })); } catch { /* پر بودن حافظه مهم نیست */ }
}

export function clearDraft(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}
