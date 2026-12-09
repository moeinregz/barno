// نام کالاهای فاکس‌پرو گاهی «نام // تعداد» است و تعداد ستون صفر می‌آید:
// «//» با « - » عوض می‌شود و اگر تعداد صفر بود، عدد انتهای نام به‌عنوان تعداد خوانده می‌شود.
export function fixItem(it) {
  const raw = String(it?.title ?? "");
  // فقط نام کالا: هرچه بعد از «//» است (عدد/تعداد) حذف می‌شود.
  const title = raw.split("//")[0].trim();
  let quantity = it?.quantity;
  if (!Number(quantity)) {
    const m = raw.match(/\/\/+\s*(\d+(?:[.,]\d+)?)\s*$/);
    if (m) quantity = Number(m[1].replace(",", "."));
  }
  return { ...it, title: title || "—", quantity };
}
