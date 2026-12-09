import { Link } from "react-router-dom";
import { ArrowLeft, SearchX } from "lucide-react";
import MarketingLayout from "../components/MarketingLayout";
import SeoHead from "../components/SeoHead";

// قبلاً مسیرهای ناشناخته بی‌صدا به «/» ریدایرکت می‌شدند (Navigate to="/")
// - این برای سئو بد است: هر لینک قدیمی/اشتباه به‌جای خطای ۴۰۴ واقعی، بی‌سروصدا
// روی صفحه‌ی اصلی «لود» می‌شد (Soft 404) که گوگل را گیج می‌کند و اعتبار
// صفحه‌ی اصلی را هم رقیق می‌کند. این صفحه به‌جایش یک ۴۰۴ واقعی (از نظر
// محتوا و متای noindex) نشان می‌دهد.
//
// نکته: چون این یک SPA بدون سرور رندر است، کد وضعیت HTTP واقعی همچنان ۲۰۰
// خواهد بود مگر اینکه سطح وب‌سرور (nginx/Apache) هم برای مسیرهای ناشناخته
// به‌درستی ۴۰۴ برگرداند - این را در گزارش نهایی توضیح داده‌ام.
export default function NotFound() {
  return (
    <MarketingLayout>
      <SeoHead title="صفحه پیدا نشد" path="/404" noindex />
      <section className="max-w-lg mx-auto px-5 py-24 text-center">
        <SearchX size={48} className="mx-auto text-[#2c5490]" />
        <h1 className="text-2xl sm:text-3xl font-black text-[#0a1930] mt-5">صفحه‌ی موردنظر پیدا نشد</h1>
        <p className="text-[#55677e] mt-3 leading-7 text-[15px]">
          ممکن است آدرس اشتباه وارد شده یا این صفحه جابه‌جا شده باشد.
        </p>
        <div className="flex items-center justify-center gap-3 mt-8 flex-wrap">
          <Link to="/" className="inline-flex items-center gap-2 rounded-xl bg-[#0a1930] text-white font-bold px-5 py-2.5">
            بازگشت به صفحه اصلی <ArrowLeft size={15} />
          </Link>
          <Link to="/services" className="inline-flex items-center gap-2 rounded-xl border border-[#0a1930]/15 text-[#0a1930] font-bold px-5 py-2.5">
            مشاهده خدمات
          </Link>
        </div>
      </section>
    </MarketingLayout>
  );
}
