// جمع کل صورت‌حساب یک فاکتور از روی مرسوله‌هایش - این تابع از
// invoice.controller.js جدا شده تا هم آنجا و هم fund.controller.js (صندوق
// مالی) بدون نیاز به require چرخه‌ای از یک فرمول واحد استفاده کنند.
const { computeParcelTotal } = require("./pricing");
const { parseItems } = require("./parcelItems");

// «تعداد مرسوله»ی یک گیرنده: ستون تعداد مرسوله‌ی خودش (goodsQuantity)، وگرنه جمع تعداد اقلامش، وگرنه ۱.
function parcelQuantityOf(p) {
  const q = Number(p.goodsQuantity);
  if (Number.isFinite(q) && q > 0) return q;
  const sum = (parseItems(p.items) || []).reduce((s, it) => s + (Number(it?.quantity) || 0), 0);
  return sum > 0 ? sum : 1;
}

function invoiceTotals(parcels) {
  // جمع کل = مجموع «قیمت اصلی + سایر هزینه‌ها»ی هر گیرنده (ارزش افزوده هم داخلش است).
  const total = (parcels || []).reduce((sum, p) => sum + computeParcelTotal(p), 0);

  // اگر هیچ‌کدام از هزینه‌های کرایه/بیمه/شهرستان/سایر برای هیچ مرسوله‌ای
  // ثبت نشده باشد (مثلاً چون این فاکتور از داده‌ی قدیمی FoxPro آمده که
  // این مبالغ را جداگانه ثبت نمی‌کرده)، به‌جای نمایش صفر، مجموع ارزش
  // کالاها را به‌عنوان جمع کل نشان می‌دهیم تا عدد بی‌معنا نباشد.
  const finalTotal = total > 0 ? total : (parcels || []).reduce((sum, p) => sum + (p.goodsValue || 0), 0);

  return {
    totalAmount: finalTotal,
    // «تعداد مرسوله‌ها» = جمع «تعداد مرسوله»ی همه‌ی گیرنده‌ها (مثلاً ۱۰ + ۱۰ + ۵ = ۲۵)، نه تعداد گیرنده‌ها.
    parcelCount: (parcels || []).reduce((sum, p) => sum + parcelQuantityOf(p), 0),
    // هر گیرنده = یک کد رهگیریِ یکتا. چند گیرنده‌ی هم‌نام (مثلاً با استان‌های متفاوت)
    // یک نفر حساب نمی‌شوند.
    receiverCount: new Set((parcels || []).map((p) => p.trackingCode ?? `id:${p.id}`)).size,
  };
}

module.exports = { invoiceTotals, parcelQuantityOf };
