import { useEffect, useRef, useState, cloneElement } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Truck, Phone, LogIn, MapPinned, Building2,
  ArrowLeft, ArrowUpLeft, Quote, MapPin, ShieldCheck, Search, Handshake,
  PackageSearch, Warehouse, Route as RouteIcon, HeadphonesIcon, BadgeCheck,
  ClipboardList, PhoneCall, Send, CheckCircle2, Star, Instagram, MessageCircle,
  Map, FileCheck2, Store, Gauge, Banknote, Ruler, Zap,
  MessageSquareText, UserCheck, Users2, Landmark, Award, CalendarClock,
  PackageCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import SeoHead from "../components/SeoHead";
import SiteHeader from "../components/SiteHeader";
import { BRAND_NAME, BRAND_SHORT as BRAND_TAGLINE, PHONE_DISPLAY, PHONE_TEL, ADDRESS, NAV_LINKS } from "../data/siteInfo";
import "../styles/home.css";
import whyBarnoDesktop from "../assets/why-barno-desktop.webp";

const SERVICES = [
  {
    icon: Handshake,
    title: "قرارداد با شرکت‌ها",
    desc: "عقد قرارداد حمل‌ونقل بلندمدت با شرکت‌ها و کارخانه‌ها برای جابه‌جایی منظم بار.",
    grad: "from-[#0f2140] to-[#1c3a68]",
    to: "/services/corporate-freight",
  },
  {
    icon: RouteIcon,
    title: "هماهنگی ناوگان باربری",
    desc: "هماهنگی با شبکه‌ای منتخب از باربری‌های معتبر سراسر کشور برای هر مسیر.",
    grad: "from-[#153054] to-[#2c5490]",
    to: "/services/nationwide-delivery",
  },
  {
    icon: Warehouse,
    title: "انبارداری و بارگیری",
    desc: "دپو و بارگیری اصولی مرسولات پیش از اعزام، با کنترل کامل کیفیت بسته‌بندی.",
    grad: "from-[#0a1930] to-[#173257]",
    to: "/services/warehousing",
  },
  {
    icon: PackageSearch,
    title: "رهگیری آنلاین بار",
    desc: "پیگیری لحظه‌ای وضعیت بار از لحظه ثبت تا تحویل درِ مقصد.",
    grad: "from-[#1a3660] to-[#3a6ba3]",
    to: "/services/shipment-tracking",
  },
  {
    icon: ShieldCheck,
    title: "بیمه و تضمین سلامت بار",
    desc: "پوشش بیمه‌ای مرسولات و مسئولیت کامل در قبال سلامت کالای شما.",
    grad: "from-[#0d2038] to-[#20456f]",
    to: "/blog/why-cargo-insurance-matters",
  },
  {
    icon: HeadphonesIcon,
    title: "پشتیبانی اختصاصی",
    desc: "کارشناس هماهنگ‌کننده مخصوص هر شرکت، پاسخگو در تمام مراحل حمل.",
    grad: "from-[#122745] to-[#2a5182]",
  },
];

const HOW_STEPS = [
  { icon: ClipboardList, title: "ثبت درخواست شرکت", desc: "شرکت شما نیاز حمل بار به مقصد موردنظر را برای ما ثبت می‌کند." },
  { icon: Handshake, title: "هماهنگی با باربری", desc: "بارنو مناسب‌ترین باربری همکار را برای مسیر شما هماهنگ می‌کند." },
  { icon: Truck, title: "بارگیری و اعزام", desc: "بار با نظارت کامل بارگیری شده و به‌سمت مقصد اعزام می‌شود." },
  { icon: MapPinned, title: "رهگیری و تحویل", desc: "مسیر بار را آنلاین رهگیری کنید تا تحویل نهایی به مقصد." },
];

// مختصات (درصدی) هر گام روی مسیر SVG دسکتاپ — باید با انحنای path هماهنگ باشد
const ROADMAP_POS = [
  { left: "10%", top: "27.9%" },
  { left: "36.4%", top: "72.1%" },
  { left: "63.6%", top: "27.9%" },
  { left: "90%", top: "72.1%" },
];

const STATS = [
  { value: 12, suffix: "+", label: "سال سابقه فعالیت" },
  { value: 480, suffix: "+", label: "شرکت طرف قرارداد" },
  { value: 60, suffix: "+", label: "باربری همکار در سراسر کشور" },
  { value: 35000, suffix: "+", label: "محموله تحویل‌شده" },
];

// مزایای واقعی برگرفته از بروشور رسمی بارنو — فقط برای نسخه‌ی موبایل استفاده می‌شود
// (در دسکتاپ همان عکس بروشور در فریم شیشه‌ای نمایش داده می‌شود)
const SENDER_BENEFITS = [
  { icon: Map, t: "ارسال کالا به بیش از ۴۰۰ شهر ایران" },
  { icon: FileCheck2, t: "امکان اخذ رسید فیزیکی و الکترونیکی" },
  { icon: Store, t: "ارسال همه‌روزه به تمامی مناطق" },
  { icon: Warehouse, t: "تخلیه مرسولات ارسالی برای سراسر ایران در حداقل زمان" },
  { icon: Banknote, t: "تنوع شیوه‌های قیمت‌دهی (پرداخت در محل / پرداخت آنلاین) — قیمت برای سراسر ایران" },
  { icon: Ruler, t: "تنوع شیوه‌های ارسال کالا از تمامی ابعاد و وزن‌ها" },
  { icon: Gauge, t: "امکان ارسال کالاهای حجیم در تمامی ابعاد و وزن‌ها" },
];
const RECEIVER_BENEFITS = [
  { icon: Zap, t: "سرعت در تحویل" },
  { icon: MapPin, t: "پیگیری مرسولات با رسید به مقصد" },
  { icon: HeadphonesIcon, t: "پیگیری مشکلات ارسال توسط واحد CRM اختصاصی" },
  { icon: ShieldCheck, t: "ضمانت دریافت وجه، دقیقاً طبق توافق انجام‌شده با فرستنده" },
  { icon: MessageSquareText, t: "ارسال نسخه مرسوله پیامک به گیرندگان جهت اطلاع از وضعیت مرسوله" },
  { icon: UserCheck, t: "عدم نیاز به پیگیری مکرر برای دریافت کالا" },
  { icon: Users2, t: "تنوع شیوه تحویل (در انبار، در محل مشتری)" },
];

