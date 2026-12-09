// این فایل با ساختار واقعی جدول‌های <PAKSHOMA_USER>_1405 کامل شده است:
//   Factors, FactorsGir, FactorsRiz, FactorsInfo, Moshtarian, Prices
// بقیه پروژه (index.js) را دست نزنید.
//
// روش کار: به‌جای ستون تاریخ، از FactorsGir.ID به‌عنوان یک مارکر افزایشی
// (auto-increment) استفاده می‌کنیم - یعنی فقط شرکت‌هایی که ID‌شان از
// آخرین رکورد sync‌شده بزرگ‌تر است خوانده می‌شوند. کاملاً read-only است؛
// هیچ‌چیزی داخل دیتابیس شما تغییر داده نمی‌شود.

const DATABASE = "<PAKSHOMA_USER>_1405";

// ---------------------------------------------------------------------
// ۱) کوئری سرفصل: هر ردیف = یک محموله (FactorsGir) به همراه اطلاعات
// فاکتور سرفصلش (Factors)، نام واقعی فرستنده/مشتری (Moshtarian)، نام
// واقعی شهر مقصد (cities) و تاریخ واقعی تحویل (FactorsInfo)
// ---------------------------------------------------------------------
// «شماره حواله» اگر در دیتابیس فاکس‌پرو ستون مشخصی دارد، اسم آن را در .env عامل بنویسید:
//   HAVALE_COLUMN=i.ShHavale        (i = FactorsInfo ، g = FactorsGir ، f = Factors)
// ستون به هر دو کوئری (ثبت اولیه و reconcile) اضافه و به‌عنوان havaleNumber مرسوله ذخیره
// می‌شود (و اگر برای آن شرکت «حواله = کد پیگیری» روشن باشد، کد رهگیری هم همین می‌شود).
// برای پیدا کردن ستون: node index.js --diagnose (ستون‌هایی که اسمشان شبیه حواله است را نشان می‌دهد).
const HAVALE_COLUMN = (() => {
  const v = (process.env.HAVALE_COLUMN || "").trim();
  if (!v) return null;
  if (!/^(g|i|f)\.[A-Za-z_][A-Za-z0-9_]*$/.test(v)) {
    console.error(`⚠️ HAVALE_COLUMN نامعتبر است ("${v}") - باید مثل i.ColumnName یا g.ColumnName باشد. نادیده گرفته شد.`);
    return null;
  }
  return v;
})();
const havaleHeaderSelect = HAVALE_COLUMN ? `,\n      ${HAVALE_COLUMN} AS HavaleNumber` : "";
const havaleReconcileSelect = HAVALE_COLUMN ? `\n      ${HAVALE_COLUMN} AS HavaleNumber,` : "";

// «تعداد مرسوله» (تعداد بسته/مرسوله‌ی خودِ گیرنده). اگر در فاکس‌پرو ستون مشخصی برایش هست، در .env بنویسید:
//   PARCEL_COUNT_COLUMN=g.اسم_ستون    (g = FactorsGir ، i = FactorsInfo ، f = Factors ، p = FactorsPool)
// وگرنه (مثل قبل) سرور «جمع تعداد اقلام» (FactorsRiz.Tedad) را نشان می‌دهد.
// برای پیدا کردن ستون: node list-columns.js
const PARCEL_COUNT_TABLES = { g: "FactorsGir", i: "FactorsInfo", f: "Factors", p: "FactorsPool" };
const PARCEL_COUNT_COLUMN = (() => {
  const v = (process.env.PARCEL_COUNT_COLUMN || "").trim();
  if (!v) return null;
  if (!/^(g|i|f|p)\.[A-Za-z_][A-Za-z0-9_]*$/.test(v)) {
    console.error(`⚠️ PARCEL_COUNT_COLUMN نامعتبر است ("${v}") - باید مثل g.ColumnName باشد (g/i/f/p). نادیده گرفته شد.`);
    return null;
  }
  return v;
})();
const PARCEL_COUNT_PREFIX = PARCEL_COUNT_COLUMN ? PARCEL_COUNT_COLUMN.split(".")[0] : null;
const PARCEL_COUNT_NAME = PARCEL_COUNT_COLUMN ? PARCEL_COUNT_COLUMN.split(".")[1] : null;
const PARCEL_COUNT_TABLE = PARCEL_COUNT_PREFIX ? PARCEL_COUNT_TABLES[PARCEL_COUNT_PREFIX] : null;
// g/i/f در کوئری سرفصل هستند؛ p (FactorsPool) از کوئری جداگانه‌ی pool می‌آید.
const parcelCountHeaderSelect = PARCEL_COUNT_COLUMN && PARCEL_COUNT_PREFIX !== "p" ? `,\n      ${PARCEL_COUNT_COLUMN} AS ParcelCount` : "";
const parcelCountPoolSelect = PARCEL_COUNT_PREFIX === "p" ? `, [${PARCEL_COUNT_NAME}] AS ParcelCount` : "";
const parcelCountReconcileSelect = PARCEL_COUNT_COLUMN
  ? `\n      ${PARCEL_COUNT_PREFIX === "p" ? `pl.[${PARCEL_COUNT_NAME}]` : PARCEL_COUNT_COLUMN} AS ParcelCount,`
  : "";
