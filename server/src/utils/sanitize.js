// حذف کلیدهای حساس از پاسخ‌های JSON برای نقش‌های خاص.
// «کد مورد انتظار تحویل» (expectedDeliveryCode) در روش قدیمی را خود شرکت ثبت می‌کرد و دیگر استفاده نمی‌شود
// (تایید با وب‌سرویس پاکشوماست)، ولی ستون هنوز در دیتابیس هست و ممکن است مقدارهای قدیمی داشته باشد؛ پس
// تحویل‌دهنده (EMPLOYEE) همچنان نباید آن را در پاسخ‌ها ببیند.
// چون مرسوله در پاسخ‌های زیادی (فاکتور، تیکت، لیست مرسوله‌ها ...) تو در تو می‌آید، این‌جا
// به‌صورت یک‌جا و بازگشتی از همه‌ی پاسخ‌ها پاک می‌شود.
function stripKeys(value, keys) {
  if (Array.isArray(value)) return value.map((v) => stripKeys(v, keys));
  if (value && typeof value === "object" && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (keys.includes(k)) continue;
      out[k] = stripKeys(v, keys);
    }
    return out;
  }
  return value;
}

function hideExpectedCodeFromStaff(req, res, next) {
  const original = res.json.bind(res);
  res.json = body => {
    const role=req.user?.role;
    if (!role||role==="ADMIN") return original(body);
    const hidden=["financeTerms","postReceivedAmount","postReceivedBy","receiptUserId"];
    if(role==="EMPLOYEE")hidden.push("expectedDeliveryCode");
    return original(stripKeys(body,hidden));
  };
  next();
}

module.exports = { stripKeys, hideExpectedCodeFromStaff };
