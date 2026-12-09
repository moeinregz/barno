import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Truck, Phone, LogIn, Menu, X, PhoneCall, MapPin, ArrowUpLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { BRAND_NAME, PHONE_DISPLAY, PHONE_TEL, ADDRESS, NAV_LINKS } from "../data/siteInfo";

// هدر مشترک تمام صفحات عمومی سایت (خانه، خدمات، مقالات، ۴۰۴) - قبلاً این
// هدر فقط داخل Home.jsx تعریف شده بود و صفحات جدید یک هدر ساده‌تر و
// ناهماهنگ داشتند؛ حالا همه از همین یک کامپوننت استفاده می‌کنند.
//
// forceSolid: در صفحه‌ی اصلی، هدر تا قبل از اسکرول شفاف است (روی هیرو باز
// می‌شود)، ولی در صفحات دیگر (که زیر هدر بلافاصله محتوای روشن دارند، نه
// هیروی تیره) باید همیشه پس‌زمینه‌ی تیره‌ی خودش را داشته باشد - وگرنه متن
// سفید هدر روی پس‌زمینه‌ی سفید صفحه ناخوانا می‌شود.
export default function SiteHeader({ forceSolid = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const panelHref = user ? "/dashboard" : "/login";

  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isSolid = forceSolid || scrolled;

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menuOpen]);

  useEffect(() => {
    if (forceSolid) return;
    function onScroll() { setScrolled(window.scrollY > 24); }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [forceSolid]);

  // لینک‌های نوع section فقط داخل صفحه‌ی اصلی معنا دارند (اسکرول به یک id).
  // اگر روی صفحه‌ی دیگری هستیم، اول به "/" همراه با همان لنگر (#id) هدایت
  // می‌کنیم - خود Home.jsx با یک useEffect روی location.hash، بعد از لود
  // به همان قسمت اسکرول می‌کند.
  function goSection(id) {
    setMenuOpen(false);
    if (location.pathname !== "/") {
      navigate(`/#${id}`);
      return;
    }
    if (id === "hero") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      {/* ============================================================ Navbar ============================================================ */}
      <div
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          isSolid ? "brn-glass shadow-[0_8px_30px_rgba(0,0,0,0.25)]" : "bg-transparent"
        }`}
      >
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#b0d1eb] text-[#0a1930] shadow-[0_4px_16px_rgba(176,209,235,0.35)]">
              <Truck size={20} strokeWidth={2.4} />
            </span>
            <span className="font-extrabold text-white text-lg tracking-tight">{BRAND_NAME}</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((l) =>
              l.type === "page" ? (
                <Link
                  key={l.label}
                  to={l.href}
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold text-white/75 hover:text-white hover:bg-white/5 transition-colors"
                >
                  {l.label}
                </Link>
              ) : (
                <button
                  key={l.label}
                  onClick={() => goSection(l.id)}
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold text-white/75 hover:text-white hover:bg-white/5 transition-colors"
                >
                  {l.label}
                </button>
              )
            )}
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            <a href={`tel:${PHONE_TEL}`} dir="ltr" className="flex items-center gap-1.5 text-white/80 text-sm hover:text-white">
              <Phone size={14} /> {PHONE_DISPLAY}
            </a>
            <Link
              to={panelHref}
              className="flex items-center gap-1.5 rounded-full bg-[#b0d1eb] text-[#0a1930] font-bold px-4 py-2 text-sm hover:brightness-110 transition"
            >
              <LogIn size={15} /> ورود به پنل
            </Link>
          </div>

          <button
            aria-label="منو"
            onClick={() => setMenuOpen(true)}
            className="lg:hidden flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 text-white bg-white/5"
          >
            <Menu size={20} />
          </button>
        </div>
      </div>

      {/* ============================================================ Mobile full-screen menu ============================================================ */}
      <div className={`brn-menu-overlay lg:hidden ${menuOpen ? "brn-menu-open" : ""}`}>
        <div className="brn-blob pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-[#b0d1eb]/10 blur-3xl" />
        <div className="brn-blob pointer-events-none absolute bottom-0 -left-20 h-64 w-64 rounded-full bg-[#d8b876]/10 blur-3xl" />

        <div className="relative flex items-center justify-between px-5 h-16">
          <span className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#b0d1eb] text-[#0a1930]">
              <Truck size={20} strokeWidth={2.4} />
            </span>
            <span className="font-extrabold text-white text-lg">{BRAND_NAME}</span>
          </span>
          <button
            aria-label="بستن منو"
            onClick={() => setMenuOpen(false)}
            className="brn-burger brn-burger-open flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 text-white bg-white/5"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="relative px-6 mt-6 flex flex-col">
          {NAV_LINKS.map((l, i) =>
            l.type === "page" ? (
              <Link
                key={l.label}
                to={l.href}
                onClick={() => setMenuOpen(false)}
                className="brn-menu-item flex items-center justify-between py-4 border-b border-white/10 text-white text-2xl font-extrabold text-right"
                style={{ transitionDelay: `${0.08 + i * 0.06}s` }}
              >
                {l.label}
                <ArrowUpLeft size={20} className="text-[#b0d1eb] rotate-180" />
              </Link>
            ) : (
              <button
                key={l.label}
                onClick={() => goSection(l.id)}
                className="brn-menu-item flex items-center justify-between py-4 border-b border-white/10 text-white text-2xl font-extrabold text-right"
                style={{ transitionDelay: `${0.08 + i * 0.06}s` }}
              >
                {l.label}
                <ArrowUpLeft size={20} className="text-[#b0d1eb] rotate-180" />
              </button>
            )
          )}
        </nav>

        <div className="brn-menu-item relative px-6 mt-8 flex flex-col gap-3" style={{ transitionDelay: "0.5s" }}>
          <Link
            to={panelHref}
            onClick={() => setMenuOpen(false)}
            className="flex items-center justify-center gap-2 rounded-2xl bg-[#b0d1eb] text-[#0a1930] font-extrabold py-3.5 text-base"
          >
            <LogIn size={18} /> ورود به پنل کاربری
          </Link>
          <a
            href={`tel:${PHONE_TEL}`}
            dir="ltr"
            className="flex items-center justify-center gap-2 rounded-2xl border border-white/20 text-white font-bold py-3.5 text-base"
          >
            <PhoneCall size={17} /> {PHONE_DISPLAY}
          </a>
        </div>

        <div className="brn-menu-item relative px-6 mt-8 flex items-center gap-4 text-white/50" style={{ transitionDelay: "0.56s" }}>
          <MapPin size={16} className="shrink-0 text-[#b0d1eb]" />
          <p className="text-xs leading-6">{ADDRESS}</p>
        </div>
      </div>
    </>
  );
}