const TRUST_BRANDS = ["سرای ایرانی", "لایف", "صحت", "پاکشوما", "ایستکول", "RTC", "امرسان"];

const TESTIMONIALS = [
  { text: "همکاری با بارنو برای ما تجربه‌ای حرفه‌ای و رضایت‌بخش بود. خوش‌قولی و دقت در هماهنگی حمل بار واقعاً قابل تحسینه.", name: "علی کاظمی", role: "مدیر بازرگانی", city: "رشت" },
  { text: "از کیفیت هماهنگی و نحوه پاسخگویی کاملاً رضایت داریم. همه بارها طبق زمان‌بندی و بی‌نقص به مقصد رسید.", name: "سارا بیاتی", role: "مدیر انبار", city: "اصفهان" },
  { text: "تیم منظم و قابل اعتمادی هستند؛ همکاری با آن‌ها را به سایر شرکت‌ها هم پیشنهاد می‌کنیم.", name: "مریم حسین‌نژاد", role: "مدیرعامل", city: "تبریز" },
  { text: "همکاری باهاشون خیلی راحت و بی‌دردسر بود، همه‌چیز دقیق و طبق قول جلو رفت.", name: "مهرداد جعفری", role: "کارشناس لجستیک", city: "همدان" },
];

/* ---------------------------------- helpers ---------------------------------- */

