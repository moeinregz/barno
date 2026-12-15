// محاسبه‌ی خودکار مرحله (۱ تا ۴) یک مرسوله از روی داده‌های خودش - دیگر
// نیازی به تغییر دستی مرحله توسط ادمین نیست. هر بار یک مرسوله ساخته یا
// ویرایش می‌شود (چه از فرم دستی، چه از عامل sync فاکسپرو)، این تابع باید
// روی نسخه‌ی نهایی/merge‌شده‌ی فیلدهای مرسوله صدا زده شود.
//
// دقیقاً ۴ مرحله (هم‌خوان با server/src/utils/stages.js):
//   ۱ «ثبت فاکتور»   -> پیش‌فرض، همیشه حداقل همین (لحظه‌ی ثبت فاکتور)
//   ۲ «ارسال شده»    -> isSend              (فاکس‌پرو: FactorsInfo.IsSend = 1)
//   ۳ «رسید به مقصد» -> arrivedAtDestination (فاکس‌پرو: FactorsInfo.IsReceived = 1)
//   ۴ «تحویل گیرنده» -> isTahvil            (فاکس‌پرو: FactorsInfo.IsTahvil = 1)
//
// ۰ یعنی هنوز نشده، ۱ یعنی شده. شماره رسید (ShResid) فقط کلید پیدا کردن همان
// ردیف در FactorsInfo است و دیگر خودش باعث رفتن به مرحله‌ی ۲ نمی‌شود.
//
// مرسوله‌های فاکس‌پرو (foxproRowId دارند) فقط و فقط از روی همین سه فلگ
// مرحله می‌گیرند - تاریخ‌های ارسال/تحویل فقط برای نمایش‌اند. مرسوله‌های
// دستی (که فلگ فاکس‌پرو ندارند) علاوه بر فلگ، با پر بودن «تاریخ ارسال» و
// «تاریخ تحویل» هم به مرحله‌ی ۲ و ۴ می‌روند.
//
// هر مرحله شرط مرحله‌ی قبلی را لازم ندارد؛ بالاترین شرط برقرار، مرحله را
// تعیین می‌کند (چون ترتیب تیک‌خوردن در FoxPro همیشه تضمین‌شده نیست).
//
// بار برگشتی (fields.isReturnLoad = فاکس‌پرو: ستون برگشتی = ۲): ۵ مرحله
//   ۱ «ثبت فاکتور» (فقط قبل از آنکه برگشتی شناخته شود)   ۲ «بار تحویل گرفته شد» -> خودِ فلگ برگشتی
//   ۳ «ارسال شد» -> isSend   ۴ «رسید به مقصد» -> arrivedAtDestination   ۵ «تحویل داده شد» -> isTahvil
function computeAutoStage(fields) {
  const fromFoxpro = fields.foxproRowId !== undefined && fields.foxproRowId !== null;
  const delivered = Boolean(fields.isTahvil) || (!fromFoxpro && Boolean(fields.actualDeliveryDate));
  const sent = Boolean(fields.isSend) || (!fromFoxpro && Boolean(fields.dispatchDate));

  if (fields.isReturnLoad) {
    if (delivered) return 5;
    if (fields.arrivedAtDestination) return 4;
    if (sent) return 3;
    return !fromFoxpro && fields.receivedFromReceiver === false ? 1 : 2;
  }
  if (delivered) return 4;
  if (fields.arrivedAtDestination) return 3;
  if (sent) return 2;
  return 1;
}

// یک یادداشت خودکار مناسب برای تاریخچه‌ی تغییر مرحله (ParcelStatusHistory)
// می‌سازد تا معلوم باشد این تغییر دستی نبوده.
function autoStageNote(stage, isReturn = false) {
  if (isReturn) {
    return ({
      1: "ثبت اولیه مرسوله",
      2: "خودکار: بار برگشتی تحویل گرفته شد",
      3: "خودکار: ارسال ثبت شد",
      4: "خودکار: رسیدن به مقصد تیک خورد",
      5: "خودکار: تحویل به گیرنده تیک خورد",
    })[stage] || "تغییر خودکار مرحله";
  }
  const NOTES = {
    1: "ثبت اولیه مرسوله",
    2: "خودکار: ارسال ثبت شد",
    3: "خودکار: رسیدن به مقصد تیک خورد",
    4: "خودکار: تحویل به گیرنده تیک خورد",
  };
  return NOTES[stage] || "تغییر خودکار مرحله";
}

module.exports = { computeAutoStage, autoStageNote };
