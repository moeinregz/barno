// اطلاعات برند/تماس - یک‌جا نگه داشته شده تا وقتی اطلاعات واقعی شرکت
// (تلفن/آدرس) را جایگزین کنید، فقط همین یک فایل را ویرایش کنید، نه چند
// فایل پراکنده (Home.jsx، SiteHeader.jsx، MarketingLayout.jsx).
export const BRAND_NAME = "باربری بارنو";
export const BRAND_SHORT = "بارنو";
export const PHONE_DISPLAY = "02153504";
export const PHONE_TEL = "02153504";
export const ADDRESS = "تهران، خیابان شوش، نبش میدان هرندی";

// آیتم‌های هدر - دو نوعن:
//  - type: "section"  => لنگر (anchor) داخل صفحه‌ی اصلی (فقط با اسکرول کار می‌کند)
//  - type: "page"      => یک مسیر واقعی و مستقل (خدمات/مقالات/رهگیری و ...)
// وقتی از صفحه‌ای غیر از "/" روی یک آیتم from نوع section کلیک شود،
// SiteHeader اول به "/" با همان لنگر (#id) هدایت می‌کند؛ خود Home.jsx بعد
// از لود، به آن قسمت اسکرول می‌کند (به useEffect مربوط به location.hash
// در Home.jsx نگاه کنید).
export const NAV_LINKS = [
  { label: "خانه", type: "section", id: "hero" },
  { label: "درباره ما", type: "section", id: "about" },
  { label: "مزایای بارنو", type: "section", id: "why" },
  { label: "خدمات", type: "page", href: "/services" },
  { label: "روند کار", type: "section", id: "how" },
  { label: "مقالات", type: "page", href: "/blog" },
  { label: "نظرات مشتریان", type: "section", id: "testimonials" },
  { label: "تماس با ما", type: "section", id: "contact" },
];