// مقدار خام ستون «تعداد مرسوله» برای یک گیرنده (header = ردیف سرفصل/reconcile، pool = ردیف FactorsPool).
function parcelCountRaw(header, pool) {
  if (!PARCEL_COUNT_COLUMN) return undefined;
  return PARCEL_COUNT_PREFIX === "p" ? (pool ? pool.ParcelCount : undefined) : header.ParcelCount;
}
// عدد معتبر (> 0) یا undefined (یعنی سرور مثل قبل از جمع اقلام می‌سازد).
function parcelCountOf(header, pool) {
  const raw = parcelCountRaw(header, pool);
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// ستون‌های اختیاری دیگر که اسمشان را در .env می‌نویسید (فرمت پیشوند.ستون):
//   RETURN_LOAD_COLUMN=g.اسم_ستون   ← «بار برگشتی» (پیش‌فرض g.BarBargashti): مقدار ۱ = برگشتی، هر مقدار دیگر (۰ و ...) = معمولی
//        (g = FactorsGir ، i = FactorsInfo ، f = Factors ، p = FactorsPool)
//   SENDER_PHONE_COLUMN=m.اسم_ستون  ← تلفن/موبایل «فرستنده» (m = Moshtarian ، f = Factors)؛ برای پیامک تحویل کامل
// برای پیدا کردن اسم ستون‌ها: node list-columns.js   و برای پرچم برگشتی: node list-columns.js --flags
const COLUMN_TABLES = { g: "FactorsGir", i: "FactorsInfo", f: "Factors", p: "FactorsPool", m: "Moshtarian" };
function columnSpec(envName, alias, prefixes, defaultValue = "") {
  const v = (process.env[envName] || defaultValue || "").trim();
  if (!v) return null;
  if (!new RegExp(`^(${prefixes.join("|")})\\.[A-Za-z_][A-Za-z0-9_]*$`).test(v)) {
    console.error(`⚠️ ${envName} نامعتبر است ("${v}") - باید مثل ${prefixes[0]}.ColumnName باشد (${prefixes.join("/")}). نادیده گرفته شد.`);
    return null;
  }
  const [prefix, name] = v.split(".");
  return {
    column: v, prefix, name, alias, table: COLUMN_TABLES[prefix],
    // g/i/f/m در کوئری سرفصل و reconcile هستند؛ p (FactorsPool) از کوئری جداگانه‌ی pool می‌آید.
    headerSelect: prefix === "p" ? "" : `,\n      ${v} AS ${alias}`,
    poolSelect: prefix === "p" ? `, [${name}] AS ${alias}` : "",
    reconcileSelect: `\n      ${prefix === "p" ? `pl.[${name}]` : v} AS ${alias},`,
    raw: (header, pool) => (prefix === "p" ? (pool ? pool[alias] : undefined) : header[alias]),
  };
}
// بار برگشتی: پیش‌فرض FactorsGir.BarBargashti (۰ = معمولی، ۱ = بار برگشتی). برای خاموش‌کردن: RETURN_LOAD_COLUMN=off
const RETURN_SPEC = /^(off|none|false)$/i.test((process.env.RETURN_LOAD_COLUMN || "").trim())
  ? null
  : columnSpec("RETURN_LOAD_COLUMN", "ReturnFlag", ["g", "i", "f", "p"], "g.BarBargashti");
// مقداری که «بار برگشتی» حساب می‌شود (پیش‌فرض ۱)
const RETURN_VALUE = Number(process.env.RETURN_LOAD_VALUE ?? 1);
const SENDER_PHONE_SPEC = columnSpec("SENDER_PHONE_COLUMN", "SenderPhone", ["m", "f"]);
//   CUSTOMER_CODE_COLUMN=g.اسم_ستون ← «کد مشتری» هر گیرنده (پیش‌فرض g.CodeGirSherkat؛ g/i/f/p/m مثل بالا)
// پیش‌فرض (طبق تایید کاربر): FactorsGir.CodeGirSherkat . برای خاموش‌کردن: CUSTOMER_CODE_COLUMN=off
const CUSTOMER_CODE_SPEC = /^(off|none|false)$/i.test((process.env.CUSTOMER_CODE_COLUMN || "").trim())
  ? null
  : columnSpec("CUSTOMER_CODE_COLUMN", "CustomerCode", ["g", "i", "f", "p", "m"], "g.CodeGirSherkat");
//   PRODUCT_CODE_COLUMN=r.اسم_ستون  ← «کد محصول» هر قلم کالا: r = FactorsRiz (اقلام) ، k = Kala (جدول کالا)
//   مقدار باید کد پاکشوما باشد (کد زیرگروه 5 رقمی مثل 10101 یا کد گروه 3 رقمی مثل 101)؛ در غیر این صورت سرور از روی نام کالا تطبیق می‌دهد.
const PRODUCT_CODE_SPEC = (() => {
  // پیش‌فرض (طبق تایید کاربر): FactorsRiz.CodeKalaSherkat . برای خاموش‌کردن: PRODUCT_CODE_COLUMN=off
  const v = (process.env.PRODUCT_CODE_COLUMN || "r.CodeKalaSherkat").trim();
  if (!v || /^(off|none|false)$/i.test(v)) return null;
  if (!/^(r|k)\.[A-Za-z_][A-Za-z0-9_]*$/.test(v)) {
    console.error(`⚠️ PRODUCT_CODE_COLUMN نامعتبر است ("${v}") - باید مثل r.ColumnName یا k.ColumnName باشد. نادیده گرفته شد.`);
    return null;
  }
  const [prefix, name] = v.split(".");
  return { column: v, prefix, name, table: prefix === "r" ? "FactorsRiz" : "Kala" };
})();
// ۱ = بار برگشتی؛ ۰ (یا هر چیز دیگر/خالی) = معمولی. ستون bit از mssql به‌صورت true/false می‌آید.
const isReturnValue = (raw) => {
  const n = typeof raw === "boolean" ? (raw ? 1 : 0) : Number(String(raw ?? "").trim());
  return n === RETURN_VALUE;
};
const returnFlagRaw = (header, pool) => (RETURN_SPEC ? RETURN_SPEC.raw(header, pool) : undefined);
const senderPhoneRaw = (header, pool) => (SENDER_PHONE_SPEC ? SENDER_PHONE_SPEC.raw(header, pool) : undefined);
const customerCodeRaw = (header, pool) => (CUSTOMER_CODE_SPEC ? CUSTOMER_CODE_SPEC.raw(header, pool) : undefined);
const extraHeaderSelect = (RETURN_SPEC ? RETURN_SPEC.headerSelect : "") + (SENDER_PHONE_SPEC ? SENDER_PHONE_SPEC.headerSelect : "") + (CUSTOMER_CODE_SPEC ? CUSTOMER_CODE_SPEC.headerSelect : "");
const extraPoolSelect = (RETURN_SPEC ? RETURN_SPEC.poolSelect : "") + (SENDER_PHONE_SPEC ? SENDER_PHONE_SPEC.poolSelect : "") + (CUSTOMER_CODE_SPEC ? CUSTOMER_CODE_SPEC.poolSelect : "");
const extraReconcileSelect = (RETURN_SPEC ? RETURN_SPEC.reconcileSelect : "") + (SENDER_PHONE_SPEC ? SENDER_PHONE_SPEC.reconcileSelect : "") + (CUSTOMER_CODE_SPEC ? CUSTOMER_CODE_SPEC.reconcileSelect : "");
// ستون‌های اختیاریِ تنظیم‌شده که باید واقعاً در دیتابیس باشند (قبل از هر sync چک می‌شود).
const REQUIRED_EXTRA_COLUMNS = [
  // هزینه‌های پس‌کرایه (TypeKerayeh = 2): بیمه و کرایه از این دو ستون FactorsPool خوانده می‌شود.
  { table: "FactorsPool", name: "BimehPasKerayeh" },
  { table: "FactorsPool", name: "HazinehPasKerayeh" },
  ...(PARCEL_COUNT_COLUMN ? [{ table: PARCEL_COUNT_TABLE, name: PARCEL_COUNT_NAME }] : []),
  ...(RETURN_SPEC ? [{ table: RETURN_SPEC.table, name: RETURN_SPEC.name }] : []),
  ...(SENDER_PHONE_SPEC ? [{ table: SENDER_PHONE_SPEC.table, name: SENDER_PHONE_SPEC.name }] : []),
  ...(CUSTOMER_CODE_SPEC ? [{ table: CUSTOMER_CODE_SPEC.table, name: CUSTOMER_CODE_SPEC.name }] : []),
  ...(PRODUCT_CODE_SPEC ? [{ table: PRODUCT_CODE_SPEC.table, name: PRODUCT_CODE_SPEC.name }] : []),
];

// نام ستون «شماره حواله» در جدول FactorsRiz (پیش‌فرض ShHavaleh). اگر اسم واقعی ستون در
// دیتابیس فرق دارد، در .env بنویسید: HAVALE_ITEM_COLUMN=اسم_واقعی  (برای پیدا کردن: node list-columns.js)
const HAVALE_ITEM_COLUMN = (() => {
  const v = (process.env.HAVALE_ITEM_COLUMN || "ShHavaleh").trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) {
    console.error(`⚠️ HAVALE_ITEM_COLUMN نامعتبر است ("${v}") - فقط حرف انگلیسی/عدد/_ ؛ از ShHavaleh استفاده شد.`);
    return "ShHavaleh";
  }
  return v;
})();

