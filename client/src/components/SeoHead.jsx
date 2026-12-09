import { Helmet } from "react-helmet-async";

const SITE_NAME = "بارنو";
const SITE_URL = "https://www.barnoexpress.ir";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-cover.jpg`; // TODO: یک تصویر ۱۲۰۰x۶۳۰ واقعی از برند اینجا جایگزین شود

/**
 * تنظیم عنوان/توضیحات/کنونیکال/تگ‌های Open Graph برای هر صفحه به‌صورت جدا -
 * چون این یک SPAی رندرشده در کلاینت است (نه SSR)، این تگ‌ها بعد از اجرای
 * جاوااسکریپت روی <head> اعمال می‌شوند؛ Googlebot امروزه جاوااسکریپت را
 * اجرا می‌کند و این تگ‌ها را می‌بیند، ولی بعضی خزنده‌های ساده‌تر یا
 * اشتراک‌گذاری در شبکه‌های اجتماعی ممکن است فقط HTML اولیه (همان مقادیر
 * پیش‌فرض در index.html) را ببینند - برای همین مقادیر index.html هم باید
 * برای مهم‌ترین صفحه (خانه) به‌روز نگه داشته شود.
 *
 * path: مسیر صفحه بدون دامنه (مثلاً "/services/tracking") - برای ساخت
 *       canonical و og:url استفاده می‌شود.
 * noindex: برای صفحاتی که نباید ایندکس شوند (مثل ۴۰۴).
 * jsonLd: آبجکت اختیاری Schema.org برای تزریق به‌عنوان JSON-LD.
 */
export default function SeoHead({ title, description, path = "/", noindex = false, jsonLd }) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} | سامانه حمل‌ونقل و باربری شرکتی`;
  const url = `${SITE_URL}${path}`;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      {description && <meta name="description" content={description} />}
      <link rel="canonical" href={url} />
      {noindex && <meta name="robots" content="noindex, follow" />}

      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={fullTitle} />
      {description && <meta property="og:description" content={description} />}
      <meta property="og:url" content={url} />
      <meta property="og:image" content={DEFAULT_OG_IMAGE} />
      <meta property="og:locale" content="fa_IR" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      {description && <meta name="twitter:description" content={description} />}

      {jsonLd && <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>}
    </Helmet>
  );
}
