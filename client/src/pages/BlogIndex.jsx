import { Link } from "react-router-dom";
import { ArrowLeft, Clock } from "lucide-react";
import MarketingLayout from "../components/MarketingLayout";
import SeoHead from "../components/SeoHead";
import { ARTICLES } from "../data/articles";

export default function BlogIndex() {
  return (
    <MarketingLayout>
      <SeoHead
        title="مقالات بارنو"
        description="مقالات آموزشی درباره‌ی باربری شرکتی، انتخاب شریک حمل‌ونقل، بیمه‌ی مرسولات و مدیریت زنجیره‌ی حمل بار برای کسب‌وکارها."
        path="/blog"
      />

      <section className="max-w-3xl mx-auto px-5 py-16">
        <h1 className="text-3xl sm:text-4xl font-black text-[#0a1930]">مقالات بارنو</h1>
        <p className="text-[#55677e] mt-4 leading-8 text-[15px]">
          راهنما و نکات کاربردی درباره‌ی باربری شرکتی، انتخاب شریک حمل‌ونقل و بیمه‌ی مرسولات.
        </p>

        <div className="grid gap-5 mt-10">
          {ARTICLES.map((a) => (
            <Link
              key={a.slug}
              to={`/blog/${a.slug}`}
              className="group rounded-2xl border border-[#0a1930]/10 p-6 hover:border-[#2c5490]/40 hover:shadow-lg transition-all"
            >
              <h2 className="font-extrabold text-[#0a1930] text-lg leading-8">{a.title}</h2>
              <p className="text-[#55677e] text-sm leading-7 mt-2">{a.metaDescription}</p>
              <div className="flex items-center justify-between mt-4">
                <span className="flex items-center gap-1.5 text-xs text-[#55677e]">
                  <Clock size={13} /> زمان مطالعه: {a.readingTime}
                </span>
                <span className="inline-flex items-center gap-1 text-[#2c5490] text-sm font-bold group-hover:gap-2 transition-all">
                  مطالعه مقاله <ArrowLeft size={15} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </MarketingLayout>
  );
}