function headerQuery({ top, where }) {
  return `
    SELECT ${top ? `TOP ${top}` : ""}
      g.ID, g.Sal, g.Shomareh, g.ShResid, g.ShRsdBarbary, g.NameGir, g.Address, g.OutOfCity,
      g.Mobile, g.Phone, g.CdShahr, g.CdBarbary, g.TypeKerayeh, g.TypeTahvil,
      g.BimehType, g.IsIrad, g.Sharh,
      g.ZamanTahvil, -- زمان تحویل (موعود) - FactorsGir.ZamanTahvil
      f.ID AS FactorID, f.Tarikh, f.CdFrst, f.FactorUnique,
      m.Name AS CdFrstName,
      c.Name AS CityName,
      -- FactorsInfo (با Sal+Shomareh+ShResid به همین رسید وصل می‌شود): سه فلگ
      -- وضعیت که ۰ یعنی هنوز نشده و ۱ یعنی شده:
      --   IsSend     -> ارسال شده       (مرحله ۲)
      --   IsReceived -> رسید به مقصد    (مرحله ۳)
      --   IsTahvil   -> تحویل گیرنده    (مرحله ۴)
      i.IsSend, i.TarikhSend, i.IsReceived, i.TarikhReceived, i.IsTahvil, i.TarikhTahvil${havaleHeaderSelect}${parcelCountHeaderSelect}${extraHeaderSelect}
    FROM ${DATABASE}.dbo.FactorsGir g
    LEFT JOIN ${DATABASE}.dbo.Factors f
      ON f.Sal = g.Sal AND f.Shomareh = g.Shomareh
    LEFT JOIN ${DATABASE}.dbo.Moshtarian m
      ON m.Code = f.CdFrst
    LEFT JOIN ${DATABASE}.dbo.cities c
      ON c.Code = g.CdShahr
    LEFT JOIN ${DATABASE}.dbo.FactorsInfo i
      ON i.Sal = g.Sal AND i.Shomareh = g.Shomareh AND i.ShResid = g.ShResid
    WHERE ${where}
    ORDER BY g.ID ASC
  `;
}

// دور عادی: ۲۰۰ گیرنده‌ی بعد از آخرین مارکر.
function buildHeaderQuery() {
  return headerQuery({ top: 200, where: "g.ID > @lastId" });
}

// بازیابی گیرنده‌های جاافتاده: همان کوئری، برای مجموعه‌ای مشخص از FactorsGir.ID (پارامترها @id0، @id1، ...).
function buildHeaderByIdsQuery(ids) {
  return headerQuery({ where: `g.ID IN (${ids.map((_, i) => `@id${i}`).join(", ")})` });
}

// فقط شناسه‌ی همه‌ی ردیف‌های FactorsGir (سبک) - برای پیدا کردن ردیف‌هایی که هنوز sync نشده‌اند.
function buildGirIdsQuery() {
  return `SELECT g.ID FROM ${DATABASE}.dbo.FactorsGir g`;
}

// نام ستونی که به‌عنوان مارکر افزایشی استفاده می‌شود (باید در نتیجه‌ی
// buildHeaderQuery برگردد).
const LAST_SYNC_COLUMN = "ID";

// ---------------------------------------------------------------------
// ۲) کوئری اقلام: برای هر محموله، ردیف‌های FactorsRiz مربوطش + نام واقعی
// کالا (Kala) + مبلغ کرایه‌ی متناظر از جدول Prices (که به ریال ذخیره شده
// (Prices.Mablagh و کل سایت هر دو به ریال هستند - تبدیلی لازم نیست).
//
// Prices بر اساس (CodeErsal = کد فرستنده/مشتری، همان Moshtarian.Code) +
// کد کالا + شهر مقصد، و معتبر بودن در بازه‌ی تاریخ فاکتور مچ می‌شود.
// CodeShahr می‌تواند 0 باشد یعنی «همه‌ی شهرها» - اول دنبال یک قیمت
// مخصوصِ همین شهر می‌گردیم و اگر پیدا نشد، قیمت عمومی (شهر=0) را
// برمی‌داریم.
// ---------------------------------------------------------------------
function buildItemsQuery() {
  return `
    SELECT
      r.CdKala, r.CdZirKala, r.Tedad, r.FiVahed, r.Kol, r.KolBarbary, r.ArzeshYek,
      r.[${HAVALE_ITEM_COLUMN}] AS ShHavahel, -- شماره حواله (FactorsRiz؛ نام ستون از HAVALE_ITEM_COLUMN)
      k.Name AS KalaName,${PRODUCT_CODE_SPEC ? `\n      ${PRODUCT_CODE_SPEC.column} AS ProductCode, -- کد محصول (PRODUCT_CODE_COLUMN)` : ""}
      pr.Mablagh AS PriceMablaghRial
    FROM ${DATABASE}.dbo.FactorsRiz r
    LEFT JOIN ${DATABASE}.dbo.Kala k
      ON k.Code = r.CdKala
    OUTER APPLY (
      SELECT TOP 1 p.Mablagh
      FROM ${DATABASE}.dbo.Prices p
      WHERE p.CodeErsal = @codeErsal
        AND p.CodeKala = r.CdKala
        AND ISNULL(p.CodeZirKala, 0) = ISNULL(r.CdZirKala, 0)
        AND p.AzTarikh <= @tarikh AND p.TaTarikh >= @tarikh
        AND p.CodeShahr IN (@codeShahr, 0)
      ORDER BY CASE WHEN p.CodeShahr = @codeShahr THEN 0 ELSE 1 END
    ) pr
    WHERE r.Sal = @sal AND r.Shomareh = @shomareh AND r.ShResid = @shresid
  `;
}

// ارزش کل کالا (برای بیمه و نمایش) و مبلغ‌های دیگرِ «قیمت اصلی» - همه از
// همان یک ردیف رسمی ثبت‌شده در FactorsPool برای همین گیرنده (بر اساس
// Sal+Shomareh+ShResid). نگاشت ستون‌ها طبق تایید کاربر:
//   ArzeshKolKala      -> ارزش کل کالا (goodsValue)
//   KerayehAsli        -> خودِ کرایه (freightCost) - طبق تایید کاربر
//   EzafehKerayehAsli  -> اضافه کرایه (extraFreightCost)
//   EzafehKerayehKharej-> اضافه کرایه خارج از شهر (outOfCityExtraFreightCost)
//   Takhfifat          -> تخفیف (discount)
//   ArzeshAfzudeh      -> ارزش افزوده (vatCost)
//   HzBargiry          -> کرایه بارگیری (loadingCost)
//   HzShahri           -> کرایه شهری (declaredCityCost)
//   Bimeh              -> مبلغ بیمه‌ی همین گیرنده (insuranceCost) - مستقیم از فاکس‌پرو، بدون فرمول
//   ShResid            -> شماره رسید (receiptNumber) - همان که در header هم هست
function buildFactorsPoolQuery() {
  return `
    SELECT
      ArzeshKolKala, KerayehAsli, EzafehKerayehAsli, EzafehKerayehKharej, Takhfifat,
      ArzeshAfzudeh, HzBargiry, HzShahri, KharjShahri, Bimeh, BimehPasKerayeh, HazinehPasKerayeh, ShResid${parcelCountPoolSelect}${extraPoolSelect}
    FROM ${DATABASE}.dbo.FactorsPool
    WHERE Sal = @sal AND Shomareh = @shomareh AND ShResid = @shresid
  `;
}

// نوع بیمه (عادی/طلایی) از روی BimehType سرفصل - فقط برای نمایش نوعش.
// «مبلغ» بیمه دیگر محاسبه نمی‌شود: مستقیم از FactorsPool.Bimeh همان گیرنده
// (Sal+Shomareh+ShResid) خوانده می‌شود (نگاه کنید به mapReceiver).
function insuranceTypeFromHeader(header) {
  return Number(header.BimehType) === 2 ? "GOLDEN" : "NORMAL"; // TODO: مقدار دقیق BimehType را با نمونه‌داده تایید کنید
}

