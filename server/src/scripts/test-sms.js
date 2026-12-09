// تست سریع اتصال به پنل ایران‌پیامک - از همون تابع sendSms واقعی استفاده
// می‌کند (همونی که پیامک مراحل/تیکت/رمز عبور هم ازش رد می‌شن)، پس اگه این
// تست جواب داد، یعنی SMS_API_KEY و SMS_LINE_NUMBER درستن و بقیه‌ی سیستم هم
// درست کار می‌کنه.
//
// اجرا (از پوشه‌ی server):
//   node scripts/test-sms.js 09123456789
//   node scripts/test-sms.js 09123456789 "یه متن دلخواه برای تست"

require("dotenv").config();
const { sendSms } = require("../src/services/sms.service");

const phone = process.argv[2];
const text = process.argv[3] || "این یک پیامک تستی از پنل بارنو است.";

if (!phone) {
  console.error("استفاده: node scripts/test-sms.js 09123456789 [متن دلخواه]");
  process.exit(1);
}

sendSms(phone, text).then(() => {
  console.log(`درخواست ارسال به ${phone} فرستاده شد. لاگ بالا رو ببینید - اگه خطایی نبود یعنی پنل ایران‌پیامک قبولش کرده.`);
});
