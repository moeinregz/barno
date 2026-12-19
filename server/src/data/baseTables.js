const { officialCarrier } = require("../services/partyDirectory.service");
// تعریف جدول‌های «اطلاعات پایه». کنترلر عمومی و صفحه‌ی ادمین هردو از همین فایل می‌خوانند،
// پس اضافه کردن ستون/جدول جدید فقط ویرایش همین فایل (+ schema.prisma) است.
//   fields[].type: text | longtext | int | float | date | enum
//   list: کلید ستون‌هایی که در جدول نشان داده می‌شود؛ search: فیلدهای جستجوی متنی
const KIND = [
  { value: "MAIN", label: "شهر اصلی" },
  { value: "TRANSIT", label: "شهر عبوری" },
  { value: "CLOSED", label: "دربستی" },
];
const FREIGHT = [{ value: "PREPAID", label: "پیش‌کرایه" }, { value: "POSTPAID", label: "پس‌کرایه" }];
const DELIVERY = [{ value: "AT_TERMINAL", label: "تحویل در باربری" }, { value: "AT_ADDRESS", label: "تحویل در محل" }];
const INSURANCE = [{ value: "NORMAL", label: "عادی" }, { value: "GOLD", label: "طلایی" }];

const CALL = [
  { value: "ANSWERED", label: "پاسخگو" },
  { value: "NO_ANSWER", label: "عدم پاسخ" },
  { value: "NO_ANSWER_2", label: "عدم پاسخ دوباره" },
  { value: "NOT_RECEIVED", label: "عدم تحویل گیرنده" },
  { value: "WRONG_NUMBER", label: "شماره تماس اشتباهی" },
];

const f = (key, label, type = "text", extra = {}) => ({ key, label, type, ...extra });

const unloadingProfileFields = [
  f("defaultCarrierCode", "باربری پیش‌فرض", "text", { carrierRef: true, group: "اطلاعات اصلی" }),
  f("originCarrier", "باربری مبدا", "text", { group: "اطلاعات اصلی" }),
  f("unloadName", "نام تخلیه بار", "text", { group: "اطلاعات اصلی" }),
  f("phone", "تلفن تخلیه بار", undefined, { group: "اطلاعات اصلی" }),
  f("tehranOperatorName", "نام متصدی تهران", undefined, { group: "متصدی و انباردار تهران" }),
  f("tehranOperatorMobile", "موبایل متصدی تهران", undefined, { group: "متصدی و انباردار تهران" }),
  f("tehranOperatorPhone", "تلفن متصدی تهران", undefined, { group: "متصدی و انباردار تهران" }),
  f("tehranKeeperName", "نام انباردار تهران", undefined, { group: "متصدی و انباردار تهران" }),
  f("tehranKeeperMobile", "موبایل انباردار تهران", undefined, { group: "متصدی و انباردار تهران" }),
  f("lineSheba", "شماره شبای خط", undefined, { group: "حساب بانکی" }),
  f("unloadCarrierName", "نام باربری تخلیه بار", undefined, { group: "تخلیه بار" }),
  f("unloadOperatorName", "نام متصدی تخلیه بار", undefined, { group: "تخلیه بار" }),
  f("cardNumber", "شماره کارت", undefined, { group: "حساب بانکی" }),
  f("cardOwner", "نام صاحب کارت", undefined, { group: "حساب بانکی" }),
  f("shebaNumber", "شماره شبا", undefined, { group: "حساب بانکی" }),
  f("shebaOwner", "نام صاحب شبا", undefined, { group: "حساب بانکی" }),
  f("floorPercent", "درصد کف تخلیه", "float", { group: "تخلیه بار" }),
  f("cityKind", "نوع شهر", "enum", { options: KIND , group: "اطلاعات اصلی" }),
  f("ambassadorInfo", "مشخصات سفیر", "longtext", { group: "سفیر و توضیحات" }),
  f("shortDesc", "شرح مختصر", "longtext", { group: "سفیر و توضیحات" }),
];

