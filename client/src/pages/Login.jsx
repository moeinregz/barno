import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Truck, LogIn, User, Lock, Eye, EyeOff, ShieldCheck, MapPinned,
  Handshake, Building2, ArrowLeft, Sparkles,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import "../styles/home.css";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "ورود ناموفق بود. دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="brn min-h-screen grid lg:grid-cols-2" dir="rtl">
      {/* ============================================================ Branding panel (hidden on small screens) ============================================================ */}
      <div className="brn-navy-bg relative hidden lg:flex flex-col justify-between overflow-hidden p-12 text-white">
        <div className="brn-blob pointer-events-none absolute -top-40 -right-40 h-[30rem] w-[30rem] rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <div className="brn-blob pointer-events-none absolute bottom-0 -left-24 h-80 w-80 rounded-full bg-[#d8b876]/10 blur-3xl" />

        <PackageFloatIcons />

        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#b0d1eb] text-[#0a1930] shadow-[0_8px_24px_rgba(176,209,235,0.35)]">
              <Truck size={24} strokeWidth={2.4} />
            </span>
            <div>
              <p className="font-extrabold text-xl tracking-tight">باربری بارنو</p>
              <p className="text-white/45 text-xs font-medium">پنل مدیریت اختصاصی</p>
            </div>
          </div>
        </div>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b0d1eb]/30 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-[#b0d1eb] mb-6">
            <Sparkles size={13} /> دسترسی امن و اختصاصی
          </span>
          <h1 className="text-3xl font-black leading-[1.5]">
            هماهنگی حمل بار، <span className="brn-text-gradient">حالا از یک پنل واحد</span>
          </h1>
          <p className="text-white/50 mt-4 leading-8 text-sm">
            مدیریت فاکتورها، رهگیری محموله‌ها و هماهنگی با باربری‌های همکار — همه‌جا، همه‌وقت، با یک ورود امن.
          </p>

          {/* animated route strip */}
          <div className="relative flex items-center gap-3 mt-9 text-[11px] font-bold text-white/45">
            <span className="flex items-center gap-1.5 shrink-0"><Building2 size={13} className="text-[#b0d1eb]" /> شرکت شما</span>
            <span className="flex-1 brn-road" />
            <div className="brn-truck-track absolute inset-x-14 -top-2.5 h-4">
              <Truck size={16} className="brn-truck text-[#b0d1eb]" />
            </div>
            <span className="flex items-center gap-1.5 shrink-0">مقصد <MapPinned size={13} className="text-[#d8b876]" /></span>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-8">
            {[
              { icon: Handshake, t: "480+ شرکت همکار" },
              { icon: ShieldCheck, t: "بیمه کامل مرسولات" },
            ].map((c) => (
              <span key={c.t} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-white/70">
                <c.icon size={15} className="text-[#b0d1eb]" /> {c.t}
              </span>
            ))}
          </div>
        </div>

        <p className="relative text-white/30 text-xs">© {new Date().getFullYear()} باربری بارنو — کلیه حقوق محفوظ است.</p>
      </div>

      {/* ============================================================ Form panel ============================================================ */}
      <div className="brn-navy-bg lg:bg-none lg:bg-white relative flex items-center justify-center px-5 py-16 min-h-screen">
        {/* mobile-only ambient glow since navy bg carries over on small screens */}
        <div className="brn-blob lg:hidden pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <div className="brn-blob lg:hidden pointer-events-none absolute bottom-0 -left-20 h-64 w-64 rounded-full bg-[#d8b876]/10 blur-3xl" />

        <div className="relative w-full max-w-sm">
          {/* mobile brand header */}
          <div className="lg:hidden flex flex-col items-center mb-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#b0d1eb] text-[#0a1930] shadow-[0_8px_24px_rgba(176,209,235,0.4)] mb-3">
              <Truck size={26} strokeWidth={2.4} />
            </span>
            <h1 className="text-xl font-black text-white">باربری بارنو</h1>
            <p className="text-sm text-white/50 mt-1">پنل مدیریت اختصاصی</p>
          </div>

          <div className="hidden lg:block mb-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold mb-4">
              <LogIn size={13} /> ورود به پنل
            </span>
            <h2 className="text-2xl font-black text-[#0a1930]">خوش آمدید</h2>
            <p className="text-sm text-[#5b7288] mt-1.5">برای دسترسی به پنل، اطلاعات کاربری خود را وارد کنید.</p>
          </div>

          {/* login card */}
          <form
            onSubmit={handleSubmit}
            className="rounded-[1.75rem] bg-white/[0.06] lg:bg-white border border-white/10 lg:border-[#0a1930]/8 backdrop-blur-xl lg:backdrop-blur-none shadow-[0_25px_60px_rgba(0,0,0,0.35)] lg:shadow-[0_20px_50px_rgba(14,28,51,0.1)] p-6 sm:p-7 space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-white/60 lg:text-[#5b7288] mb-1.5">نام کاربری</label>
              <div className="relative">
                <User size={16} className="absolute top-1/2 -translate-y-1/2 right-3.5 text-white/35 lg:text-[#0a1930]/35" />
                <input
                  type="text"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-white/15 lg:border-[#dee9f3] bg-white/[0.04] lg:bg-[#f5faff] pr-10 pl-3.5 py-2.5 text-sm text-white lg:text-[#0a1930] placeholder:text-white/30 lg:placeholder:text-[#0a1930]/35 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  dir="ltr"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-white/60 lg:text-[#5b7288] mb-1.5">رمز عبور</label>
              <div className="relative">
                <Lock size={16} className="absolute top-1/2 -translate-y-1/2 right-3.5 text-white/35 lg:text-[#0a1930]/35" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  className="w-full rounded-xl border border-white/15 lg:border-[#dee9f3] bg-white/[0.04] lg:bg-[#f5faff] pr-10 pl-10 py-2.5 text-sm text-white lg:text-[#0a1930] placeholder:text-white/30 lg:placeholder:text-[#0a1930]/35 outline-none focus:border-[#b0d1eb]/60 focus:ring-2 focus:ring-[#b0d1eb]/25 transition-all"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute top-1/2 -translate-y-1/2 left-3.5 text-white/35 lg:text-[#0a1930]/35 hover:text-white lg:hover:text-[#0a1930] transition-colors"
                  tabIndex={-1}
                  aria-label={showPassword ? "پنهان کردن رمز" : "نمایش رمز"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="flex justify-start -mt-1">
              <Link
                to="/forgot-password"
                className="text-[11px] font-bold text-white/50 lg:text-[#2c5490] hover:text-white lg:hover:text-[#0a1930] transition-colors"
              >
                رمز عبور را فراموش کرده‌اید؟
              </Link>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-400/30 bg-red-500/10 lg:bg-[#fbe3e3] px-3.5 py-2.5 text-xs font-bold text-red-200 lg:text-[#d93a3a]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="brn-shimmer w-full flex items-center justify-center gap-2 rounded-xl bg-[#b0d1eb] text-[#0a1930] font-extrabold py-3 text-sm hover:brightness-105 transition disabled:opacity-60"
            >
              <LogIn size={16} />
              {loading ? "در حال ورود..." : "ورود به پنل"}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-[11px] text-white/35 lg:text-[#5b7288] pt-1">
              <ShieldCheck size={12} className="text-[#b0d1eb] lg:text-[#5c86ac]" /> اتصال شما رمزنگاری و امن است
            </p>
          </form>

          <a
            href="/track"
            className="mt-5 flex items-center justify-center gap-1.5 text-sm font-semibold text-white/70 lg:text-[#2c5490] hover:text-white lg:hover:text-[#0a1930] transition-colors"
          >
            مشتری هستید؟ رهگیری بار <ArrowLeft size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}

function PackageFloatIcons() {
  return (
    <>
      <ShieldCheck size={26} className="brn-float absolute top-24 left-16 text-[#d8b876]/25 pointer-events-none" />
      <MapPinned size={22} className="brn-float-delay absolute bottom-40 left-10 text-white/10 pointer-events-none" />
      <Handshake size={24} className="brn-float-delay2 absolute top-1/2 left-24 text-[#b0d1eb]/15 pointer-events-none" />
    </>
  );
}
