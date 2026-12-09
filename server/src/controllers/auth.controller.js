const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const { sendPasswordResetOtp } = require("../services/sms.service");
const { generateOtpCode, generateVerifiedToken } = require("../utils/otp");
const { validatePasswordStrength } = require("../utils/password");
const { usesPayerLabels } = require("../utils/freightLabels");

const OTP_EXPIRY_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const VERIFIED_TOKEN_EXPIRY_MINUTES = 15;

// شماره را برای نمایش در فرانت مخفی می‌کند: 0912***4567
function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone || "";
  return `${phone.slice(0, 4)}***${phone.slice(-4)}`;
}

async function login(req, res) {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "نام کاربری و رمز عبور الزامی است." });
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) {
    return res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است." });
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    return res.status(401).json({ error: "نام کاربری یا رمز عبور اشتباه است." });
  }

  const payload = {
    id: user.id,
    name: user.name,
    username: user.username,
    phone: user.phone,
    role: user.role,
    partnerCompanyId: user.partnerCompanyId || null,
    payerLabels: usesPayerLabels(user.partnerCompanyId), // نمایش «شرکت/مشتری» به‌جای پیش‌کرایه/پس‌کرایه (تیک تنظیمات شرکت)
  };
  const token = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "8h",
  });

  res.json({ token, user: payload });
}

async function me(req, res) {
  res.json({ user: { ...req.user, payerLabels: usesPayerLabels(req.user?.partnerCompanyId) } });
}

// ---------------------------------------------------------------------
// فراموشی رمز عبور - جریان سه‌مرحله‌ای:
//   ۱) request: کاربر نام کاربری را می‌دهد -> اگر شماره تماس فعال دارد،
//      یک کد ۶ رقمی پیامک می‌شود.
//   ۲) verify: کاربر کد را وارد می‌کند -> اگر درست بود، یک توکن موقت
//      برمی‌گردد که مرحله‌ی بعد را بدون نیاز به کد دوباره انجام می‌دهد.
//   ۳) reset: کاربر با همان توکن، رمز جدید (+ تکرارش) را ثبت می‌کند.
// ---------------------------------------------------------------------

async function requestPasswordReset(req, res) {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ error: "نام کاربری الزامی است." });
  }

  const user = await prisma.user.findUnique({ where: { username } });

  // برای جلوگیری از فاش‌شدن اینکه چه نام‌کاربری‌هایی وجود دارند، در حالت
  // «کاربر پیدا نشد» یا «شماره تماس ندارد» هم پیام یکسان (و موفق) می‌دهیم؛
  // فقط وقتی واقعاً پیامک بشود phone (ماسک‌شده) را برمی‌گردانیم.
  if (!user || !user.isActive || !user.phone) {
    return res.json({
      sent: false,
      message: "اگر این نام کاربری با یک شماره تماس فعال ثبت شده باشد، کد بازیابی برایش پیامک می‌شود.",
    });
  }

  // کدهای قبلیِ استفاده‌نشده‌ی همین کاربر را باطل می‌کنیم تا فقط آخرین
  // کد معتبر باشد.
  await prisma.passwordResetOtp.updateMany({
    where: { userId: user.id, consumed: false },
    data: { consumed: true },
  });

  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await prisma.passwordResetOtp.create({
    data: { userId: user.id, code, expiresAt },
  });

  await sendPasswordResetOtp(user.phone, { code, minutes: OTP_EXPIRY_MINUTES });

  res.json({
    sent: true,
    phoneMasked: maskPhone(user.phone),
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    message: "کد بازیابی پیامک شد.",
  });
}

async function verifyPasswordResetCode(req, res) {
  const { username, code } = req.body;
  if (!username || !code) {
    return res.status(400).json({ error: "نام کاربری و کد الزامی است." });
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    return res.status(400).json({ error: "کد وارد شده معتبر نیست." });
  }

  const otp = await prisma.passwordResetOtp.findFirst({
    where: { userId: user.id, consumed: false },
    orderBy: { createdAt: "desc" },
  });

  if (!otp || otp.expiresAt < new Date()) {
    return res.status(400).json({ error: "کد منقضی شده است. دوباره درخواست کد بدهید." });
  }

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.passwordResetOtp.update({ where: { id: otp.id }, data: { consumed: true } });
    return res.status(400).json({ error: "تعداد تلاش‌های مجاز تمام شد. دوباره درخواست کد بدهید." });
  }

  if (otp.code !== String(code).trim()) {
    await prisma.passwordResetOtp.update({ where: { id: otp.id }, data: { attempts: otp.attempts + 1 } });
    return res.status(400).json({ error: "کد وارد شده اشتباه است." });
  }

  const verifiedToken = generateVerifiedToken();
  await prisma.passwordResetOtp.update({
    where: { id: otp.id },
    data: {
      verifiedToken,
      // بعد از تایید، ۱۵ دقیقه فرصت برای ثبت رمز جدید - مهلت را همینجا تمدید می‌کنیم.
      expiresAt: new Date(Date.now() + VERIFIED_TOKEN_EXPIRY_MINUTES * 60 * 1000),
    },
  });

  res.json({ verifiedToken, expiresInMinutes: VERIFIED_TOKEN_EXPIRY_MINUTES });
}

async function resetPassword(req, res) {
  const { username, verifiedToken, newPassword, confirmPassword } = req.body;
  if (!username || !verifiedToken || !newPassword || !confirmPassword) {
    return res.status(400).json({ error: "همه فیلدها الزامی است." });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: "رمز عبور و تکرار آن یکسان نیستند." });
  }

  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    return res.status(400).json({ error: strength.message });
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    return res.status(400).json({ error: "درخواست نامعتبر است." });
  }

  const otp = await prisma.passwordResetOtp.findFirst({
    where: { userId: user.id, consumed: false, verifiedToken },
    orderBy: { createdAt: "desc" },
  });

  if (!otp || otp.expiresAt < new Date()) {
    return res.status(400).json({ error: "مهلت ثبت رمز جدید تمام شده. از اول تلاش کنید." });
  }

  const hashed = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { password: hashed } }),
    prisma.passwordResetOtp.update({ where: { id: otp.id }, data: { consumed: true } }),
  ]);

  res.json({ success: true, message: "رمز عبور با موفقیت تغییر کرد. حالا می‌توانید وارد شوید." });
}

module.exports = { login, me, requestPasswordReset, verifyPasswordResetCode, resetPassword };
