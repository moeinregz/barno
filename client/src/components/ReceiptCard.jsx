import { GoodsName, PrintGoods } from "../components/GoodsDisplay";
import { AlertTriangle, Truck } from "lucide-react";
import { formatDate, formatMoney } from "../stages";
import { paymentMethodLabel, deliveryMethodLabel } from "../constants";

// نمای کامل رسید یک گیرنده - از ParcelReceipt.jsx بیرون کشیده شده تا هم
// صفحه‌ی رسید تکی و هم صفحه‌ی «مشاهده همه رسید‌ها» از همین یک کامپوننت
// استفاده کنند و همیشه یک شکل بمانند.
//
// چیدمان، اندازه‌ها، فاصله‌ها و خط‌های این رسید عیناً از روی فرم کاغذی
// «قرارداد حمل کالا» شرکت پیاده‌سازی شده تا خروجی چاپی هیچ فرقی با آن فرم
// نداشته باشد: عنوان‌ها وسط-بالا، لوگو گوشه‌ی بالا-راست، و همان خط‌بندی‌های
// بین بخش‌ها.
//
// @param {object} parcel - مرسوله با فیلدهای مالی/محتوا (پارس‌شده) - باید
//   invoice.companyName / invoice.senderName / invoice.invoiceNumber را هم
//   یا مستقیم روی خودش یا زیر parcel.invoice داشته باشد.
export default function ReceiptCard({ parcel, invoice, noPrice = false }) {
  const inv = invoice || parcel.invoice || {};
  const freight = parcel.agreedFreightCost ?? parcel.freightCost ?? 0;
  const extraFreight = parcel.extraFreightCost ?? 0;
  const outOfCityExtraFreight = parcel.outOfCityExtraFreightCost ?? 0;
  const loading = parcel.loadingCost ?? 0;
  const cityCost = parcel.agreedCityCost ?? parcel.declaredCityCost ?? 0;
  const vat = parcel.vatCost ?? 0;
  const discount = parcel.discount ?? 0;
  const insurance = parcel.insuranceCost ?? 0;
  // فرمول «قیمت اصلی» - همان فرمول یکجای server/src/utils/pricing.js
  const total = freight + extraFreight + outOfCityExtraFreight + loading + cityCost + vat + insurance - discount;

  // Falls back to the legacy single content/goodsQuantity pair when this
  // parcel has no structured item list (older records).
  const items = Array.isArray(parcel.items) && parcel.items.length
    ? parcel.items
    : parcel.content
      ? [{ title: parcel.content, quantity: parcel.goodsQuantity, goodsValue: parcel.goodsValue }]
      : [];

  return (
    <div
      dir="rtl"
      className="bg-white text-ink text-[11px] leading-[1.7] border-2 border-ink print:shadow-none"
    >
      {/* ---------- هدر: تاریخ/رهگیری، عنوان‌های وسط، فرستنده/گیرنده، لوگو ---------- */}
      <div className="relative grid grid-cols-[1.15fr_1.3fr_1fr] gap-3 px-4 pt-3 pb-3 border-b-2 border-ink">
        {/* راست: فرستنده / گیرنده */}
        <div className="min-w-0 space-y-1">
          <div className="mb-2 flex items-center gap-2">
            {/* لوگو - گوشه‌ی بالا-راست */}
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-white">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/50">
                <div className="flex flex-col items-center leading-none">
                  <Truck size={15} className="text-navy" />
                  <span className="text-[6.5px] font-extrabold text-navy mt-0.5">بار نو</span>
                </div>
              </div>
            </div>
            <PrintGoods parcel={parcel}/>
          </div>
          <InfoLine label="فرستنده" value={parcel.pickupSender || inv.senderName} />
          <InfoLine label="گیرنده" value={parcel.receiverName} />
          <InfoLine label="موبایل" value={parcel.receiverPhone} mono />
          <InfoLine label="مقصد" value={parcel.receiverCity} />
          <InfoLine label="آدرس" value={parcel.receiverAddress} wrap />
        </div>

        {/* وسط: عنوان قرارداد / نام شرکت / عنوان رسید */}
        <div className="flex flex-col items-center text-center pt-1">
          <p className="text-[11px] text-ink-soft">قرارداد حمل کالا</p>
          <h1 className="text-base sm:text-lg font-extrabold text-ink mt-1 whitespace-nowrap">
            {inv.companyName || "شرکت حمل و نقل بار نو"}
          </h1>
          <p className="text-[11px] text-ink-soft mt-1">رسید گیرندگان کالا</p>
        </div>

        {/* چپ: تاریخ/ساعت ورود/رهگیری و شیوه پرداخت/محل تحویل/بیجک */}
        <div className="space-y-1">
          <InfoLine label="تاریخ" value={formatDate(parcel.createdAt)} />
          <InfoLine label="ساعت ورود" value={parcel.checkinTime} />
          <InfoLine label="ش رهگیری" value={parcel.trackingCode} mono />
          <div className="h-2" />
          <InfoLine label="شیوه پرداخت" value={paymentMethodLabel(parcel.paymentMethod, parcel.payerLabels ?? invoice?.payerLabels)} />
          <InfoLine label="محل تحویل" value={deliveryMethodLabel(parcel.deliveryMethod)} />
          <InfoLine label="ش بیجک" value={parcel.bijakNumber} />
        </div>


      </div>

      {parcel.hasIssue && (
        <div className="flex items-center gap-2 bg-danger/10 text-danger px-4 py-2 text-[11px] font-semibold border-b-2 border-ink">
          <AlertTriangle size={14} /> این مرسوله دارای کسری/مشکل ثبت‌شده است
        </div>
      )}

      {/* ---------- جدول اقلام ---------- */}
      <table className="w-full table-fixed border-collapse text-[11px] border-b-2 border-ink">
        <thead>
          <tr className="border-b-2 border-ink font-bold">
            <th className="w-[7%] border-l-2 border-ink px-1 py-1.5">ردیف</th>
            <th className="border-l-2 border-ink px-2 py-1.5 text-right">نوع کالا به اظهار فرستنده</th>
            <th className="w-[9%] border-l-2 border-ink px-1 py-1.5">تعداد</th>
            {!noPrice && <><th className="w-[17%] border-l-2 border-ink px-2 py-1.5">قیمت واحد</th>
            <th className="w-[17%] px-2 py-1.5">کل</th></>}
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={noPrice ? 3 : 5} className="px-3 py-3 text-center text-ink-soft">قلمی ثبت نشده است</td>
            </tr>
          )}
          {items.map((it, i) => {
            // «ارزش کل» هر قلم مستقیماً همان مقداری است که برای آن قلم
            // نوشته شده - بدون ضرب در تعداد. قیمت واحد فقط برای نمایش، از
            // روی همین ارزش کل و تعداد محاسبه می‌شود.
            const lineTotal = it.goodsValue != null && it.goodsValue !== "" ? Number(it.goodsValue) : null;
            const unitPrice = lineTotal != null && it.quantity ? Math.round(lineTotal / Number(it.quantity)) : null;
            return (
              <tr key={i} className="border-t border-ink">
                <td className="border-l-2 border-ink px-1 py-2 text-center">{i + 1}</td>
                <td className="border-l-2 border-ink px-2 py-2 font-bold"><GoodsName item={it} category={parcel.goodsCategories?.[i]}/></td>
                <td className="border-l-2 border-ink px-1 py-2 text-center">{it.quantity ?? "—"}</td>
                {!noPrice && <><td className="border-l-2 border-ink px-2 py-2 whitespace-nowrap">
                  {unitPrice != null ? formatMoney(unitPrice, parcel.currency) : "—"}
                </td>
                <td className="px-2 py-2 whitespace-nowrap">
                  {lineTotal != null ? formatMoney(lineTotal, parcel.currency) : "—"}
                </td></>}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* ---------- توضیحات/تذکرات (راست) + بخش مالی (چپ) ---------- */}
      <div className="flex border-b-2 border-ink">
        <div className="flex-1 px-3 py-2 text-[10px] leading-[1.85] text-ink-soft border-l-2 border-ink">
          <p>
            توجه : رعایت مقررات مواد ۳۹۳-۳۸۶-۳۸۴-۳۸۰-۳۷۹ قانون تجارت و صدور بیجک چاپی با مشخصات کامل فرستنده و
            گیرنده از طرف ارسال‌کننده الزامی است.
          </p>
          <p className="mt-1">
            چنانچه ارزش کالا بیش از ۵۰۰,۰۰۰,۰۰۰ ریال باشد ارسال‌کننده ملزم به اعلام کتبی به متصدی حمل می‌باشد.
          </p>
          <p className="mt-1">
            درصورت عدم اعلام و بروز خسارت یا تلف شدن محموله، متصدی حمل هیچ‌گونه تعهدی بر پرداخت بیش از
            ۵۰۰,۰۰۰,۰۰۰ ریال نخواهد داشت.
          </p>
          <p className="mt-1">
            و هرگونه اعتراض نسبت به عدم وصول کالا حداکثر تا ۳۰ روز بعد از تاریخ این قرارداد قابل قبول است.
          </p>
          <p className="mt-1">
            آورنده کالا نماینده تام‌الاختیار صاحب کالا تلقی شده و با دریافت یک نسخه از این قرارداد و تحویل کالا،
            کلیه موارد قید شده در قرارداد را قبول نموده است و همچنین بودن تصویر مدارک کالای خارجی الزامی است.
          </p>
          <p className="mt-1">
            تذکر (۱): روندگی و شکستگی به علت عدم بسته‌بندی مناسب به عهده صاحب کالا می‌باشد.
          </p>
          <p className="mt-1">
            تذکر (۲): بدون داشتن این برگه موسسه حمل و نقل بارنو از پاسخگویی به افراد غیر معذور است.
          </p>
        </div>

        <div className="w-[42%] shrink-0">
          {!noPrice && <><FinRow label="ارزش کل کالا" value={formatMoney(parcel.goodsValue, parcel.currency)} />
          <FinRow label="کرایه" value={formatMoney(freight, parcel.currency)} />
          <FinRow label="اضافه کرایه" value={formatMoney(extraFreight, parcel.currency)} />
          <FinRow label="کرایه بارگیری" value={formatMoney(loading, parcel.currency)} />
          <FinRow label="کرایه شهری" value={formatMoney(cityCost, parcel.currency)} />
          <FinRow label="تخفیف" value={formatMoney(discount, parcel.currency)} />
          <FinRow label="ارزش افزوده" value={formatMoney(vat, parcel.currency)} />
          <FinRow label="بیمه کالا" value={formatMoney(insurance, parcel.currency)} last />
          <div className="flex items-center justify-between px-3 py-2 border-t-2 border-ink font-extrabold">
            <span>ریال</span>
            <span>جمع کل : {formatMoney(total, parcel.currency)}</span>
          </div></>}
        </div>
      </div>

      {/* ---------- فوتر: آدرس و تلفن ---------- */}
      <div className="text-center text-[10.5px] py-2 px-3">
        تهران، خیابان شوش روبروی میدان هرندی نبش خیابان بخارایی · ۰۹۰۳۲۰۷۲۶۰۰ / ۰۲۱-۵۳۵۰۴
      </div>
    </div>
  );
}

function InfoLine({ label, value, mono, wrap }) {
  return (
    <p className={`text-right ${wrap ? "" : "whitespace-nowrap"}`}>
      <span className="text-ink-soft">{label}</span>
      <span> : </span>
      <span className={`font-bold ${mono ? "tracking-code" : ""}`}>{value || "—"}</span>
    </p>
  );
}

function FinRow({ label, value, last }) {
  return (
    <p className={`px-3 py-1.5 text-right ${last ? "" : "border-b border-ink/40"}`}>
      <span>{label}</span>
      <span> : </span>
      <span className="font-bold">{value}</span>
    </p>
  );
}
