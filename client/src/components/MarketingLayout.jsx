import { Link } from "react-router-dom";
import { MapPin, Phone, Instagram, MessageCircle } from "lucide-react";
import SiteHeader from "./SiteHeader";
import { BRAND_SHORT, PHONE_DISPLAY, PHONE_TEL, ADDRESS } from "../data/siteInfo";

// این لایه‌ی مشترک، فوتر یکسانی به تمام صفحات محتوایی عمومی سایت (خدمات،
// مقالات، ۴۰۴) می‌دهد. هدر بالای صفحه دیگر مخصوص این لایه نیست - همان
// SiteHeader.jsx که در صفحه‌ی اصلی هم استفاده می‌شود، اینجا هم به کار
// می‌رود (با forceSolid چون این صفحات، برخلاف صفحه‌ی اصلی، زیر هدر بلافاصله
// محتوای روشن دارند نه هیروی تیره - پس هدر باید همیشه پس‌زمینه‌ی خودش را
// داشته باشد، نه شفاف).
const FOOTER_LINKS = [
  { to: "/services", label: "خدمات بارنو" },
  { to: "/services/corporate-freight", label: "باربری و حمل بار شرکتی" },
  { to: "/services/nationwide-delivery", label: "ارسال بار به سراسر ایران" },
  { to: "/services/shipment-tracking", label: "رهگیری آنلاین مرسوله" },
  { to: "/services/warehousing", label: "انبارداری و تخلیه بار" },
  { to: "/blog", label: "مقالات بارنو" },
  { to: "/track", label: "رهگیری مرسوله" },
];

export default function MarketingLayout({ children }) {
  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-white font-sans">
      <SiteHeader forceSolid />

      {/* pt-16: چون هدر fixed است (روی محتوا می‌نشیند، جا برایش باز نمی‌کند)،
          این فاصله همان ارتفاع هدر (h-16) را جبران می‌کند تا اولین خط محتوا
          زیر هدر پنهان نشود. */}
      <main className="flex-1 pt-16">{children}</main>

      <footer className="bg-[#0a1930] text-white/60 mt-16">
        <div className="max-w-6xl mx-auto px-5 py-12 grid sm:grid-cols-3 gap-10">
          <div>
            <p className="font-extrabold text-white mb-2">{BRAND_SHORT}</p>
            <p className="text-sm leading-7">
              هماهنگ‌کننده‌ی حمل بار شرکتی میان کارفرمایان و باربری‌های معتبر سراسر کشور.
            </p>
            <div className="flex items-center gap-2 mt-4">
              <a href="#" aria-label="اینستاگرام" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 transition">
                <Instagram size={15} />
              </a>
              <a href="#" aria-label="واتساپ" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 transition">
                <MessageCircle size={15} />
              </a>
            </div>
          </div>
          <div>
            <h3 className="text-white font-bold mb-3">لینک‌های مفید</h3>
            <ul className="space-y-2 text-sm">
              {FOOTER_LINKS.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="hover:text-white transition-colors">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-white font-bold mb-3">اطلاعات تماس</h3>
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
            {new Date().getFullYear()} © {BRAND_SHORT} — کلیه حقوق محفوظ است.
          </div>
        </div>
      </footer>
    </div>
  );
}