function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("brn-visible");
          io.unobserve(el);
        }
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function Reveal({ as: Tag = "div", scale = false, className = "", delay = 0, children, ...rest }) {
  const ref = useReveal();
  return (
    <Tag
      ref={ref}
      className={`${scale ? "brn-reveal-scale" : "brn-reveal"} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* wraps a raw SVG element (e.g. <path>) and toggles brn-visible on scroll-in —
   used for the roadmap's "draw the route" animation, since a <path> can't be
   wrapped in a <div> without breaking the SVG. */
function RoadmapReveal({ children }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.unobserve(el);
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return cloneElement(children, {
    ref,
    className: `${children.props.className || ""} ${visible ? "brn-visible" : ""}`.trim(),
  });
}

function useCountUp(target, active) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf;
    const duration = 1600;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, target]);
  return val;
}

function StatItem({ value, suffix, label }) {
  const ref = useRef(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setActive(true), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const count = useCountUp(value, active);
  return (
    <div ref={ref} className="text-center px-3">
      <p className="brn-counter text-4xl sm:text-5xl font-black text-white">
        {count.toLocaleString("en-US")}
        <span className="text-[#b0d1eb]">{suffix}</span>
      </p>
      <p className="text-white/60 text-xs sm:text-sm mt-2 font-medium">{label}</p>
    </div>
  );
}

/* ==========================================================================
   Home
   ========================================================================== */
export default function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const panelHref = user ? "/dashboard" : "/login";

  const [heroTab, setHeroTab] = useState("lead");
  const [trackCode, setTrackCode] = useState("");
  const [leadForm, setLeadForm] = useState({ company: "", phone: "", origin: "", destination: "" });
  const [leadSent, setLeadSent] = useState(false);
  const [leadError, setLeadError] = useState("");
  const [leadSubmitting, setLeadSubmitting] = useState(false);

  // اگر از یک صفحه‌ی دیگر (مثلاً /services) روی یک لینک لنگر مثل «تماس با
  // ما» کلیک شود، SiteHeader ابتدا به "/#contact" هدایت می‌کند - این
  // useEffect بعد از لود صفحه‌ی اصلی، به همان قسمت اسکرول می‌کند.
  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.slice(1);
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(raf);
  }, [location.hash]);

  // برای لینک‌های «دسترسی سریع» در فوتر (همین صفحه) - هدر بالای صفحه حالا
  // منطق مشابه ولی کامل‌تر خودش را در SiteHeader.jsx دارد.
  function goSection(id) {
    if (id === "hero") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleTrackSubmit(e) {
    e.preventDefault();
    if (!trackCode.trim()) return;
    navigate(`/track?code=${encodeURIComponent(trackCode.trim())}`);
  }

  async function handleLeadSubmit(e) {
    e.preventDefault();
    if (!leadForm.company.trim() || !leadForm.phone.trim()) return;
    setLeadSubmitting(true);
    setLeadError("");
    try {
      await api.post("/leads", {
        companyName: leadForm.company,
        phone: leadForm.phone,
        origin: leadForm.origin,
        destination: leadForm.destination,
      });
      setLeadSent(true);
      setLeadForm({ company: "", phone: "", origin: "", destination: "" });
      setTimeout(() => setLeadSent(false), 5000);
    } catch {
      setLeadError("ثبت درخواست با خطا مواجه شد - لطفاً دوباره تلاش کنید یا با ما تماس بگیرید.");
    } finally {
      setLeadSubmitting(false);
    }
  }

  return (
    <div className="brn" dir="rtl">
      <SeoHead
        title="سامانه حمل‌ونقل و باربری شرکتی سراسر ایران"
        description="بارنو واسط مطمئن میان شرکت‌ها و باربری‌های معتبر سراسر کشور است - عقد قرارداد حمل‌ونقل، هماهنگی ناوگان، بیمه کامل مرسولات و رهگیری آنلاین بار به بیش از ۴۰۰ شهر ایران."
        path="/"
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          name: "بارنو",
          alternateName: "باربری بارنو",
          url: "https://www.barnoexpress.ir/",
          description: "بارنو واسط مطمئن میان شرکت‌ها و باربری‌های معتبر سراسر کشور برای حمل‌ونقل بار شرکتی، هماهنگی ناوگان و رهگیری آنلاین مرسولات است.",
          areaServed: "IR",
        }}
      />
      <SiteHeader />

      {/* ============================================================ Hero ============================================================ */}
      <section id="hero" className="brn-navy-bg relative overflow-hidden pt-28 sm:pt-32 pb-20">
        {/* ambient glows */}
        <div className="brn-blob pointer-events-none absolute -top-40 -right-40 h-[28rem] w-[28rem] rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <div className="brn-blob pointer-events-none absolute top-40 -left-32 h-80 w-80 rounded-full bg-[#d8b876]/10 blur-3xl" />

        {/* floating crates (decorative, hidden on very small screens) */}
        <PackageSearch size={30} className="hidden sm:block brn-float absolute top-32 left-[8%] text-[#b0d1eb]/25" />
        <Truck size={34} className="hidden sm:block brn-float-delay absolute bottom-24 left-[12%] text-white/10 -scale-x-100" />
        <ShieldCheck size={26} className="hidden sm:block brn-float-delay2 absolute top-24 right-[10%] text-[#d8b876]/30" />

        <div className="max-w-6xl mx-auto px-5 relative">
          <Reveal className="flex items-center justify-center">
            <span className="brn-ping relative inline-flex items-center gap-2 rounded-full border border-[#b0d1eb]/30 bg-white/5 px-4 py-1.5 text-xs font-bold text-[#b0d1eb]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#b0d1eb]" />
              برطرف کننده مشکلات شرکت‌ها در ارسال بار در سراسر ایران
            </span>
          </Reveal>

          <Reveal delay={100} as="h1" className="text-center text-4xl sm:text-6xl font-black text-white leading-[1.35] mt-7 max-w-4xl mx-auto">
            حمل بار شرکتی، <span className="brn-text-gradient">با سطحی از اعتماد و لوکس بودن</span>
          </Reveal>

          <Reveal delay={180} as="p" className="text-center text-white/60 mt-5 text-base sm:text-lg leading-8 max-w-2xl mx-auto">
            {BRAND_TAGLINE} با شرکت‌ها قرارداد می‌بندد و بار آن‌ها را از طریق شبکه‌ای منتخب از باربری‌های همکار،
            هماهنگ و امن به مقصدهای مختلف سراسر کشور می‌رساند.
          </Reveal>

          {/* animated route strip */}
          <Reveal delay={240} className="relative max-w-md mx-auto mt-9 flex items-center gap-3 text-[11px] font-bold text-white/50">
            <span className="flex items-center gap-1.5 shrink-0"><span className="h-2 w-2 rounded-full bg-[#b0d1eb]" /> شرکت شما</span>
            <span className="flex-1 brn-road">
              {/* کامیون دقیقاً بین «شرکت شما» و «مقصد» می‌رود، چند لحظه می‌ایستد و برمی‌گردد */}
              <span className="brn-truck-track" aria-hidden="true">
                <Truck size={16} className="brn-truck text-[#b0d1eb]" />
              </span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">مقصد <span className="h-2 w-2 rounded-full bg-[#d8b876]" /></span>
          </Reveal>

          {/* hero form card */}
          <Reveal delay={300} scale className="max-w-xl mx-auto mt-10">
            <div className="rounded-[1.75rem] bg-white shadow-[0_20px_60px_rgba(0,0,0,0.35)] p-2.5">
              <div className="flex gap-1 p-1">
                <button
                  onClick={() => setHeroTab("track")}
                  className={`brn-tab flex-1 py-2.5 rounded-xl text-sm font-extrabold transition-colors ${
                    heroTab === "track" ? "brn-tab-active text-[#0a1930]" : "text-[#0a1930]/40"
                  }`}
                >
                  رهگیری مرسوله
                </button>
                <button
                  onClick={() => setHeroTab("lead")}
                  className={`brn-tab flex-1 py-2.5 rounded-xl text-sm font-extrabold transition-colors ${
                    heroTab === "lead" ? "brn-tab-active text-[#0a1930]" : "text-[#0a1930]/40"
                  }`}
                >
                  ثبت درخواست همکاری
                </button>
              </div>

              {heroTab === "track" ? (
                <form onSubmit={handleTrackSubmit} className="flex items-center gap-2 px-2 pb-2 pt-3">
                  <Search size={18} className="text-[#0a1930]/40 shrink-0 mr-1" />
                  <input
                    className="flex-1 bg-transparent outline-none text-sm tracking-wider placeholder:font-sans placeholder:tracking-normal text-[#0a1930]"
                    placeholder="کد رهگیری مرسوله خود را وارد کنید..."
                    value={trackCode}
                    onChange={(e) => setTrackCode(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-[#0a1930] text-white text-sm font-bold px-5 py-2.5 hover:bg-[#132844] transition"
                  >
                    رهگیری
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLeadSubmit} className="px-2 pb-2 pt-3">
                  {leadSent ? (
                    <div className="flex items-center gap-2.5 text-[#0a1930] font-bold text-sm py-4 justify-center">
                      <CheckCircle2 size={20} className="text-emerald-600" />
                      درخواست شما ثبت شد؛ همکاران ما به‌زودی تماس می‌گیرند.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          required
                          className="rounded-xl bg-[#f5faff] border border-[#0a1930]/10 px-3.5 py-2.5 text-sm text-[#0a1930] placeholder:text-[#0a1930]/40 outline-none focus:border-[#0a1930]/30"
                          placeholder="نام شرکت"
                          value={leadForm.company}
                          onChange={(e) => setLeadForm((f) => ({ ...f, company: e.target.value }))}
                        />
                        <input
                          required
                          dir="ltr"
                          className="rounded-xl bg-[#f5faff] border border-[#0a1930]/10 px-3.5 py-2.5 text-sm text-[#0a1930] placeholder:text-[#0a1930]/40 outline-none focus:border-[#0a1930]/30 text-right"
                          placeholder="شماره تماس"
                          value={leadForm.phone}
                          onChange={(e) => setLeadForm((f) => ({ ...f, phone: e.target.value }))}
                        />
                        <input
                          className="rounded-xl bg-[#f5faff] border border-[#0a1930]/10 px-3.5 py-2.5 text-sm text-[#0a1930] placeholder:text-[#0a1930]/40 outline-none focus:border-[#0a1930]/30"
                          placeholder="مشکل شما"
                          value={leadForm.origin}
                          onChange={(e) => setLeadForm((f) => ({ ...f, origin: e.target.value }))}
                        />
                        <input
                          className="rounded-xl bg-[#f5faff] border border-[#0a1930]/10 px-3.5 py-2.5 text-sm text-[#0a1930] placeholder:text-[#0a1930]/40 outline-none focus:border-[#0a1930]/30"
                          placeholder="محموله شما"
                          value={leadForm.destination}
                          onChange={(e) => setLeadForm((f) => ({ ...f, destination: e.target.value }))}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={leadSubmitting}
                        className="brn-shimmer w-full mt-2.5 flex items-center justify-center gap-2 rounded-xl bg-[#0a1930] text-white text-sm font-bold px-5 py-3 hover:bg-[#132844] transition disabled:opacity-60"
                      >
                        <Send size={16} /> {leadSubmitting ? "در حال ارسال..." : "ارسال درخواست"}
                      </button>
                      {leadError && <p className="text-danger text-xs font-semibold mt-2 text-center">{leadError}</p>}
                    </>
                  )}
                </form>
              )}
            </div>
          </Reveal>

          {/* quick stat chips */}
          <Reveal delay={360} className="flex flex-wrap justify-center gap-2.5 mt-8">
            {[
              { icon: Building2, t: "480+ شرکت طرف قرارداد" },
              { icon: RouteIcon, t: "60+ باربری همکار" },
              { icon: BadgeCheck, t: "بیمه کامل مرسولات" },
            ].map((c) => (
              <span key={c.t} className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-white/75">
                <c.icon size={13} className="text-[#b0d1eb]" /> {c.t}
              </span>
            ))}
          </Reveal>
        </div>
      </section>

      {/* ============================================================ Marquee ============================================================ */}
      <section className="brn-marquee-wrap bg-[#b0d1eb] py-4 overflow-hidden">
        <div className="brn-marquee-track">
          {[...Array(2)].map((_, dup) => (
            <div key={dup} className="flex items-center shrink-0">
              {["شبکه باربری سراسری", "حمل بار شرکتی", "هماهنگی ناوگان", "رهگیری آنلاین", "بیمه کامل مرسولات", "پشتیبانی ۲۴ ساعته"].map((t) => (
                <span key={t} className="flex items-center gap-2 px-6 text-sm sm:text-base font-extrabold text-[#0a1930] whitespace-nowrap">
                  <Truck size={16} /> {t}
                  <span className="mx-4 h-1.5 w-1.5 rounded-full bg-[#0a1930]/30" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* ============================================================ About ============================================================ */}
      <section id="about" className="relative overflow-hidden">
        <div className="max-w-6xl mx-auto px-5 py-20 grid lg:grid-cols-2 gap-12 items-center">
          <Reveal>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold">
              <Handshake size={13} /> درباره بارنو
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-[#0a1930] mt-5 leading-[1.5]">
              ما واسطه‌ی <span className="text-[#2c5490]">مطمئن</span> میان شرکت‌ها
              <br className="hidden sm:block" /> و باربری‌های سراسر کشور هستیم
            </h2>
            <p className="text-[#55677e] mt-5 leading-8 text-[15px]">
              کار اصلی {BRAND_NAME} این است: با شرکت‌ها قرارداد حمل‌ونقل می‌بندیم و در آن‌سو با باربری‌های
              معتبر و باتجربه هماهنگ می‌شویم تا بار آن شرکت‌ها را با بالاترین استاندارد ایمنی به شهرهای
              مختلف برسانیم. نتیجه؟ یک زنجیره‌ی حمل بی‌دردسر، شفاف و قابل رهگیری — از مبدأ تا مقصد.
            </p>

            <div className="grid sm:grid-cols-2 gap-3.5 mt-8">
              {[
                { icon: Handshake, t: "قرارداد مستقیم با شرکت‌ها" },
                { icon: RouteIcon, t: "هماهنگی با ده‌ها باربری معتبر" },
                { icon: ShieldCheck, t: "مسئولیت کامل در قبال سلامت بار" },
                { icon: MapPinned, t: "رهگیری شفاف تا لحظه‌ی تحویل" },
              ].map((f) => (
                <div key={f.t} className="flex items-center gap-3 rounded-2xl bg-[#f5faff] border border-[#0a1930]/5 px-4 py-3.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0a1930] text-[#b0d1eb]">
                    <f.icon size={17} />
                  </span>
                  <span className="text-sm font-bold text-[#0a1930]">{f.t}</span>
                </div>
              ))}
            </div>
          </Reveal>

          {/* visual: layered luxury card stack, distinct + eye-catching on mobile */}
          <Reveal delay={150} scale className="relative">
            <div className="relative rounded-[2rem] brn-navy-bg p-8 sm:p-10 overflow-hidden shadow-[0_25px_60px_rgba(10,25,48,0.25)]">
              <div className="brn-blob pointer-events-none absolute -bottom-16 -right-16 h-56 w-56 rounded-full bg-[#b0d1eb]/15 blur-3xl" />
              <PackageSearch size={26} className="hidden sm:block brn-float absolute top-8 left-8 text-[#d8b876]/40" />

              <p className="text-white/50 text-xs font-bold">وضعیت شبکه بارنو</p>
              <p className="text-white text-2xl font-black mt-2 leading-relaxed">
                هماهنگ‌کننده‌ی حمل بار میان <span className="text-[#b0d1eb]">شرکت‌ها</span> و
                <span className="text-[#d8b876]"> باربری‌ها</span>
              </p>

              <div className="mt-8 space-y-3">
                {[
                  { icon: Building2, t: "شرکت متقاضی حمل", sub: "ثبت قرارداد و مسیر" },
                  { icon: Handshake, t: "بارنو", sub: "هماهنگی و نظارت کامل" },
                  { icon: Truck, t: "باربری همکار", sub: "اجرای حمل تا مقصد" },
                ].map((row, i) => (
                  <div key={row.t} className="flex items-center gap-3.5 rounded-2xl bg-white/5 border border-white/10 px-4 py-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#b0d1eb]/15 text-[#b0d1eb]">
                      <row.icon size={18} />
                    </span>
                    <div className="flex-1">
                      <p className="text-white text-sm font-bold">{row.t}</p>
                      <p className="text-white/45 text-xs mt-0.5">{row.sub}</p>
                    </div>
                    {i < 2 && <ArrowUpLeft size={16} className="text-white/25 rotate-180" />}
                  </div>
                ))}
              </div>
            </div>

            {/* mobile-tailored badge floating on the card */}
            <div className="sm:hidden brn-float-delay absolute -top-4 -left-3 rounded-2xl bg-[#d8b876] text-[#0a1930] px-4 py-2.5 shadow-lg font-black text-xs flex items-center gap-1.5">
              <Star size={13} fill="currentColor" /> رضایت ۹۸٪ مشتریان
            </div>
          </Reveal>
        </div>
      </section>

      {/* ============================================================ Why Barno — real brochure infographic, framed like a floating glass device ============================================================ */}
      <section id="why" className="relative overflow-hidden py-20">
        <div className="brn-blob pointer-events-none absolute top-10 left-10 h-72 w-72 rounded-full bg-[#b0d1eb]/15 blur-3xl" />
        <div className="brn-blob pointer-events-none absolute bottom-10 right-10 h-64 w-64 rounded-full bg-[#d8b876]/10 blur-3xl" />

        <div className="max-w-6xl mx-auto px-5 relative">
          <Reveal className="text-center max-w-xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold">
              چرا بارنو؟
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-[#0a1930] mt-4">برخی از مزایای خدمات بارنو</h2>
            <p className="text-[#55677e] mt-3 text-sm sm:text-base">هم برای فرستنده‌های کالا، هم برای گیرنده‌ها</p>
          </Reveal>

          {/* ---------- desktop / laptop: static glass-framed image (no motion) ---------- */}
          <Reveal scale className="hidden sm:block max-w-4xl mx-auto">
            <div className="brn-glass-frame">
              <div className="brn-glass-frame-inner brn-glass-sheen relative aspect-[1491/1055]">
                <img
                  src={whyBarnoDesktop}
                  alt="مزایای خدمات بارنو برای فرستندگان و دریافت‌کنندگان کالا"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </div>
            </div>
          </Reveal>

          {/* ---------- mobile: real content (no image) — same info, built natively ---------- */}
          <div className="sm:hidden space-y-4">
            {/* دریافت‌کنندگان کالا */}
            <div className="brn-glass-card brn-glass-sheen p-5">
              <div className="flex items-center gap-2.5 mb-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2c5490] text-white">
                  <PackageCheck size={18} />
                </span>
                <h3 className="font-extrabold text-[#0a1930] text-[15px] leading-5">
                  برخی از خدمات بارنو برای<br />دریافت‌کنندگان کالا
                </h3>
              </div>
              <div className="space-y-2">
                {RECEIVER_BENEFITS.map((b, i) => (
                  <Reveal key={b.t} delay={i * 60} className="flex items-center gap-3 rounded-full bg-white/70 border border-white/60 pl-3.5 pr-2 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2c5490] text-white">
                      <b.icon size={14} />
                    </span>
                    <span className="text-[12.5px] font-bold text-[#0a1930] leading-5">{b.t}</span>
                  </Reveal>
                ))}
              </div>
            </div>

            {/* فرستندگان کالا */}
            <div className="brn-glass-card brn-glass-sheen p-5">
              <div className="flex items-center gap-2.5 mb-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a1930] text-[#b0d1eb]">
                  <Truck size={18} />
                </span>
                <h3 className="font-extrabold text-[#0a1930] text-[15px] leading-5">
                  برخی از خدمات بارنو برای<br />فرستندگان کالا
                </h3>
              </div>
              <div className="space-y-2">
                {SENDER_BENEFITS.map((b, i) => (
                  <Reveal key={b.t} delay={i * 60} className="flex items-center gap-3 rounded-full bg-white/70 border border-white/60 pl-3.5 pr-2 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0a1930] text-[#b0d1eb]">
                      <b.icon size={14} />
                    </span>
                    <span className="text-[12.5px] font-bold text-[#0a1930] leading-5">{b.t}</span>
                  </Reveal>
                ))}
              </div>
            </div>

            {/* ضامن سلامت کالا */}
            <Reveal className="brn-glass-card brn-glass-sheen p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-soft text-gold-dark mb-3">
                <ShieldCheck size={18} />
              </span>
              <h3 className="font-extrabold text-[#0a1930] text-[15px] mb-2">ضامن سلامت کالا</h3>
              <p className="text-[#3a4a5e] text-[12.5px] leading-6">
                کلیه‌ی مرسولات ارسال‌شده توسط این شرکت رسماً تحت پوشش بیمه هستند؛ این پوشش شامل آتش‌سوزی، سرقت،
                واژگونی، آسیب‌دیدگی و موارد مشابه می‌شود.
              </p>
              <div className="mt-4 pt-3.5 border-t border-white/60 flex items-start gap-2 text-[12px] text-[#3a4a5e]">
                <CalendarClock size={14} className="text-gold-dark shrink-0 mt-0.5" />
                <p>
                  <span className="font-extrabold text-[#0a1930]">بیمه طلایی بارنو:</span> در صورت بروز خسارت، مبلغ
                  خسارت حداکثر تا ۵ روز کاری به شما پرداخت می‌شود.
                </p>
              </div>
            </Reveal>

            {/* برندهای همکار — مارکی */}
            <Reveal delay={80} className="brn-glass-card overflow-hidden">
              <div className="p-5 pb-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf3fb] text-[#2c5490] mb-3">
                  <BadgeCheck size={18} />
                </span>
                <h3 className="font-extrabold text-[#0a1930] text-[15px]">برندهایی که با آن‌ها کار می‌کنیم</h3>
              </div>
              <div className="brn-marquee-wrap mt-4 overflow-hidden py-3 border-t border-white/60">
                <div className="brn-marquee-track">
                  {[...Array(2)].map((_, dup) => (
                    <div key={dup} className="flex items-center shrink-0">
                      {TRUST_BRANDS.map((b) => (
                        <span key={b} className="px-4 text-[15px] font-black text-[#0a1930]/70 whitespace-nowrap tracking-tight">
                          {b}
                          <span className="mx-4 inline-block h-1.5 w-1.5 rounded-full bg-[#d8b876] align-middle" />
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* مدرن، اما اصیل و با تجربه */}
            <Reveal delay={140} className="brn-glass-card brn-glass-sheen p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf3fb] text-[#2c5490] mb-3">
                <Award size={18} />
              </span>
              <h3 className="font-extrabold text-[#0a1930] text-[15px] mb-2">مدرن، اما اصیل و با تجربه</h3>
              <p className="text-[#3a4a5e] text-[12.5px] leading-6">
                بارنو، با بیش از هفت سال سابقه‌ی درخشان در حوزه‌ی حمل‌ونقل، امروز با نام تجاری «بارنو» این راه چندساله
                را با خدماتی نوین ادامه می‌دهد.
              </p>
              <div className="mt-4 pt-3.5 border-t border-white/60 space-y-1.5 text-[12px] text-[#3a4a5e]">
                <p className="flex items-center gap-1.5"><Landmark size={13} className="text-[#2c5490] shrink-0" /> شماره مجوز وزارت راه و شهرسازی: <span dir="ltr" className="font-mono font-bold text-[#0a1930]">11/1677</span></p>
                <p className="flex items-center gap-1.5"><FileCheck2 size={13} className="text-[#2c5490] shrink-0" /> شماره پروانه اتاق اصناف: <span dir="ltr" className="font-mono font-bold text-[#0a1930]">88.6</span></p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>


      {/* ============================================================ How it works — Roadmap ============================================================ */}
      <section id="how" className="brn-tint-bg relative overflow-hidden py-20">
        <div className="brn-blob pointer-events-none absolute top-0 left-1/4 h-80 w-80 rounded-full bg-[#b0d1eb]/15 blur-3xl" />
        <div className="brn-blob pointer-events-none absolute bottom-0 right-1/5 h-64 w-64 rounded-full bg-[#d8b876]/10 blur-3xl" />

        <div className="max-w-6xl mx-auto px-5 relative">
          <Reveal className="text-center max-w-xl mx-auto mb-16 sm:mb-24">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold shadow-sm">
              <MapPinned size={13} /> نقشه‌ی راه همکاری
            </span>
            <h2 className="text-3xl sm:text-5xl font-black text-[#0a1930] mt-4">از قرارداد تا تحویل، در ۴ گام</h2>
            <p className="text-[#55677e] mt-3 text-sm sm:text-base">مسیر بار شما را دنبال کنید — دقیقاً مثل یک رهگیری زنده</p>
          </Reveal>

          {/* ---------- desktop: winding animated roadmap ---------- */}
          <div className="hidden lg:block relative aspect-[1100/430] max-w-5xl mx-auto">
            <svg viewBox="0 0 1100 430" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
              <defs>
                <filter id="brnTruckGlow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="3.2" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {/* soft glow underlay */}
              <path
                d="M110,120 C260,120 260,310 400,310 C540,310 560,120 700,120 C840,120 860,310 990,310"
                stroke="#b0d1eb" strokeWidth="10" strokeLinecap="round" opacity="0.18"
              />
              {/* draw-in path */}
              <RoadmapReveal>
                <path
                  d="M110,120 C260,120 260,310 400,310 C540,310 560,120 700,120 C840,120 860,310 990,310"
                  stroke="#5c86ac" strokeWidth="3" strokeLinecap="round" className="brn-path-draw"
                />
              </RoadmapReveal>
              {/* flowing dashes */}
              <path
                d="M110,120 C260,120 260,310 400,310 C540,310 560,120 700,120 C840,120 860,310 990,310"
                stroke="#b0d1eb" strokeWidth="3" strokeLinecap="round" className="brn-path-flow brn-path-glow"
              />
              {/* animated truck driving the whole route, forever */}
              <g filter="url(#brnTruckGlow)">
                <g>
                  <rect x="-15" y="-9" width="30" height="16" rx="3.5" fill="#0a1930" />
                  <rect x="-15" y="-9" width="30" height="16" rx="3.5" fill="#b0d1eb" fillOpacity="0.92" />
                  <rect x="7" y="-9" width="9" height="9" rx="2" fill="#0a1930" />
                  <circle cx="-8" cy="8" r="3.4" fill="#0a1930" />
                  <circle cx="8" cy="8" r="3.4" fill="#0a1930" />
                  <animateMotion
                    dur="7s"
                    repeatCount="indefinite"
                    rotate="auto"
                    path="M110,120 C260,120 260,310 400,310 C540,310 560,120 700,120 C840,120 860,310 990,310"
                  />
                </g>
              </g>
            </svg>

            {HOW_STEPS.map((s, i) => {
              const pos = ROADMAP_POS[i];
              const high = i % 2 === 0;
              return (
                <div key={s.title} className="absolute" style={{ left: pos.left, top: pos.top }}>
                  <div className="relative -translate-x-1/2 -translate-y-1/2">
                    <Reveal scale delay={i * 160} className="brn-radar relative z-10">
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0a1930] text-[#b0d1eb] shadow-[0_16px_36px_rgba(10,25,48,0.4)] ring-[6px] ring-[#f5faff]">
                        <s.icon size={26} />
                      </div>
                      <span className="absolute -top-2.5 -left-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#d8b876] text-[#0a1930] text-xs font-black ring-4 ring-[#f5faff]">
                        {i + 1}
                      </span>
                    </Reveal>
                    <Reveal
                      delay={i * 160 + 140}
                      className={`absolute ${high ? "top-full mt-5" : "bottom-full mb-5"} left-1/2 -translate-x-1/2 w-[230px] text-center z-20`}
                    >
                      <div className="rounded-2xl bg-white shadow-[0_14px_34px_rgba(10,25,48,0.12)] border border-[#0a1930]/6 px-4 py-3.5">
                        <p className="font-extrabold text-[#0a1930] text-sm">{s.title}</p>
                        <p className="text-[#55677e] text-xs mt-1.5 leading-5">{s.desc}</p>
                      </div>
                    </Reveal>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ---------- mobile / tablet: vertical animated roadmap ---------- */}
          <div className="lg:hidden relative max-w-md mx-auto">
            <div className="absolute top-3 bottom-3 right-7 w-[3px]">
              <div className="brn-road-v h-full" />
              <div className="brn-runner-v text-[#b0d1eb]">
                <Truck size={16} />
              </div>
            </div>

            <div className="space-y-9">
              {HOW_STEPS.map((s, i) => (
                <Reveal key={s.title} delay={i * 140} className="relative flex items-start gap-4">
                  <span className="brn-radar relative z-10 shrink-0 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0a1930] text-[#b0d1eb] shadow-[0_12px_28px_rgba(10,25,48,0.35)] ring-4 ring-[#eef5fb]">
                    <s.icon size={22} />
                    <span className="absolute -top-2 -left-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#d8b876] text-[#0a1930] text-[11px] font-black ring-4 ring-[#eef5fb]">
                      {i + 1}
                    </span>
                  </span>
                  <div className="rounded-2xl bg-white shadow-[0_10px_26px_rgba(10,25,48,0.08)] border border-[#0a1930]/6 px-4 py-3.5 flex-1">
                    <p className="font-extrabold text-[#0a1930] text-sm">{s.title}</p>
                    <p className="text-[#55677e] text-xs mt-1.5 leading-6">{s.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ Services (multi-color cards) ============================================================ */}
      <section id="services" className="max-w-6xl mx-auto px-5 py-20">
        <Reveal className="text-center max-w-xl mx-auto mb-14">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold">
            خدمات بارنو
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-[#0a1930] mt-4">همه‌چیز برای حمل امن بار شرکتی</h2>
          <Link to="/services" className="inline-flex items-center gap-1.5 text-[#2c5490] text-sm font-bold mt-3 hover:gap-2 transition-all">
            مشاهده‌ی توضیح کامل هر خدمت <ArrowLeft size={15} />
          </Link>
        </Reveal>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {SERVICES.map((s, i) => {
            const CardInner = (
              <div className={`brn-card h-full bg-gradient-to-br ${s.grad} p-6 sm:p-7 shadow-[0_16px_36px_rgba(10,25,48,0.18)]`}>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-[#b0d1eb]">
                  <s.icon size={22} />
                </span>
                <p className="text-white font-extrabold text-lg mt-5">{s.title}</p>
                <p className="text-white/60 text-sm mt-2.5 leading-7">{s.desc}</p>
              </div>
            );
            return (
              <Reveal key={s.title} delay={(i % 3) * 90} scale>
                {s.to ? <Link to={s.to} className="block h-full">{CardInner}</Link> : CardInner}
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ============================================================ Stats ============================================================ */}
      <section className="brn-navy-bg relative overflow-hidden py-16">
        <div className="brn-blob pointer-events-none absolute -top-24 left-1/3 h-72 w-72 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <div className="max-w-6xl mx-auto px-5 relative grid grid-cols-2 lg:grid-cols-4 gap-8">
          {STATS.map((s) => (
            <StatItem key={s.label} {...s} />
          ))}
        </div>
      </section>

      {/* ============================================================ Testimonials ============================================================ */}
      <section id="testimonials" className="relative overflow-hidden max-w-6xl mx-auto px-5 py-20">
        <div className="brn-blob pointer-events-none absolute top-10 right-1/4 h-64 w-64 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <Reveal className="text-center max-w-lg mx-auto mb-12">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold">
            <Star size={12} fill="currentColor" /> نظرات مشتریان
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-[#0a1930] mt-4">آنچه شرکت‌های همکار می‌گویند</h2>
        </Reveal>

        <div className="relative grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {TESTIMONIALS.map((t, i) => {
            const palettes = [
              "bg-[#0a1930] text-white",
              "bg-white text-[#0a1930] border border-[#0a1930]/8",
              "bg-gradient-to-br from-[#153054] to-[#2c5490] text-white",
              "bg-[#eaf3fb] text-[#0a1930]",
            ];
            const pal = palettes[i % palettes.length];
            const isDark = pal.includes("text-white");
            return (
              <Reveal key={t.name} delay={i * 110} scale>
                <figure
                  className={`brn-card brn-card-tilt ${i % 2 === 0 ? "brn-auto-a" : "brn-auto-b"} h-full p-6 flex flex-col shadow-[0_14px_34px_rgba(10,25,48,0.12)] relative overflow-hidden ${pal}`}
                  style={{ "--brn-auto-delay": `${i * 3}s` }}
                >                  <Quote size={64} className={`absolute -bottom-3 -left-3 opacity-[0.07] ${isDark ? "text-white" : "text-[#0a1930]"}`} />
                  <div className="relative flex items-center justify-between">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-full ${isDark ? "bg-white/10 text-[#b0d1eb]" : "bg-[#eaf3fb] text-[#2c5490]"}`}>
                      <Quote size={16} />
                    </span>
                    <div className="flex gap-0.5">
                      {[...Array(5)].map((_, s) => (
                        <Star key={s} size={12} fill="#d8b876" className="text-[#d8b876]" />
                      ))}
                    </div>
                  </div>
                  <blockquote className="relative text-sm leading-7 flex-1 mt-4 opacity-90">{t.text}</blockquote>
                  <figcaption className={`relative flex items-center gap-2.5 mt-5 pt-4 border-t ${isDark ? "border-white/10" : "border-[#0a1930]/10"}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${isDark ? "bg-[#b0d1eb] text-[#0a1930]" : "bg-[#0a1930] text-[#b0d1eb]"}`}>
                      {t.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                    </span>
                    <span className="text-xs">
                      <p className="font-extrabold">{t.name}</p>
                      <p className="opacity-55 font-medium mt-0.5">{t.role}، {t.city}</p>
                    </span>
                  </figcaption>
                </figure>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ============================================================ CTA / partnership ============================================================ */}
      <section id="contact" className="max-w-6xl mx-auto px-5">
        <Reveal scale>
          <div className="rounded-[2rem] brn-navy-bg px-6 sm:px-14 py-14 text-center relative overflow-hidden">
            <div className="brn-blob pointer-events-none absolute -bottom-20 -left-16 h-64 w-64 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
            <div className="brn-blob pointer-events-none absolute -top-16 -right-10 h-52 w-52 rounded-full bg-[#d8b876]/10 blur-3xl" />
            <Handshake size={30} className="text-[#b0d1eb] mx-auto mb-4 relative" />
            <h2 className="text-2xl sm:text-4xl font-black text-white relative">شرکت شما به دنبال یک همکار مطمئن است؟</h2>
            <p className="text-white/60 mt-4 max-w-xl mx-auto relative leading-8">
              برای عقد قرارداد حمل‌ونقل و بهره‌مندی از شبکه‌ی باربری‌های همکار بارنو، همین حالا با ما تماس بگیرید.
            </p>
            <div className="flex flex-wrap justify-center gap-3 mt-8 relative">
              <a href={`tel:${PHONE_TEL}`} className="brn-shimmer flex items-center gap-2 rounded-2xl bg-[#b0d1eb] text-[#0a1930] font-extrabold px-7 py-3.5 text-base hover:brightness-105 transition">
                <PhoneCall size={17} /> تماس با کارشناسان بارنو
              </a>
              <Link to="/track" className="flex items-center gap-2 rounded-2xl border-2 border-white/20 text-white font-bold px-7 py-3.5 text-base hover:bg-white/5 transition">
                رهگیری مرسوله <ArrowLeft size={16} />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ============================================================ Footer ============================================================ */}
      <footer className="brn-navy-bg text-white/70 mt-20">
        <div className="max-w-6xl mx-auto px-5 py-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#b0d1eb] text-[#0a1930]">
                <Truck size={18} />
              </span>
              <span className="font-extrabold text-white">{BRAND_NAME}</span>
            </div>
            <p className="text-sm leading-7 text-white/50">
              هماهنگ‌کننده‌ی حمل بار شرکتی میان کارفرمایان و باربری‌های معتبر سراسر کشور.
            </p>
            <div className="flex items-center gap-2 mt-5">
              <a href="#" aria-label="اینستاگرام" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 transition">
                <Instagram size={15} />
              </a>
              <a href="#" aria-label="واتساپ" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 transition">
                <MessageCircle size={15} />
              </a>
            </div>
          </div>

          <div>
            <h3 className="text-white font-bold mb-4">دسترسی سریع</h3>
            <ul className="space-y-2.5 text-sm">
              {NAV_LINKS.slice(1).map((l) => (
                <li key={l.label}>
                  {l.type === "page" ? (
                    <Link to={l.href} className="hover:text-white transition-colors">{l.label}</Link>
                  ) : (
                    <button onClick={() => goSection(l.id)} className="hover:text-white transition-colors">{l.label}</button>
                  )}
                </li>
              ))}
              <li><Link to="/track" className="hover:text-white transition-colors">رهگیری مرسوله</Link></li>
              <li><Link to={panelHref} className="hover:text-white transition-colors">ورود به پنل</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-bold mb-4">مجوزها</h3>
            <p className="text-sm leading-6 text-white/50">
              مجوزهای رسمی فعالیت این مجموعه به‌زودی در همین بخش قرار می‌گیرد.
            </p>
          </div>

          <div>
            <h3 className="text-white font-bold mb-4">اطلاعات تماس</h3>
            <p className="flex items-start gap-2 text-sm leading-6 mb-3">
              <MapPin size={15} className="text-[#b0d1eb] mt-0.5 shrink-0" /> {ADDRESS}
            </p>
            <a href={`tel:${PHONE_TEL}`} className="flex items-center gap-2 text-sm hover:text-white transition-colors" dir="ltr">
              <Phone size={15} className="text-[#b0d1eb]" /> {PHONE_DISPLAY}
            </a>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-6xl mx-auto px-5 py-5 text-center text-xs text-white/40">
            <p>{new Date().getFullYear()} © {BRAND_NAME} — کلیه حقوق محفوظ است.</p>
            <p className="mt-2 text-white/75">
              طراحی و توسعه توسط{" "}
              <a href="https://webpikaso.ir" className="font-semibold underline underline-offset-4 hover:text-white">
                تیم وب پیکاسو
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
