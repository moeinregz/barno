import { useParams, Link, Navigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import MarketingLayout from "../components/MarketingLayout";
import SeoHead from "../components/SeoHead";
import { SERVICES, getServiceBySlug } from "../data/services";
import { SERVICE_CONTENT } from "../data/serviceContent";

export default function ServiceDetail() {
  const { slug } = useParams();
  const service = getServiceBySlug(slug);
  const content = SERVICE_CONTENT[slug];

  // اسلاگ ناشناخته - به‌جای صفحه‌ی خالی، ۴۰۴ واقعی نشان بده.
  if (!service || !content) return <Navigate to="/404" replace />;

  const related = SERVICES.filter((s) => s.slug !== slug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: service.title,
    provider: { "@type": "LocalBusiness", name: "بارنو" },
    areaServed: "IR",
    description: service.metaDescription,
  };

  return (
    <MarketingLayout>
      <SeoHead title={service.title} description={service.metaDescription} path={`/services/${slug}`} jsonLd={jsonLd} />

      <nav className="max-w-3xl mx-auto px-5 pt-8 text-xs text-[#55677e]" aria-label="مسیر صفحه">
        <Link to="/" className="hover:text-[#2c5490]">خانه</Link>
        {" / "}
        <Link to="/services" className="hover:text-[#2c5490]">خدمات</Link>
        {" / "}
        <span className="text-[#0a1930] font-semibold">{service.title}</span>
      </nav>

      <article className="max-w-3xl mx-auto px-5 py-8">
        <h1 className="text-3xl sm:text-4xl font-black text-[#0a1930] leading-[1.5]">{service.title}</h1>
        <p className="text-[#55677e] mt-5 leading-8 text-[15px]">{content.intro}</p>

        {content.sections.map((sec) => (
          <section key={sec.h2} className="mt-9">
            <h2 className="text-xl sm:text-2xl font-black text-[#0a1930]">{sec.h2}</h2>
            {sec.body && <p className="text-[#55677e] mt-3 leading-8 text-[15px]">{sec.body}</p>}
            {sec.bullets && (
              <ul className="mt-4 space-y-2.5">
                {sec.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-[#0a1930] text-[15px]">
                    <CheckCircle2 size={18} className="text-[#2c5490] mt-0.5 shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <div className="mt-12 rounded-2xl bg-[#0a1930] p-7 text-center">
          <p className="text-white font-extrabold text-lg">شرکت شما به دنبال یک همکار مطمئن برای حمل بار است؟</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 mt-5 rounded-xl bg-white text-[#0a1930] font-bold px-6 py-3 hover:bg-[#eaf3fb] transition-colors"
          >
            ثبت درخواست همکاری <ArrowLeft size={16} />
          </Link>
        </div>

        <section className="mt-14">
          <h2 className="text-lg font-extrabold text-[#0a1930] mb-4">سایر خدمات بارنو</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {related.map((s) => (
              <Link
                key={s.slug}
                to={`/services/${s.slug}`}
                className="rounded-xl border border-[#0a1930]/10 p-4 text-sm font-semibold text-[#0a1930] hover:border-[#2c5490]/40 transition-colors"
              >
                {s.title}
              </Link>
            ))}
          </div>
        </section>
      </article>
    </MarketingLayout>
  );
}