// تبدیل رقم‌های فارسی (۰-۹) به رقم‌های انگلیسی، چون فیلدهای تاریخ توی
// SQL Server با رقم فارسی ذخیره شده‌اند و JavaScript آن‌ها را نمی‌فهمد.
function persianDigitsToEnglish(str) {
  const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
  return String(str).replace(/[۰-۹]/g, (ch) => String(persianDigits.indexOf(ch)));
}

// تبدیل تاریخ شمسی (جلالی) به میلادی - الگوریتم استاندارد و شناخته‌شده.
function jalaliToGregorian(jy, jm, jd) {
  let gy;
  if (jy > 979) {
    gy = 1600;
    jy -= 979;
  } else {
    gy = 621;
  }
  let days = 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + 78 + jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const salA = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm;
  for (gm = 0; gm < 13; gm++) {
    const v = salA[gm];
    if (gd <= v) break;
    gd -= v;
  }
  return [gy, gm, gd];
}

// رشته‌ی تاریخ شمسی (مثل «۱۴۰۵/۰۱/۱۷» یا حتی «1405/1/17») را به رشته‌ی
// تاریخ میلادی ISO (قابل فهم برای Prisma/JavaScript) تبدیل می‌کند.
// اگر فرمت شناخته‌نشد یا خالی بود، undefined برمی‌گرداند تا کل فاکتور رد نشود.
// فلگ‌های FactorsInfo (IsSend/IsReceived/IsTahvil) بسته به نوع ستون در SQL Server
// و درایور می‌توانند به شکل‌های مختلف برگردند: true/false (bit)، ۰/۱ یا -۱
// (عدد؛ -۱ در بعضی تبدیل‌های VFP/Access یعنی «درست»)، رشته‌ی "1" یا "1 " با
// فاصله‌ی انتهایی (char(n))، "T"/"Y"، یا حتی Buffer. هر مقدارِ «غیر صفر / غیر
// خالی / غیر false» یعنی «شده».
function toBool(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) && v !== 0;
  if (typeof v === "bigint") return v !== 0n;
  if (Buffer.isBuffer(v)) return v.length > 0 && v.some((b) => b !== 0);
  const s = String(v).trim().toLowerCase();
  if (!s) return false;
  if (["0", "false", "f", "n", "no", "null", "نه", "خیر"].includes(s)) return false;
  const num = Number(s);
  if (Number.isFinite(num)) return num !== 0;
  return ["true", "t", "y", "yes", "بله", "آری"].includes(s);
}

// تاریخ‌های فاکس‌پرو/SQL Server به شکل‌های مختلف می‌آیند و قبلاً هر شکل
// ناشناخته بی‌صدا «بدون تاریخ» می‌شد. حالا این فرمت‌ها همه شناخته می‌شوند:
//   • شمسی با هر جداکننده و با ارقام فارسی/انگلیسی: ۱۴۰۵/۰۷/۱۲ ، 1405-7-12 ، 1405.07.12
//   • شمسی با سال دو رقمی (قدیمی فاکس‌پرو): 05/07/12  (سال ۱۴۰۵؛ ۷۰ به بالا = ۱۳xx)
//   • روز/ماه/سال با سال چهار رقمی: 12/07/1405
//   • فشرده بدون جداکننده: 14050712 یا 20261004
//   • میلادی ISO یا با ساعت: 2026-10-04 ، 2026-10-04T00:00:00.000Z ، 2026/10/04 10:30
//   • شیء Date (ستون date/datetime در SQL Server)
// سال ≥ ۱۷۰۰ میلادی و کمتر از آن شمسی حساب می‌شود. خروجی همیشه «YYYY-MM-DD»
// میلادی است، یا undefined اگر واقعاً قابل تشخیص نبود.
function twoDigitJalaliYear(yy) {
  return yy < 70 ? 1400 + yy : 1300 + yy;
}

