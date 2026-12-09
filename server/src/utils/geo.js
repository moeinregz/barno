// فاصله‌ی هوایی (کیلومتر) بین دو نقطه جغرافیایی - فرمول Haversine.
// برای پیدا کردن نزدیک‌ترین انبار تخلیه بار به آدرس گیرنده استفاده می‌شود؛
// دقت این فرمول برای این کاربرد (انتخاب نزدیک‌ترین شهرستان) کاملاً کافی است
// و نیازی به فاصله‌ی مسیر جاده‌ای (routing) نیست.
const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

// warehouses: [{ ...row, lat, lng }] - ردیف‌های بدون مختصات نادیده گرفته می‌شوند.
// برمی‌گرداند: { warehouse, distanceKm } یا null اگر هیچ انباری مختصات نداشت.
function findNearestWarehouse(lat, lng, warehouses) {
  let best = null;
  let bestDistance = Infinity;
  for (const w of warehouses) {
    if (w.lat == null || w.lng == null) continue;
    const d = haversineKm(lat, lng, w.lat, w.lng);
    if (d < bestDistance) {
      bestDistance = d;
      best = w;
    }
  }
  if (!best) return null;
  return { warehouse: best, distanceKm: bestDistance };
}

module.exports = { haversineKm, findNearestWarehouse };
