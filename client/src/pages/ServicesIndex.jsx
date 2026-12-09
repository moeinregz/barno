import { Link } from "react-router-dom";
import { Handshake, RouteIcon, PackageSearch, Warehouse, ArrowLeft } from "lucide-react";
import MarketingLayout from "../components/MarketingLayout";
import SeoHead from "../components/SeoHead";
import { SERVICES } from "../data/services";

const ICONS = { "corporate-freight": Handshake, "nationwide-delivery": RouteIcon, "shipment-tracking": PackageSearch, "warehousing": Warehouse };

export default function ServicesIndex() {
  return (
    <MarketingLayout>
      <SeoHead
        title="خدمات باربری و حمل بار شرکتی"
        description="خدمات بارنو: باربری شرکتی، ارسال بار به سراسر ایران، رهگیری آنلاین مرسوله و انبارداری - همه با قرارداد رسمی و بیمه‌ی کامل مرسولات."
        path="/services"
      />

      <section className="max-w-6xl mx-auto px-5 py-16">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf3fb] text-[#2c5490] px-3.5 py-1.5 text-xs font-extrabold">
          خدمات بارنو
        </span>
        <h1 className="text-3xl sm:text-4xl font-black text-[#0a1930] mt-5 leading-[1.5]">
          خدمات باربری و حمل بار شرکتی بارنو
        </h1>
        <p className="text-[#55677e] mt-4 leading-8 text-[15px] max-w-2xl">
          بارنو از عقد قرارداد بلندمدت با شرکت‌ها تا تحویل نهایی بار در مقصد، تمام حلقه‌های زنجیره‌ی
          حمل‌ونقل شرکتی را با شبکه‌ای از باربری‌های معتبر سراسر کشور پوشش می‌دهد.
        </p>

        <div className="grid sm:grid-cols-2 gap-6 mt-12">
          {SERVICES.map((s) => {
            const Icon = ICONS[s.slug];
            return (
              <Link
                key={s.slug}
                to={`/services/${s.slug}`}
                className="group rounded-2xl border border-[#0a1930]/10 p-6 hover:border-[#2c5490]/40 hover:shadow-lg transition-all"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0a1930] text-white">
                  <Icon size={20} />
                </span>
                <h2 className="font-extrabold text-[#0a1930] text-lg mt-4">{s.title}</h2>
                <p className="text-[#55677e] text-sm leading-7 mt-2">{s.shortDesc}</p>
                <span className="inline-flex items-center gap-1 text-[#2c5490] text-sm font-bold mt-4 group-hover:gap-2 transition-all">
                  بیشتر بدانید <ArrowLeft size={15} />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </MarketingLayout>
  );
}