function ymdToISO(y, m, d) {
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  let gy = y;
  let gm = m;
  let gd = d;
  if (y < 1700) [gy, gm, gd] = jalaliToGregorian(y, m, d); // شمسی
  return `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

function toISODate(value) {
  if (value === null || value === undefined || value === "") return undefined;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return ymdToISO(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }

  const text = persianDigitsToEnglish(String(value)).trim();
  if (!text) return undefined;

  // فشرده: YYYYMMDD
  let m = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return ymdToISO(Number(m[1]), Number(m[2]), Number(m[3]));

  // سه عدد با هر جداکننده‌ی غیرعددی
  m = text.match(/^(\d{1,4})\D+(\d{1,2})\D+(\d{1,4})/);
  if (!m) return undefined;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (m[1].length >= 3) return ymdToISO(a, b, c); // YYYY/MM/DD
  if (m[3].length >= 3) return ymdToISO(c, b, a); // DD/MM/YYYY
  return ymdToISO(twoDigitJalaliYear(a), b, c); // YY/MM/DD
}

// ---------------------------------------------------------------------
// ۳) نگاشت به بدنه‌ی درخواست POST /api/partner/shipments
// ---------------------------------------------------------------------
// TODO (بعداً دقیق‌تر می‌کنیم):
//   - TypeKerayeh / TypeTahvil -> عددی هستند؛ باید بفهمیم کدام عدد یعنی
//     چه (مثلاً ۱=پیش‌کرایه، ۲=پس‌کرایه)؛ فعلاً حدس منطقی زده شده.
// می‌خواند یک مقدار عددی از FactorsPool - برخلاف نسخه‌ی قبلی (`pool && Number(pool.X) || undefined`)،
// این تابع صفرهای واقعی را با «مقدار نداریم» اشتباه نمی‌گیرد: فقط وقتی
// خودِ pool موجود نباشد یا مقدار ستون واقعاً null/undefined باشد، undefined
// برمی‌گرداند - نه وقتی مقدار واقعی صفر است (مثلاً تخفیف صفر، یا اضافه‌کرایه
// صفر، که کاملاً معتبرند و نباید گم شوند).
function poolNum(pool, key) {
  if (!pool || pool[key] == null) return undefined;
  return Number(pool[key]);
}

// مثل poolNum ولی برای مقدارهایی که «فقط از فاکس‌پرو» می‌آیند: اگر ردیف یا
// ستون خالی بود، undefined نمی‌دهد بلکه null می‌دهد تا سرور مقدار قبلی را پاک کند.
function poolOrNull(pool, key) {
  const v = poolNum(pool, key);
  return v === undefined || Number.isNaN(v) ? null : v;
}

// جمع مبلغ کرایه از روی Prices برای اقلام این گیرنده. برخلاف نسخه‌ی قبلی
// (`freightFromPrices || undefined`)، دیگر صفر واقعی را به undefined تبدیل
// نمی‌کند - چون آن تبدیل، شکست خاموش match نشدنِ Prices را از دید پنهان
// می‌کرد (مقدار به‌جای نمایش «۰» و قابل بررسی بودن، کلاً محو می‌شد). فقط
// وقتی اصلاً هیچ قلمی وجود نداشته باشد، undefined برمی‌گردد.
function computeFreightCost(items) {
  if (!items.length) return undefined;
  return items.reduce((sum, it) => sum + (Number(it.PriceMablaghRial) || 0), 0);
}

// «محل تحویل» از ستون TypeTahvil جدول FactorsGir خوانده می‌شود (نه OutOfCity).
// کدام عدد یعنی چه، با متغیرهای .env عامل تنظیم می‌شود (لیست با ویرگول):
//   TAHVIL_AT_TERMINAL=1    (تحویل در باربری)    ← پیش‌فرض
//   TAHVIL_AT_ADDRESS=2     (تحویل در محل)      ← پیش‌فرض
// مقدار ناشناخته دست‌نخورده می‌ماند (undefined) تا چیز غلط نمایش داده نشود.
// برای دیدن مقدارهای واقعی ستون: node index.js --diagnose
const numberSet = (v, def) =>
  new Set(String(v ?? def).split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n)));
const TAHVIL_AT_ADDRESS = numberSet(process.env.TAHVIL_AT_ADDRESS, "2");
const TAHVIL_AT_TERMINAL = numberSet(process.env.TAHVIL_AT_TERMINAL, "1");

function deliveryMethodOf(header) {
  const t = Number(header.TypeTahvil);
  if (header.TypeTahvil === null || header.TypeTahvil === undefined || Number.isNaN(t)) return undefined;
  if (TAHVIL_AT_ADDRESS.has(t)) return "AT_ADDRESS";
  if (TAHVIL_AT_TERMINAL.has(t)) return "AT_TERMINAL";
  return undefined;
}

// تاریخ تحویل: اگر تحویل‌شده است (IsTahvil=1) اول TarikhTahvil؛ اگر آن خالی بود
// TarikhReceived (در بسیاری از داده‌های فاکس‌پرو تاریخ تحویل همان‌جا ثبت می‌شود).
function deliveryDateOf(header) {
  if (!toBool(header.IsTahvil)) return null;
  return toISODate(header.TarikhTahvil) ?? toISODate(header.TarikhReceived) ?? null;
}

// کرایه شهری: اول HzShahri؛ اگر خالی/صفر بود KharjShahri.
function cityCostOf(pool) {
  const hz = poolNum(pool, "HzShahri");
  const kh = poolNum(pool, "KharjShahri");
  if (hz !== undefined && !Number.isNaN(hz) && hz !== 0) return hz;
  if (kh !== undefined && !Number.isNaN(kh)) return kh;
  return hz !== undefined && !Number.isNaN(hz) ? hz : null;
}

function mapToShipment(header, items, goodsValue) {
  return {
    invoiceNumber: `${header.Sal}-${header.Shomareh}`,
    senderName: header.CdFrstName ? header.CdFrstName.trim() : `مشتری کد ${header.CdFrst}`,
    notes: header.Sharh || undefined,
    parcels: [
      {
        receiverName: header.NameGir,
        receiverPhone: header.Mobile || header.Phone,
        receiverCity: header.CityName ? header.CityName.trim() : (header.CdShahr ? `شهر کد ${header.CdShahr}` : undefined),
        receiverAddress: header.Address,
        items: items.map((it) => ({
          title: it.KalaName && it.KalaName.trim() ? it.KalaName.trim() : `کالا کد ${it.CdKala}`,
          quantity: it.Tedad,
        })),
        goodsValue: goodsValue || undefined,
        // Prices.Mablagh از قبل به ریال است و کل سایت هم حالا با ریال کار می‌کند - نیازی به تبدیل نیست.
        freightCost: computeFreightCost(items),
        insuranceType: insuranceTypeFromHeader(header),
        // TODO: مقدار دقیق TypeKerayeh را با نمونه‌داده بررسی و اصلاح کنید
        paymentMethod: Number(header.TypeKerayeh) === 2 ? "POSTPAID" : "PREPAID",
        // TODO: فعلاً دست‌نخورده مانده (طبق درخواست کاربر) - OutOfCity احتمالاً
        // فیلد درستی برای این تشخیص نیست؛ باید بعداً با TypeTahvil جایگزین شود.
        deliveryMethod: deliveryMethodOf(header),
        hasIssue: Boolean(header.IsIrad),
        isSend: toBool(header.IsSend),
        arrivedAtDestination: toBool(header.IsReceived),
        isTahvil: toBool(header.IsTahvil),
        dispatchDate: toISODate(header.TarikhSend),
        actualDeliveryDate: deliveryDateOf(header),
      },
    ],
  };
}

// نگاشت یک گیرنده‌ی تکی (header + items + pool آن) به شکلی که سرور توقع
// دارد - هم موقع ثبت اولیه (mapToShipmentGroup) و هم موقع sync آپدیت/حذف
// (reconcileOnce در index.js) از همین تابع استفاده می‌شود تا دو جا منطق
// تکراری/ناهماهنگ نشود. foxproRowId همیشه فرستاده می‌شود تا سرور بتواند
// بعداً همین گیرنده را دقیقاً پیدا کند (برای آپدیت/حذف).
// شماره حواله‌ی یک گیرنده از ستون FactorsRiz.ShHavahel (روی ردیف‌های اقلام) خوانده می‌شود.
// اگر چند قلم مقدار یکسان داشته باشند همان یک مقدار برمی‌گردد؛ اگر مقدارهای مختلف باشد،
// برای اینکه نتیجه بین دفعات پایدار بماند «کوچک‌ترین» (ترتیب الفبایی) انتخاب می‌شود.
// اگر هیچ قلمی حواله نداشت undefined (یعنی «چیزی نفرست، مقدار فعلی/دستی دست‌نخورده بماند»).
function havaleValuesOfItems(items) {
  return [...new Set((items || []).map((it) => (it.ShHavahel == null ? "" : String(it.ShHavahel).trim())).filter(Boolean))].sort();
}
function havaleFromItems(items) {
  return havaleValuesOfItems(items)[0];
}

// داده‌ی فاکس‌پرو: فیلدهای char با فاصله‌ی اضافه‌ی انتها پر می‌شوند و حروف عربی (ي ك ى) دارند.
// قبل از ارسال: حروف فارسی‌سازی، فاصله‌های اضافه حذف و trim. خالی -> undefined (یعنی «چیزی نفرست»).
function cleanText(v) {
  if (v === null || v === undefined) return undefined;
  const s = String(v).replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
  return s || undefined;
}

function mapReceiver(header, items, pool) {
  // TypeKerayeh: ۱ = پیش‌کرایه ، ۲ = پس‌کرایه
  const isCod = Number(header.TypeKerayeh) === 2;
  return {
    // orphan (بدون ردیف FactorsGir): شناسه ندارد؛ سرور شناسه‌ی مصنوعی می‌دهد.
    foxproRowId: header.ID !== null && header.ID !== undefined ? Number(header.ID) : undefined,
    orphan: header.__orphan ? true : undefined,
    // گیرنده‌ی بی‌نام (یا orphan) هیچ‌وقت نباید کل فاکتور را رد کند.
    receiverName: cleanText(header.NameGir) || `بدون نام (رسید ${header.ShResid})`,
    receiverPhone: cleanText(header.Mobile) || cleanText(header.Phone),
    receiverCity: cleanText(header.CityName) || (header.CdShahr ? `شهر کد ${header.CdShahr}` : undefined),
    receiverAddress: cleanText(header.Address),
    // ShResid هم به‌عنوان «شماره رسید» داخلی (کلید مشترک بین
    // FactorsGir/FactorsPool/FactorsRiz/FactorsInfo) استفاده می‌شود و هم -
    // طبق تایید کاربر - همون «کد رهگیری» است که موقع کلیک روی شماره بیجک
    // (توی جدول گیرنده‌ها) کپی و برای چک‌کردن به tracking.post.ir فرستاده
    // می‌شود.
    receiptNumber: header.ShResid || undefined,
    // تاریخ ارسال («خارج شدن از انبار»، مرحله ۲) - قبلاً اصلاً از فاکسپرو
    // خونده نمی‌شد (همیشه خالی می‌موند مگه دستی وارد می‌شد)، برای همین
    // تقریباً هیچ مرسوله‌ای به مرحله ۲ نمی‌رسید و رسید خروج از انبار هم
    // (که همین فیلد رو لازم داره) تقریباً همیشه خالی بود. حالا از
    // FactorsInfo.TarikhSend خونده می‌شه.
    dispatchDate: toISODate(header.TarikhSend),
    // شماره بیجک - طبق تایید کاربر، ستون جداگانه‌ی ShRsdBarbary است (نه
    // ShResid، آن‌طور که قبلاً اشتباهاً فکر می‌کردیم).
    // اگر ShRsdBarbary خالی باشد صریحاً null می‌شود تا شماره‌ی بیجک قدیمیِ
    // ساختگی (مثل BJ-...) باقی نماند؛ فقط شماره‌ی واقعی فاکس‌پرو نمایش داده می‌شود.
    bijakNumber: header.ShRsdBarbary && String(header.ShRsdBarbary).trim() ? String(header.ShRsdBarbary).trim() : null,
    // شماره حواله از ستون HAVALE_COLUMN (اگر در .env تنظیم شده باشد)؛ وگرنه ارسال نمی‌شود.
    // «تعداد مرسوله»: فقط اگر PARCEL_COUNT_COLUMN تنظیم و مقدار عددی > 0 باشد؛ وگرنه سرور از جمع اقلام می‌سازد.
    goodsQuantity: parcelCountOf(header, pool),
    // بار برگشتی (ستون RETURN_LOAD_COLUMN: ۲ = برگشتی). تنظیم نشده = چیزی نفرست.
    isReturnLoad: RETURN_SPEC ? isReturnValue(RETURN_SPEC.raw(header, pool)) : undefined,
    // اولویت: HAVALE_COLUMN در .env (اگر تنظیم شده)، وگرنه FactorsRiz.ShHavahel.
    havaleNumber: header.HavaleNumber !== undefined && header.HavaleNumber !== null && String(header.HavaleNumber).trim() ? String(header.HavaleNumber).trim() : havaleFromItems(items),
    // زمان تحویل (موعود): FactorsGir.ZamanTahvil. اگر خالی/ناشناخته بود undefined می‌شود تا
    // «موعود»ی که ادمین دستی ثبت کرده پاک نشود.
    promisedDeliveryDate: toISODate(header.ZamanTahvil),
    // کد مشتری (CUSTOMER_CODE_COLUMN): تنظیم نشده = ارسال نمی‌شود (مقدار دستی/قبلی دست نمی‌خورد).
    customerCode: CUSTOMER_CODE_SPEC ? (cleanText(CUSTOMER_CODE_SPEC.raw(header, pool)) ?? null) : undefined,
    items: items.map((it) => ({
      title: cleanText(it.KalaName) || `کالا کد ${it.CdKala}`,
      quantity: it.Tedad,
      // کد محصول هر قلم (PRODUCT_CODE_COLUMN)؛ تنظیم نشده = اصلاً کلید نمی‌آید.
      ...(PRODUCT_CODE_SPEC && it.ProductCode != null && String(it.ProductCode).trim() ? { productCode: String(it.ProductCode).trim() } : {}),
    })),
    // ارزش کل کالا: فقط FactorsPool.ArzeshKolKala (بدون جمع اقلام).
    goodsValue: poolOrNull(pool, "ArzeshKolKala"),
    // «خودِ کرایه»: قبلاً از جمع Prices.Mablagh هر قلم محاسبه می‌شد - چون
    // بعضی اقلام/مشتری/شهر توی جدول Prices قیمت تعریف‌شده نداشتند، این
    // محاسبه گاهی صفر/ناقص می‌شد (همان «خودِ کرایه گاهی خالی می‌مونه»).
    // حالا مستقیم مقدار نهایی KerayehAsli که خودِ فاکسپرو در FactorsPool
    // محاسبه/ذخیره کرده خوانده می‌شود - چون همان عدد قطعی/تسویه‌شده است.
    // اگر برای این رسید هنوز FactorsPool نداشته باشیم (pool=null)، به‌عنوان
    // fallback از همان محاسبه‌ی قدیمی (جمع Prices) استفاده می‌شود تا چیزی
    // به‌کل گم نشود - reconcile بعداً با مقدار قطعی جایگزینش می‌کند.
    // پیش‌کرایه: FactorsPool.KerayehAsli. پس‌کرایه: FactorsPool.HazinehPasKerayeh (اگر ردیف FactorsPool هنوز نیست، موقتاً
    // از محاسبه‌ی قدیمی؛ اگر ردیف هست و ستون خالی بود صریحاً null تا مقدار پیش‌کرایه جایش نماند).
    freightCost: isCod
      ? (pool ? (poolNum(pool, "HazinehPasKerayeh") ?? null) : computeFreightCost(items))
      : (poolNum(pool, "KerayehAsli") ?? computeFreightCost(items)),
    // این مقدارها مستقیماً و فقط از FactorsPool همین رسید (Sal+Shomareh+ShResid)
    // خوانده می‌شوند - نه فرمول و نه جمع اقلام. اگر ردیف FactorsPool هنوز
    // نباشد (pool=null) یا خود ستون خالی باشد، صریحاً null فرستاده می‌شود
    // (نه undefined) تا مقدارِ قدیمیِ محاسبه‌شده/دستی باقی نماند و فقط
    // عدد واقعی فاکس‌پرو نمایش داده شود. وقتی بعداً ردیف ساخته/تکمیل شود،
    // reconcile خودش دوباره می‌خواند و آپدیت می‌کند.
    //   KerayehAsli(کرایه) EzafehKerayehAsli EzafehKerayehKharej ArzeshAfzudeh
    //   HzBargiry HzShahri Takhfifat Bimeh ArzeshKolKala
    extraFreightCost: poolOrNull(pool, "EzafehKerayehAsli"),
    outOfCityExtraFreightCost: poolOrNull(pool, "EzafehKerayehKharej"),
    vatCost: poolOrNull(pool, "ArzeshAfzudeh"),
    loadingCost: poolOrNull(pool, "HzBargiry"),
    discount: poolOrNull(pool, "Takhfifat"),
    // خرج شهری اعلامیِ خودکار - «خرج شهری توافقی» (agreedCityCost) هنوز
    // دستی است و برای چاپ بیجک توسط ادمین وارد/اصلاح می‌شود.
    declaredCityCost: cityCostOf(pool),
    insuranceType: insuranceTypeFromHeader(header),
    // مبلغ بیمه: دقیقاً همان عددِ FactorsPool.Bimeh برای همین گیرنده. اگر
    // هنوز ردیف FactorsPool نداشته باشد یا Bimeh خالی باشد، صریحاً null
    // فرستاده می‌شود تا هیچ‌وقت مقدار قدیمیِ فرمولی (ارزش کالا ÷ ۱٬۰۰۰٬۰۰۰ × نرخ)
    // باقی نماند؛ سرور هم برای مرسوله‌های فاکس‌پرو دیگر فرمول را اجرا نمی‌کند.
    // پیش‌کرایه: FactorsPool.Bimeh ؛ پس‌کرایه: FactorsPool.BimehPasKerayeh
    insuranceCost: poolOrNull(pool, isCod ? "BimehPasKerayeh" : "Bimeh"),
    paymentMethod: isCod ? "POSTPAID" : "PREPAID",
    // TODO: فعلاً دست‌نخورده مانده (طبق درخواست کاربر) - OutOfCity احتمالاً
    // فیلد درستی برای این تشخیص نیست؛ باید بعداً با TypeTahvil جایگزین شود.
    deliveryMethod: deliveryMethodOf(header),
    hasIssue: Boolean(header.IsIrad),
    // چهار مرحله‌ی وضعیت مرسوله از روی سه فلگ جدول FactorsInfo (۰ = نشده،
    // ۱ = شده)، که با همان ShResid (+ Sal و Shomareh) این رسید پیدا می‌شود:
    //   IsSend     = 1 -> مرحله ۲ (ارسال شده)
    //   IsReceived = 1 -> مرحله ۳ (رسید به مقصد)
    //   IsTahvil   = 1 -> مرحله ۴ (تحویل گیرنده)
    // سرور مرحله را فقط از روی همین فلگ‌ها حساب می‌کند (server/src/utils/autoStage.js)؛
    // تاریخ‌ها فقط برای نمایش‌اند.
    isSend: toBool(header.IsSend),
    arrivedAtDestination: toBool(header.IsReceived),
    isTahvil: toBool(header.IsTahvil),
    // تاریخ تحویل فقط وقتی IsTahvil=1 است نمایش داده می‌شود؛ وگرنه صریحاً
    // null می‌شود تا تاریخ‌های اشتباهِ نگاشت قدیمی (که TarikhReceived را
    // «تاریخ تحویل» می‌گرفت) پاک شوند.
    actualDeliveryDate: deliveryDateOf(header),
    // نکته: قبلاً اینجا promisedDeliveryDate از TarikhReceived پر
    // می‌شد که اشتباه بود (TarikhReceived یک تاریخ واقعی است، نه موعود/
    // تخمینی) - فعلاً حذف شد؛ اگر لازم شد بعداً از منبع درستش اضافه
    // می‌شود. تا آن موقع «موعود تحویل» فقط دستی توسط ادمین قابل ثبت است.
  };
}

// یک فاکتور (Sal+Shomareh) می‌تواند چند گیرنده (چند ردیف FactorsGir)
// داشته باشد. این تابع همه‌ی گیرنده‌های یک فاکتور را با هم در قالب یک
// درخواست واحد (با آرایه‌ی receivers) می‌سازد - چون سرور با شماره فاکتور
// یکتا کار می‌کند و فرستادن هر گیرنده در یک درخواست جدا باعث می‌شد فقط
// گیرنده‌ی اول ثبت شود و بقیه به‌عنوان «تکراری» رد شوند.
// group: آرایه‌ای از { header, items, pool } که همه Sal+Shomareh یکسان دارند.
function mapToShipmentGroup(group) {
  const first = group[0].header;
  return {
    invoiceNumber: `${first.Sal}-${first.Shomareh}`,
    senderName: cleanText(first.CdFrstName) || `مشتری کد ${first.CdFrst}`,
    // تلفن فرستنده (SENDER_PHONE_COLUMN): برای پیامک «تحویل کامل» به فرستنده.
    senderPhone: SENDER_PHONE_SPEC ? cleanText(SENDER_PHONE_SPEC.raw(first, null)) : undefined,
    notes: cleanText(first.Sharh),
    // تاریخ ثبت فاکتور - طبق تایید کاربر از Factors.Tarikh (که همین الان
    // هم به‌عنوان f.Tarikh توی کوئری هست) خوانده می‌شود، نه تاریخ لحظه‌ی
    // sync. روی خودِ فاکتور می‌شود registeredAt و روی تک‌تک گیرنده‌هایش
    // هم همین مقدار createdAt («تاریخ ثبت گیرنده») می‌شود.
    registeredAt: toISODate(first.Tarikh),
    receivers: group.map(({ header, items, pool }) => mapReceiver(header, items, pool)),
  };
}

// ---------------------------------------------------------------------
// ۵) تشخیص «ویرایش‌شده / حذف‌شده» برای گیرنده‌هایی که قبلاً sync شده‌اند
// ---------------------------------------------------------------------
// چون FactorsGir ستون «آخرین تغییر» ندارد، راهی برای فهمیدن ویرایش جز
// خواندن دوره‌ای دوباره و مقایسه نیست. این کوئری برای یک دسته از ID‌های
// از قبل sync‌شده، یک «اثرانگشت» سبک (بدون نیاز به کوئری جدا برای هر
// ردیف) برمی‌گرداند تا فقط وقتی واقعاً چیزی عوض شده دوباره کل اطلاعات
// (اقلام و FactorsPool) خوانده شود.
//
// اگر یک ID توی نتیجه‌ی این کوئری نباشد یعنی آن ردیف توی VFP حذف شده.
function reconcileCore(fromSource, where) {
  return `
    SELECT
      g.ID, g.Sal, g.Shomareh, g.ShResid, g.ShRsdBarbary, g.NameGir, g.Address, g.OutOfCity,
      g.Mobile, g.Phone, g.CdShahr, g.TypeKerayeh, g.TypeTahvil, g.BimehType, g.IsIrad, g.Sharh, g.ZamanTahvil,
      f.Tarikh, f.CdFrst,
      m.Name AS CdFrstName,
      c.Name AS CityName,
      i.IsSend, i.TarikhSend, i.IsReceived, i.TarikhReceived, i.IsTahvil, i.TarikhTahvil,${havaleReconcileSelect}${parcelCountReconcileSelect}${extraReconcileSelect}
      pl.ArzeshKolKala, pl.KerayehAsli, pl.EzafehKerayehAsli, pl.EzafehKerayehKharej, pl.Takhfifat, pl.ArzeshAfzudeh, pl.HzBargiry, pl.HzShahri, pl.KharjShahri, pl.Bimeh, pl.BimehPasKerayeh, pl.HazinehPasKerayeh,
      riz.ItemCount, riz.ItemQtySum, riz.HavaleMin, riz.HavaleMax
    FROM ${fromSource}
    LEFT JOIN ${DATABASE}.dbo.Factors f
      ON f.Sal = g.Sal AND f.Shomareh = g.Shomareh
    LEFT JOIN ${DATABASE}.dbo.Moshtarian m
      ON m.Code = f.CdFrst
    LEFT JOIN ${DATABASE}.dbo.cities c
      ON c.Code = g.CdShahr
    LEFT JOIN ${DATABASE}.dbo.FactorsInfo i
      ON i.Sal = g.Sal AND i.Shomareh = g.Shomareh AND i.ShResid = g.ShResid
    LEFT JOIN ${DATABASE}.dbo.FactorsPool pl
      ON pl.Sal = g.Sal AND pl.Shomareh = g.Shomareh AND pl.ShResid = g.ShResid
    OUTER APPLY (
      SELECT COUNT(*) AS ItemCount, SUM(r.Tedad) AS ItemQtySum,
        MIN(NULLIF(LTRIM(RTRIM(CAST(r.[${HAVALE_ITEM_COLUMN}] AS nvarchar(100)))), '')) AS HavaleMin,
        MAX(NULLIF(LTRIM(RTRIM(CAST(r.[${HAVALE_ITEM_COLUMN}] AS nvarchar(100)))), '')) AS HavaleMax
      FROM ${DATABASE}.dbo.FactorsRiz r
      WHERE r.Sal = g.Sal AND r.Shomareh = g.Shomareh AND r.ShResid = g.ShResid
    ) riz
    WHERE ${where}
  `;
}

function buildReconcileQuery(ids) {
  const placeholders = ids.map((_, idx) => `@id${idx}`).join(", ");
  return reconcileCore(`${DATABASE}.dbo.FactorsGir g`, `g.ID IN (${placeholders})`);
}

// ---------------------------------------------------------------------
// گیرنده‌های «orphan»: رسیدی (Sal+Shomareh+ShResid) که در FactorsRiz یا FactorsPool یا FactorsInfo
// هست ولی ردیف FactorsGir ندارد (پس شناسه‌ی FactorsGir.ID و نام گیرنده ندارد). فقط وقتی فاکتورشان
// (Factors) وجود دارد و ShResid خالی/۰ نیست. همان ستون‌های reconcile برمی‌گردد (برای اثرانگشت سبک و
// ساخت گیرنده)؛ ستون‌های FactorsGir همه NULL هستند.
// ---------------------------------------------------------------------
function buildOrphanQuery() {
  const nulls = {
    ID: "bigint", ShRsdBarbary: "nvarchar(100)", NameGir: "nvarchar(300)", Address: "nvarchar(1000)", OutOfCity: "int",
    Mobile: "nvarchar(50)", Phone: "nvarchar(50)", CdShahr: "int", TypeKerayeh: "int", TypeTahvil: "int",
    BimehType: "int", IsIrad: "int", Sharh: "nvarchar(1000)", ZamanTahvil: "nvarchar(100)",
  };
  // ستون‌های g.* که در .env تنظیم شده‌اند (حواله/تعداد مرسوله) باید در جدول مجازیِ g هم باشند.
  if (HAVALE_COLUMN && HAVALE_COLUMN.startsWith("g.")) nulls[HAVALE_COLUMN.slice(2)] = "nvarchar(100)";
  if (PARCEL_COUNT_PREFIX === "g") nulls[PARCEL_COUNT_NAME] = "nvarchar(100)";
  if (RETURN_SPEC && RETURN_SPEC.prefix === "g") nulls[RETURN_SPEC.name] = "nvarchar(100)";
  const nullCols = Object.entries(nulls).map(([c, t]) => `CAST(NULL AS ${t}) AS ${c}`).join(",\n        ");
  const source = `(
      SELECT k.Sal, k.Shomareh, k.ShResid,
        ${nullCols}
      FROM (
        SELECT Sal, Shomareh, ShResid FROM ${DATABASE}.dbo.FactorsRiz
        UNION SELECT Sal, Shomareh, ShResid FROM ${DATABASE}.dbo.FactorsPool
        UNION SELECT Sal, Shomareh, ShResid FROM ${DATABASE}.dbo.FactorsInfo
      ) k
      WHERE k.Sal IS NOT NULL AND k.Shomareh IS NOT NULL AND k.ShResid IS NOT NULL
        AND LTRIM(RTRIM(CAST(k.ShResid AS nvarchar(50)))) NOT IN ('', '0')
        AND NOT EXISTS (
          SELECT 1 FROM ${DATABASE}.dbo.FactorsGir gg
          WHERE gg.Sal = k.Sal AND gg.Shomareh = k.Shomareh AND gg.ShResid = k.ShResid
        )
    ) g`;
  return reconcileCore(source, "f.Sal IS NOT NULL");
}

// آیا برای این رسید ردیف FactorsGir وجود دارد؟ (پارامترها @sal @shomareh @shresid)
function buildGirExistsQuery() {
  return `SELECT TOP 1 g.ID FROM ${DATABASE}.dbo.FactorsGir g WHERE g.Sal = @sal AND g.Shomareh = @shomareh AND g.ShResid = @shresid`;
}

// ممیزی یک فاکتور: چند گیرنده‌ی متمایز در هر یک از چهار جدول هست؟ (پارامترها @sal @shomareh)
function buildAuditInvoiceQuery() {
  const t = (name) => `SELECT '${name}' AS tbl, COUNT(DISTINCT ShResid) AS recipients, COUNT(*) AS rowsCount FROM ${DATABASE}.dbo.${name} WHERE Sal = @sal AND Shomareh = @shomareh`;
  return ["FactorsGir", "FactorsRiz", "FactorsPool", "FactorsInfo"].map(t).join("\n    UNION ALL ");
}

// پیشوند نسخه‌ی اثرانگشت. هر وقت فهرست ستون‌های اثرانگشت یا تفسیر آن‌ها
// عوض شود، این عدد را بالا ببرید: رکوردهای کش‌شده با پیشوند قدیمی یک‌بار
// خودکار با نگاشت جدید دوباره فرستاده می‌شوند (بدون ارسال پیامک - نگاه کنید
// به reconcileOnce در index.js).
const FINGERPRINT_PREFIX = `v13${PARCEL_COUNT_COLUMN ? "p" : ""}${RETURN_SPEC ? "r" : ""}${SENDER_PHONE_SPEC ? "s" : ""}${CUSTOMER_CODE_SPEC ? "c" : ""}${PRODUCT_CODE_SPEC ? "k" : ""}:`;

// اثرانگشت متنی ساده (بدون نیاز به هش) از همه‌ی مقادیری که اگر عوض شوند
// باید «ویرایش‌شده» در نظر گرفته شود.
function fingerprintReconcileRow(row) {
  return FINGERPRINT_PREFIX + [
    row.NameGir, row.Address, row.OutOfCity, row.Mobile, row.Phone, row.CdShahr, row.ShRsdBarbary,
    row.TypeKerayeh, row.TypeTahvil, row.BimehType, row.IsIrad, row.Sharh,
    row.Tarikh, row.CdFrst, row.CdFrstName, row.CityName, row.ZamanTahvil, row.HavaleMin, row.HavaleMax,
    row.IsSend, row.TarikhSend, row.IsReceived, row.TarikhReceived, row.IsTahvil, row.TarikhTahvil,
    row.ArzeshKolKala, row.KerayehAsli, row.EzafehKerayehAsli, row.EzafehKerayehKharej, row.Takhfifat,
    row.ArzeshAfzudeh, row.HzBargiry, row.HzShahri, row.KharjShahri, row.Bimeh, row.BimehPasKerayeh, row.HazinehPasKerayeh, row.ItemCount, row.ItemQtySum,
    ...(HAVALE_COLUMN ? [row.HavaleNumber] : []),
    ...(PARCEL_COUNT_COLUMN ? [row.ParcelCount] : []),
    ...(RETURN_SPEC ? [row.ReturnFlag] : []),
    ...(SENDER_PHONE_SPEC ? [row.SenderPhone] : []),
    ...(CUSTOMER_CODE_SPEC ? [row.CustomerCode] : []),
  ].map((v) => (v === null || v === undefined ? "" : String(v))).join("|");
}

module.exports = {
  toISODate, havaleValuesOfItems, HAVALE_ITEM_COLUMN, PARCEL_COUNT_COLUMN, PARCEL_COUNT_TABLE, PARCEL_COUNT_NAME, parcelCountRaw,
  REQUIRED_EXTRA_COLUMNS, returnFlagRaw, senderPhoneRaw, customerCodeRaw, isReturnValue,
  buildHeaderQuery, buildHeaderByIdsQuery, buildGirIdsQuery, buildOrphanQuery, buildGirExistsQuery, buildAuditInvoiceQuery,
  buildItemsQuery, buildFactorsPoolQuery, buildReconcileQuery,
  mapToShipment, mapToShipmentGroup, mapReceiver, fingerprintReconcileRow, FINGERPRINT_PREFIX, LAST_SYNC_COLUMN, toBool,
};

// ---------------------------------------------------------------------
// ۴) شناسه‌ی «شرکت» برای هر رکورد سرفصل
// ---------------------------------------------------------------------
// به‌جای نگهداری دستی نگاشت کد->کلید API (که با صدها مشتری غیرعملی
// است)، index.js خودش با استفاده از این دو مقدار به‌صورت خودکار شرکت
// متناظر را در پنل پیدا یا ایجاد می‌کند (از طریق
// POST /api/partner/companies/auto). فقط باید بگوییم کد و نام هر مشتری
// از کجای رکورد خوانده شود.
function companyIdentityForHeader(header) {
  if (header.CdFrst == null) return null;
  return {
    externalCode: String(header.CdFrst),
    name: cleanText(header.CdFrstName) || `مشتری کد ${header.CdFrst}`,
  };
}

module.exports.companyIdentityForHeader = companyIdentityForHeader;
