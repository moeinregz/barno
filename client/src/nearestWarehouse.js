import api from "./api/axios";

// آدرس کامل گیرنده را می‌گیرد، سمت سرور با نشان جغرافیایی‌سنجی (geocode)
// می‌شود و نزدیک‌ترین انبار تخلیه بار (از پنل «انبارهای تخلیه بار») برمی‌گردد.
// خروجی: { label, distanceKm, warehouse } یا null اگر چیزی پیدا نشد/خطا داد.
// فرم‌ها این را روی onBlur فیلد «آدرس گیرنده» صدا می‌زنند - خودش debounce
// نمی‌کند چون روی هر keystroke اجرا نمی‌شود.
//
// point (اختیاری): {lat, lng} - اگر کاربر خودش موقعیت را از روی نقشه
// انتخاب کرده باشد (AddressMapPicker)، این مختصات دقیق مستقیماً فرستاده
// می‌شود و سرور دیگر اصلاً نیازی به geocode کردن متن آدرس ندارد - مطمئن‌ترین
// حالت ممکن، چون هیچ ابهام متنی در آن نیست.
//
// city (اختیاری): حتی بدون point، شهر گیرنده را هم می‌فرستیم - سرور از
// این شهر برای محدود کردن جستجو به همان استان و برای اعتبارسنجی نتیجه
// استفاده می‌کند - بدون آن، برای آدرس‌های با عبارت‌های رایج (مثل «بلوار
// امام خمینی») ممکن است شهر/استان کاملاً اشتباهی برگردد.
export async function suggestNearestWarehouse(address, city, point,companyId,method,invoiceId) {
  if (!city && !point && (!address || address.trim().length < 3)) return null;
  try {
    const params = point
      ? { lat: point.lat, lng: point.lng }
      : { address, city: city || undefined };
    Object.assign(params,{city,companyId,method,invoiceId});
    const { data } = await api.get("/warehouses/nearest", { params });
    if (!data.warehouse) return null;
    const w = data.warehouse;
    return {
      matchType:data.matchType, matchedProvince:data.matchedProvince, label: `${w.province} - ${w.city}`,
      distanceKm: data.distanceKm,
      warehouse: w,
    };
  } catch {
    return null;
  }
}
