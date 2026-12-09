import { useParams, Link, Navigate } from "react-router-dom";
import { Clock, CheckCircle2, ArrowLeft } from "lucide-react";
import MarketingLayout from "../components/MarketingLayout";
import SeoHead from "../components/SeoHead";
import { getArticleBySlug } from "../data/articles";

export default function ArticleDetail() {
  const { slug } = useParams();
  const article = getArticleBySlug(slug);

  if (!article) return <Navigate to="/404" replace />;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.metaDescription,
    author: { "@type": "Organization", name: "بارنو" },
    publisher: { "@type": "Organization", name: "بارنو" },
  };

  return (
    <MarketingLayout>
      <SeoHead title={article.title} description={article.metaDescription} path={`/blog/${slug}`} jsonLd={jsonLd} />

      <nav className="max-w-2xl mx-auto px-5 pt-8 text-xs text-[#55677e]" aria-label="مسیر صفحه">
        <Link to="/" className="hover:text-[#2c5490]">خانه</Link>
        {" / "}
        <Link to="/blog" className="hover:text-[#2c5490]">مقالات</Link>
      </nav>

      <article className="max-w-2xl mx-auto px-5 py-8">
        <h1 className="text-2xl sm:text-3xl font-black text-[#0a1930] leading-[1.6]">{article.title}</h1>
        <span className="flex items-center gap-1.5 text-xs text-[#55677e] mt-3">
          <Clock size={13} /> زمان مطالعه: {article.readingTime}
        </span>

        <p className="text-[#55677e] mt-6 leading-8 text-[15px]">{article.intro}</p>

        {article.sections.map((sec) => (
          <section key={sec.h2} className="mt-8">
            <h2 className="text-lg sm:text-xl font-black text-[#0a1930]">{sec.h2}</h2>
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
            {sec.link && (
              <Link to={sec.link.to} className="inline-flex items-center gap-1 text-[#2c5490] text-sm font-bold mt-3 hover:gap-2 transition-all">
                {sec.link.label} <ArrowLeft size={14} />
              </Link>
            )}
          </section>
        ))}

        <p className="text-[#55677e] mt-8 leading-8 text-[15px]">{article.conclusion}</p>
        {article.conclusionLink && (
          <div className="mt-8 rounded-2xl bg-[#0a1930] p-7 text-center">
            <Link
              to={article.conclusionLink.to}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-[#0a1930] font-bold px-6 py-3 hover:bg-[#eaf3fb] transition-colors"
            >
              {article.conclusionLink.label} <ArrowLeft size={16} />
            </Link>
          </div>
        )}
      </article>
    </MarketingLayout>
  );
}
