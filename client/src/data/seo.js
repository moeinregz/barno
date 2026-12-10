import { ARTICLES } from "./articles.js";
import { SERVICES } from "./services.js";
import { SERVICE_CONTENT } from "./serviceContent.js";
import { ADDRESS, BRAND_NAME, BRAND_SHORT, PHONE_TEL } from "./siteInfo.js";

export const SITE_URL = "https://www.barnoexpress.ir";
export const ICON_PATH = "/favicon.png";
export const business = {
  "@type": "LocalBusiness",
  "@id": `${SITE_URL}/#barno`,
  name: BRAND_SHORT,
  alternateName: BRAND_NAME,
  url: `${SITE_URL}/`,
  logo: SITE_URL + ICON_PATH,
  image: SITE_URL + ICON_PATH,
  telephone: `+98${PHONE_TEL.slice(1)}`,
  address: { "@type": "PostalAddress", addressCountry: "IR", addressLocality: "تهران", streetAddress: ADDRESS },
  areaServed: "IR",
};

const serviceLinks = SERVICES.map((service) => ({
  path: `/services/${service.slug}`, title: service.title, description: service.shortDesc,
}));
const articleLinks = ARTICLES.map((article) => ({
  path: `/blog/${article.slug}`, title: article.title, description: article.metaDescription,
}));

export const seoPages = Object.fromEntries([
  {
    path: "/", title: "سامانه حمل‌ونقل و باربری شرکتی سراسر ایران",
    description: "بارنو برای شرکت‌ها قرارداد حمل‌ونقل، هماهنگی ناوگان باربری، بیمه مرسولات و رهگیری آنلاین بار به بیش از ۴۰۰ شهر ایران ارائه می‌کند.",
    links: [{ path: "/services", title: "خدمات باربری" }, ...serviceLinks, { path: "/blog", title: "مقالات بارنو" }],
    jsonLd: { "@context": "https://schema.org", "@graph": [
      { "@type": "WebSite", url: `${SITE_URL}/`, name: BRAND_SHORT, alternateName: BRAND_NAME, publisher: { "@id": business["@id"] } },
      business,
    ] },
  },
  {
    path: "/services", title: "خدمات باربری و حمل بار شرکتی",
    description: "خدمات حمل بار شرکتی بارنو را مقایسه کنید: قرارداد باربری، ارسال سراسری، رهگیری آنلاین و انبارداری و تخلیه بار.",
    links: serviceLinks,
  },
  {
    path: "/blog", title: "مقالات بارنو",
    description: "راهنمای باربری شرکتی برای کسب‌وکارها: انتخاب شریک حمل‌ونقل، نکات قرارداد بلندمدت و بیمه بار و جبران خسارت مرسولات.",
    links: articleLinks,
  },
  {
    path: "/track", title: "پیگیری بار با کد رهگیری",
    description: "کد رهگیری بارنو را وارد کنید تا وضعیت ثبت، ارسال و تحویل محموله‌تان را بررسی کنید.",
  },
  ...SERVICES.map((service) => ({
    ...SERVICE_CONTENT[service.slug], path: `/services/${service.slug}`, title: service.title, description: service.metaDescription,
    links: serviceLinks.filter((entry) => entry.title !== service.title),
    jsonLd: { "@context": "https://schema.org", "@type": "Service", name: service.title, description: service.metaDescription, provider: business, areaServed: "IR" },
  })),
  ...ARTICLES.map((article) => ({
    ...article, path: `/blog/${article.slug}`, description: article.metaDescription, type: "article",
    jsonLd: {
      "@context": "https://schema.org", "@type": "Article", headline: article.title,
      description: article.metaDescription, author: business, publisher: business,
    },
  })),
].map((page) => [page.path, page]));

export const seoTitle = (title) => title ? `${title} | ${BRAND_SHORT}` : BRAND_SHORT;
