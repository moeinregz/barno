const crypto = require("crypto");

// کد عددی ۶ رقمی (همیشه ۶ رقم، حتی اگر با صفر شروع شود).
function generateOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

// توکن تصادفی برای مرحله‌ی «ثبت رمز جدید» بعد از تایید کد - کاربر دیگر
// لازم نیست کد را دوباره وارد کند، همین توکن کافی است.
function generateVerifiedToken() {
  return crypto.randomBytes(24).toString("hex");
}

module.exports = { generateOtpCode, generateVerifiedToken };