const TABLES = {
  cities: {
    icon: "MapPin", model: "baseCity", title: "شهرها", orderBy: [{ code: "asc" }],
    list: ["code", "name"], search: ["code", "name"],
    fields: [
      f("code", "کد", "text", { required: true, unique: true , group: "اطلاعات شهر" }),
      f("name", "نام شهر", "text", { required: true , group: "اطلاعات شهر" }),
      f("kind", "نوع شهر", "enum", { options: KIND, required: true , group: "اطلاعات شهر" }),
      f("ambassador", "سفیر", "text", { group: "اطلاعات شهر" }),
      f("ambassadorNote", "توضیح سفیر", "text", { group: "اطلاعات شهر" }),
      f("maxDays", "حداکثر زمان رسیدن بار به شهر مقصد (روز)", "int", { group: "اطلاعات شهر" }),
    ],
  },
  goods: {
    icon: "Package", model: "baseGoods", title: "کالاها", orderBy: [{ code: "asc" }],
    list: ["code", "name", "category"], search: ["code", "name", "category"],
    fields: [
      f("code", "کد کالا", "text", { required: true, unique: true , group: "اطلاعات کالا" }),
      f("name", "نام کالا", "text", { required: true , group: "اطلاعات کالا" }),
      f("category", "دسته‌بندی کالا", undefined, { group: "اطلاعات کالا" }),
    ],
  },
  carriers: {
    icon: "Truck", model: "baseCarrier", where: officialCarrier, title: "باربری‌ها", orderBy: [{ code: "asc" }],
    list: ["code", "name", "cityName", "personId"], search: ["code", "cityName", "name"],
    fields: [
      f("code", "کد", "text", { required: true, unique: true , group: "مشخصات" }),
      f("cityName", "نام شهر", "text", { cityRef: true , group: "مشخصات" }),
      f("name", "نام باربری", "text", { required: true , group: "مشخصات" }),
      f("personId", "شخص مرتبط", "int", { personRef: true, group: "مشخصات" }),
      f("address", "آدرس", "longtext", { group: "تماس" }),
      f("phone", "تلفن", undefined, { group: "تماس" }),
    ],
  },
  customers: {
    icon: "Users", model: "baseCustomer", title: "مشتریان", orderBy: [{ code: "asc" }],
    list: ["code", "name"], search: ["code", "name", "mobile", "phone", "nationalId"],
    fields: [
      f("arrivalShowOutOfCity", "نمایش خارج شهر در وضعیت مقصد", "bool", { group: "وضعیت رسیدن به مقصد" }),
      f("arrivalShowWaiting", "نمایش معطلی در وضعیت مقصد", "bool", { group: "وضعیت رسیدن به مقصد" }),
      f("arrivalShowPickupTrip", "نمایش رفت و برگشت نیسان در وضعیت مقصد", "bool", { group: "وضعیت رسیدن به مقصد" }),
      f("code", "کد مشتری", "text", { required: true, unique: true , group: "مشخصات" }),
      f("name", "نام", "text", { required: true , group: "مشخصات" }),
      f("economicCode", "ش اقتصادی", undefined, { group: "مشخصات" }),
      f("nationalId", "ش ملی", undefined, { group: "مشخصات" }),
      f("address", "آدرس", "longtext", { group: "نشانی و تماس" }),
      f("postalCode", "کد پستی", undefined, { group: "نشانی و تماس" }),
      f("mobile", "موبایل", undefined, { group: "نشانی و تماس" }),
      f("phone", "تلفن", undefined, { group: "نشانی و تماس" }),
      f("supportPhones", "شماره‌های پشتیبانی", "longtext", { group: "نشانی و تماس" }),
      f("registrationContactPhone", "شماره تلفن امور ثبت", "text", { group: "امور ثبت" }),
      f("registrationContactName", "نام خانوادگی امور ثبت", "text", { group: "امور ثبت" }),
      f("registrationContactRole", "سمت امور ثبت", "text", { group: "امور ثبت" }),
      f("financeContactPhone", "شماره تلفن مالی", "text", { group: "مالی" }),
      f("financeContactName", "نام خانوادگی مالی", "text", { group: "مالی" }),
      f("financeContactRole", "سمت مالی", "text", { group: "مالی" }),
      f("supportContactPhone", "شماره تلفن پشتیبانی", "text", { group: "پشتیبانی" }),
      f("supportContactName", "نام خانوادگی پشتیبانی", "text", { group: "پشتیبانی" }),
      f("supportContactRole", "سمت پشتیبانی", "text", { group: "پشتیبانی" }),
      f("operationsContactPhone", "شماره تلفن اجرایی", "text", { group: "اجرایی" }),
      f("operationsContactName", "نام خانوادگی اجرایی", "text", { group: "اجرایی" }),
      f("operationsContactRole", "سمت اجرایی", "text", { group: "اجرایی" }),
      f("otherContactPhone", "شماره تلفن توضیحات سایر", "text", { group: "توضیحات سایر" }),
      f("otherContactName", "نام خانوادگی توضیحات سایر", "text", { group: "توضیحات سایر" }),
      f("otherContactRole", "سمت توضیحات سایر", "text", { group: "توضیحات سایر" }),
      f("notes", "توضیحات", "longtext", { group: "توضیحات سایر" }),
      f("vatPercent", "ارزش افزوده (درصد)", "float", { group: "مالی و بیمه" }),
      f("extraPerReceiver", "مبلغ اضافی دریافتی بابت هر گیرنده (ریال)", "float", { group: "مالی و بیمه", money: true }),
      f("insuranceNormal", "نرخ بیمه عادی به ازای هر ۱۰ میلیون ریال", "float", { group: "مالی و بیمه" }),
      f("insuranceGold", "نرخ بیمه طلایی به ازای هر ۱۰ میلیون ریال", "float", { group: "مالی و بیمه" }),
      f("defFreight", "پیش‌فرض: پیش‌کرایه / پس‌کرایه", "enum", { options: FREIGHT , group: "پیش‌فرض‌ها" }),
      f("defDelivery", "پیش‌فرض: تحویل در باربری / محل", "enum", { options: DELIVERY , group: "پیش‌فرض‌ها" }),
      f("defInsurance", "پیش‌فرض: بیمه عادی / طلایی", "enum", { options: INSURANCE , group: "پیش‌فرض‌ها" }),
    ],
  },
  unloadingWarehouses: {
    icon: "Warehouse", model: "unloadingWarehouse", title: "انبارهای تخلیه بار", existingRowsOnly: true,
    orderBy: [{ province: "asc" }, { city: "asc" }],
    list: ["province", "city", "personId", "defaultCarrierCode", "address"], search: ["province", "city", "address"],
    filters: [{ key: "province", label: "جستجو بر اساس استان" }],
    fields: [
      f("acceptsReturns", "برگشتی دارد", "bool", { group: "تخلیه بار" }),
      f("province", "استان", "text", { readOnly: true, group: "مشخصات انبار" }),
      f("city", "شهرستان", "text", { readOnly: true, group: "مشخصات انبار" }),
      f("personId", "شخص مرتبط", "int", { personRef: true, group: "مشخصات انبار" }),
      f("address", "نشانی دقیق", "longtext", { group: "نشانی و موقعیت" }),
      f("lat", "عرض جغرافیایی", "float", { min: -90, max: 90, group: "نشانی و موقعیت" }),
      f("lng", "طول جغرافیایی", "float", { min: -180, max: 180, group: "نشانی و موقعیت" }),
      ...unloadingProfileFields,
    ],
  },
  unloadings: {
    icon: "Warehouse", model: "baseUnloading", title: "مسیرهای تخلیه بار", orderBy: [{ id: "asc" }],
    list: ["originCarrier", "destCity", "unloadName", "defaultCarrierCode", "personId", "address", "phone"],
    search: ["originCarrier", "destCity", "unloadName", "unloadCarrierName", "phone"],
    fields: [
      f("defaultForCity", "تخلیه بار پیش‌فرض این شهر", "bool", { group: "اطلاعات اصلی" }),
      f("acceptsReturns", "برگشتی دارد", "bool", { group: "تخلیه بار" }),
      f("destCity", "شهر مقصد", "text", { required: true, cityRef: true, group: "اطلاعات اصلی" }),
      f("personId", "شخص مرتبط", "int", { personRef: true, group: "مشخصات" }),
      f("address", "آدرس / نشانی تخلیه بار", "longtext", { group: "اطلاعات اصلی" }),
      ...unloadingProfileFields.map((field) => ["originCarrier", "unloadName"].includes(field.key) ? { ...field, required: true } : field),
    ],
  },
  rates: {
    icon: "BadgeDollarSign", model: "baseFreightRate", title: "کرایه‌ها", orderBy: [{ id: "desc" }],
    list: ["fromDate", "toDate", "sender", "destCity", "goodsName", "goodsCategory", "freight", "postFreight"],
    search: ["sender", "destCity", "goodsName"],
    filters: [{ key: "sender", label: "جستجو بر اساس فرستنده" }, { key: "destCity", label: "جستجو بر اساس شهر" }],
    fields: [
      f("fromDate", "از تاریخ", "date", { group: "اطلاعات کرایه" }),
      f("toDate", "تا تاریخ", "date", { group: "اطلاعات کرایه" }),
      f("sender", "فرستنده", "text", { required: true, senderRef: true , group: "اطلاعات کرایه" }),
      f("destCity", "شهر مقصد", "text", { required: true, cityRef: true , group: "اطلاعات کرایه" }),
      f("goodsName", "نام کالا", "text", { required: true , group: "اطلاعات کرایه" }),
      f("goodsCategory", "دسته کالا", undefined, { group: "اطلاعات کرایه" }),
      f("freight", "مبلغ کرایه", "float", { group: "اطلاعات کرایه", money: true }),
      f("postFreight", "مبلغ پس کرایه", "float", { group: "اطلاعات کرایه", money: true }),
    ],
  },
  carrierContracts: {
    icon: "Truck", model: "baseCarrierContract", title: "قرارداد حمل کالا با باربری‌ها", orderBy: [{ id: "desc" }],
    list: ["carrier", "destCity", "goodsName", "freight"], search: ["carrier", "destCity", "goodsName"],
    filters: [{ key: "carrier", label: "جستجو بر اساس باربری" }, { key: "destCity", label: "جستجو بر اساس شهر" }],
    fields: [
      f("carrier", "باربری", "text", { required: true, group: "اطلاعات قرارداد" }),
      f("destCity", "شهر مقصد", "text", { required: true, cityRef: true, group: "اطلاعات قرارداد" }),
      f("goodsName", "نام کالا", "text", { required: true, group: "اطلاعات قرارداد" }),
      f("freight", "مبلغ کرایه", "float", { group: "اطلاعات قرارداد", money: true }),
    ],
  },
  cityContracts: {
    icon: "Users", model: "baseCityContract", title: "قرارداد کرایه با مشتریان - شهری", orderBy: [{ id: "desc" }],
    list: ["notes"], search: ["notes"],
    fields: [f("notes", "توضیحات", "longtext", { group: "اطلاعات قرارداد" })],
  },
  provinceContracts: {
    icon: "Users", model: "baseProvinceContract", title: "قرارداد کرایه با مشتریان - استانی", orderBy: [{ id: "desc" }],
    list: ["notes"], search: ["notes"],
    fields: [f("notes", "توضیحات", "longtext", { group: "اطلاعات قرارداد" })],
  },
  persons: {
    icon: "Users", model: "basePerson", title: "اشخاص", importKey: ["name", "mobile"], orderBy: [{ name: "asc" }],
    list: ["name", "role", "mobile", "cardNumber", "sheba"], search: ["name", "role", "mobile", "phone", "nationalId", "cardNumber", "accountNumber", "sheba"],
    fields: [
      f("name", "نام شخص / شرکت", "text", { required: true, group: "مشخصات" }),
      f("role", "نقش (فرستنده، راننده، باربری، ...)", "text", { group: "مشخصات" }),
      f("nationalId", "کد ملی / شناسه ملی", "text", { group: "مشخصات" }),
      f("mobile", "موبایل", "text", { group: "تماس" }),
      f("phone", "تلفن", "text", { group: "تماس" }),
      f("address", "آدرس", "longtext", { group: "تماس" }),
      f("bankName", "نام بانک", "text", { group: "حساب بانکی" }),
      f("cardHolder", "نام صاحب حساب", "text", { group: "حساب بانکی" }),
      f("cardNumber", "شماره کارت", "text", { group: "حساب بانکی" }),
      f("accountNumber", "شماره حساب", "text", { group: "حساب بانکی" }),
      f("sheba", "شماره شبا (IR...)", "text", { group: "حساب بانکی" }),
      f("notes", "توضیحات", "longtext", { group: "توضیحات" }),
    ],
  },
  pakshomaProducts: {
    icon: "Package", model: "pakshomaProduct", title: "محصولات پاکشوما", importKey: ["groupCode", "subGroupCode"], orderBy: [{ groupCode: "asc" }, { subGroupCode: "asc" }],
    list: ["subGroupCode", "subGroupTitle", "groupCode", "groupTitle"], search: ["groupTitle", "subGroupTitle"],
    fields: [
      f("groupCode", "کد گروه", "int", { required: true, group: "گروه محصول" }),
      f("groupTitle", "نام گروه", "text", { required: true, group: "گروه محصول" }),
      f("subGroupCode", "کد زیرگروه (کد محصول)", "int", { group: "زیرگروه محصول" }),
      f("subGroupTitle", "نام محصول (زیرگروه)", "text", { group: "زیرگروه محصول" }),
    ],
  },
  callReports: {
    icon: "Phone", hidden: true, model: "baseCallReport", importKey: [], title: "گزارشات تماس", orderBy: [{ id: "desc" }],
    list: ["callDate", "result", "receiverName", "phone", "trackingCode", "caller"], search: ["receiverName", "phone", "trackingCode", "caller", "note"],
    filters: [{ key: "result", label: "نتیجه تماس", options: CALL }],
    fields: [
      f("callDate", "تاریخ تماس", "date", { group: "اطلاعات تماس" }),
      f("result", "نتیجه تماس", "enum", { options: CALL, required: true, group: "اطلاعات تماس" }),
      f("receiverName", "نام طرف تماس", "text", { group: "اطلاعات تماس" }),
      f("phone", "شماره تماس", "text", { group: "اطلاعات تماس" }),
      f("trackingCode", "کد رهگیری", "text", { group: "اطلاعات تماس" }),
      f("caller", "ثبت‌کننده", "text", { group: "اطلاعات تماس" }),
      f("note", "توضیحات", "longtext", { group: "توضیحات" }),
    ],
  },
};

module.exports = { TABLES };
