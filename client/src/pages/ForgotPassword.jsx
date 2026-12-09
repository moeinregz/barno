import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Truck, KeyRound, ArrowRight, ShieldCheck } from "lucide-react";
import PasswordStrengthChecklist from "../components/PasswordStrengthChecklist";
import { isPasswordValid } from "../utils/password";
import api from "../api/axios";
import "../styles/home.css";

// جریان سه‌مرحله‌ای فراموشی رمز عبور:
//   ۱) نام کاربری -> کد ۶ رقمی پیامک می‌شود
//   ۲) کد -> در صورت درست بودن یک توکن موقت می‌گیریم
//   ۳) رمز جدید + تکرارش -> ثبت نهایی
export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [username, setUsername] = useState("");
  const [phoneMasked, setPhoneMasked] = useState("");
  const [code, setCode] = useState("");
  const [verifiedToken, setVerifiedToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function handleRequestCode(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/forgot-password/request", { username: username.trim() });
      setPhoneMasked(data.phoneMasked || "");
      setInfo(data.message || "در صورت فعال بودن شماره تماس، کد برایتان پیامک شد.");
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.error || "ارسال کد ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/forgot-password/verify", { username: username.trim(), code: code.trim() });
      setVerifiedToken(data.verifiedToken);
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.error || "کد وارد شده اشتباه است.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("رمز عبور و تکرار آن یکسان نیستند.");
      return;
    }
    if (!isPasswordValid(newPassword)) {
      setError("رمز عبور وارد شده شرایط لازم را ندارد.");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/forgot-password/reset", {
        username: username.trim(),
        verifiedToken,
        newPassword,
        confirmPassword,
      });
      navigate("/login", { state: { passwordResetDone: true } });
    } catch (err) {
      setError(err.response?.data?.error || "ثبت رمز جدید ناموفق بود.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="brn brn-navy-bg min-h-screen flex items-center justify-center px-5 py-16" dir="rtl">
      <div className="brn-blob pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
      <div className="brn-blob pointer-events-none absolute bottom-0 -left-20 h-64 w-64 rounded-full bg-[#d8b876]/10 blur-3xl" />

      <div className="relative w-full max-w-sm">
        <div className="flex flex-col items-center mb-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#b0d1eb] text-[#0a1930] shadow-[0_8px_24px_rgba(176,209,235,0.4)] mb-3">
            <Truck size={26} strokeWidth={2.4} />
          </span>
          <h1 className="text-xl font-black text-white">باربری بارنو</h1>
          <p className="text-sm text-white/50 mt-1">بازیابی رمز عبور</p>
        </div>

        <div className="rounded-[1.75rem] bg-white/[0.06] border border-white/10 backdrop-blur-xl shadow-[0_25px_60px_rgba(0,0,0,0.35)] p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2 text-white/70 text-xs font-bold mb-1">
            <KeyRound size={14} className="text-[#b0d1eb]" />
            مرحله {step} از ۳
          </div>

          {step === 1 && (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-white/60 mb-1.5">نام کاربری</label>
                <input
                  type="text"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="نام کاربری خود را وارد کنید"
                  dir="ltr"
                />
              </div>
              {error && <ErrorBox message={error} />}
              <SubmitButton loading={loading} label="ارسال کد پیامکی" />
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleVerifyCode} className="space-y-4">
              {info && <p className="text-xs text-white/60 leading-6">{info} {phoneMasked && <span dir="ltr">({phoneMasked})</span>}</p>}
              <div>
                <label className="block text-xs font-bold text-white/60 mb-1.5">کد پیامک‌شده</label>
                <input
                  type="text"
                  required
                  autoFocus
                  inputMode="numeric"
                  maxLength={6}
                  className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-center text-lg tracking-[0.5em] text-white placeholder:text-white/30 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="------"
                  dir="ltr"
                />
              </div>
              {error && <ErrorBox message={error} />}
              <SubmitButton loading={loading} label="تایید کد" />
              <button
                type="button"
                onClick={() => { setStep(1); setCode(""); setError(""); }}
                className="w-full text-center text-[11px] font-bold text-white/40 hover:text-white/70 transition-colors"
              >
                نام کاربری اشتباه بود؟ برگشت
              </button>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-white/60 mb-1.5">رمز عبور جدید</label>
                <input
                  type="password"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  dir="ltr"
                />
                {newPassword && <PasswordStrengthChecklist password={newPassword} />}
              </div>
              <div>
                <label className="block text-xs font-bold text-white/60 mb-1.5">تکرار رمز عبور جدید</label>
                <input
                  type="password"
                  required
                  className="w-full rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  dir="ltr"
                />
              </div>
              {error && <ErrorBox message={error} />}
              <SubmitButton loading={loading} label="ثبت رمز جدید" />
            </form>
          )}

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-white/35 pt-1">
            <ShieldCheck size={12} className="text-[#b0d1eb]" /> اتصال شما رمزنگاری و امن است
          </p>
        </div>

        <Link
          to="/login"
          className="mt-5 flex items-center justify-center gap-1.5 text-sm font-semibold text-white/70 hover:text-white transition-colors"
        >
          <ArrowRight size={14} /> بازگشت به صفحه ورود
        </Link>
      </div>
    </div>
  );
}

function ErrorBox({ message }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-bold text-red-200">
      {message}
    </div>
  );
}

function SubmitButton({ loading, label }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="brn-shimmer w-full flex items-center justify-center gap-2 rounded-xl bg-[#b0d1eb] text-[#0a1930] font-extrabold py-3 text-sm hover:brightness-105 transition disabled:opacity-60"
    >
      {loading ? "در حال پردازش..." : label}
    </button>
  );
}
