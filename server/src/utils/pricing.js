// فرمول واحد «قیمت اصلی» یک مرسوله - همه‌جای پروژه (لیست فاکتور، جزئیات
// فاکتور، رسید مرسوله و ...) باید همین تابع را صدا بزنند تا فرمول یک‌جا
// نگه‌داری شود.
//
// قیمت اصلی = کرایه + اضافه کرایه + اضافه کرایه خارج از شهر + ارزش افزوده
//            + کرایه بارگیری + کرایه شهری + بیمه - تخفیف
//
// توجه: «قیمت خسارت» (damageCost) عمداً در این فرمول لحاظ نمی‌شود؛ فقط
// جداگانه نمایش داده می‌شود و ربطی به قیمت کل ندارد.
function computeMainPrice(parcel) {
  const freight = parcel.agreedFreightCost ?? parcel.freightCost ?? 0;
  const extraFreight = parcel.extraFreightCost ?? 0;
  const outOfCityExtraFreight = parcel.outOfCityExtraFreightCost ?? 0;
  const vat = parcel.vatCost ?? 0;
  const loading = parcel.loadingCost ?? 0;
  const city = parcel.agreedCityCost ?? parcel.declaredCityCost ?? 0;
  const insurance = parcel.insuranceCost ?? 0;
  const discount = parcel.discount ?? 0;
  return freight + extraFreight + outOfCityExtraFreight + vat + loading + city + insurance - discount;
}

// جمع کل یک مرسوله برای صورت‌حساب = «قیمت اصلی» (کرایه + اضافه‌کرایه‌ها + ارزش افزوده + بارگیری + خرج شهری + بیمه - تخفیف)
// + سایر هزینه‌ها. قبلاً جمع کل فاکتور ارزش افزوده، اضافه‌کرایه‌ها و بارگیری را نداشت و با «قیمت اصلی» نمی‌خواند.
function computeParcelTotal(parcel) {
  return computeMainPrice(parcel) + (parcel.otherCosts ?? 0);
}

module.exports = { computeMainPrice, computeParcelTotal };
