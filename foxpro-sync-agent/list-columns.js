// فقط می‌خواند. ستون‌های جدول‌های گیرنده (FactorsGir / FactorsPool / FactorsInfo / FactorsRiz / Factors) را نشان می‌دهد
// و ستون‌هایی را که اسمشان شبیه «حواله» یا «تعداد مرسوله/بسته» است با ⭐ و چند مقدار نمونه مشخص می‌کند.
//   node list-columns.js
//   node list-columns.js --find 1006902     ← مقدار مشخصی (مثلاً یک کد مشتری یا کد محصول که می‌دانید) را در همه‌ی ستون‌ها پیدا می‌کند
require("dotenv").config({ override: true });
const sql = require("mssql");

const TABLES = ["FactorsGir", "FactorsPool", "FactorsInfo", "FactorsRiz", "Factors", "Moshtarian", "cities"];
const HAVALE_RE = /hav|hvl|حواله/i;
const COUNT_RE = /barg|brg|ret|ted|tdd|bast|mrsl|marsol|pak|count|cnt|qty|tool|toul|tedad|tel|phone|mobile|tell|addr|adr|shahr|city|ostan|arzesh|mablagh|price|fi|kol/i;

// حالت --flags: ستون‌هایی که فقط مقدارهای ۰/۱/۲ دارند و «۲» هم بینشان هست (کاندیدای پرچم «بار برگشتی»)،
// همراه تعداد هر مقدار. ۲ باید نسبت به ۱ کم باشد (بار برگشتی کم‌تر از عادی است).
async function findFlagColumns(pool, DB) {
  const targets = { g: "FactorsGir", i: "FactorsInfo", f: "Factors", p: "FactorsPool" };
  console.log("\nدر حال بررسی ستون‌های عددی/کوتاه برای پیدا کردن پرچم ۱/۲ ... (ممکن است کمی طول بکشد)");
  let found = 0;
  for (const [pre, table] of Object.entries(targets)) {
    const cols = (await pool.request().query(
      `SELECT COLUMN_NAME FROM ${DB}.INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '${table}'
         AND (DATA_TYPE IN ('tinyint','smallint','int','bigint','bit','decimal','numeric')
              OR (DATA_TYPE IN ('char','varchar','nchar','nvarchar') AND CHARACTER_MAXIMUM_LENGTH BETWEEN 1 AND 2))`
    )).recordset;
    for (const c of cols) {
      const safe = String(c.COLUMN_NAME).replace(/]/g, "]]");
      try {
        const r = (await pool.request().query(
          `SELECT TOP 6 LTRIM(RTRIM(CAST([${safe}] AS nvarchar(10)))) AS v, COUNT(*) AS n FROM ${DB}.dbo.${table}
             WHERE [${safe}] IS NOT NULL GROUP BY LTRIM(RTRIM(CAST([${safe}] AS nvarchar(10)))) ORDER BY 1`
        )).recordset;
        const vals = r.map((x) => x.v);
        if (vals.length >= 2 && vals.length <= 3 && vals.every((v) => ["0", "1", "2"].includes(v)) && vals.includes("2")) {
          found++;
          console.log(`⭐ ${pre}.${c.COLUMN_NAME}   →  ` + r.map((x) => `${x.v}: ${x.n}`).join("   |   "));
        }
      } catch (e) { /* ستون خوانده نشد؛ رد می‌شود */ }
    }
  }
  console.log(found ? "\nستونی که تعداد «۲»اش با تعداد بارهای برگشتی واقعی می‌خواند را در .env بنویسید:  RETURN_LOAD_COLUMN=g.اسم_ستون" : "\nستونی با مقدارهای ۰/۱/۲ پیدا نشد.");
}


// حالت --find <مقدار>: در همه‌ی ستون‌های جدول‌های اصلی دنبال این مقدار می‌گردد و «جدول.ستون» و تعداد ردیف را چاپ می‌کند.
// از روی همین خروجی اسم ستون را برای CUSTOMER_CODE_COLUMN / PRODUCT_CODE_COLUMN در .env بنویسید.
async function findValue(pool, DB, value) {
  const prefix = { FactorsGir: "g", FactorsPool: "p", FactorsInfo: "i", Factors: "f", FactorsRiz: "r", Moshtarian: "m", Kala: "k" };
  console.log(`\nدر حال جست‌وجوی «${value}» در همه‌ی ستون‌ها ... (ممکن است چند دقیقه طول بکشد)`);
  let found = 0;
  for (const table of Object.keys(prefix)) {
    const cols = (await pool.request().query(
      `SELECT COLUMN_NAME FROM ${DB}.INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '${table}'
         AND DATA_TYPE NOT IN ('text','ntext','image','binary','varbinary','xml','timestamp','geography','geometry')`
    )).recordset;
    for (const c of cols) {
      const safe = String(c.COLUMN_NAME).replace(/]/g, "]]");
      try {
        const r = await pool.request().input("v", sql.NVarChar(100), String(value))
          .query(`SELECT COUNT(*) AS n FROM ${DB}.dbo.${table} WHERE LTRIM(RTRIM(CAST([${safe}] AS nvarchar(100)))) = @v`);
        if (r.recordset[0].n > 0) {
          found++;
          console.log(`⭐ ${prefix[table]}.${c.COLUMN_NAME}   (${table})   →  ${r.recordset[0].n} ردیف`);
        }
      } catch (e) { /* ستون خوانده نشد؛ رد می‌شود */ }
    }
  }
  console.log(found
    ? "\nستونی را انتخاب کنید که معنایش «کد مشتری» (برای گیرنده: g/i/f/p/m) یا «کد محصول» (برای قلم: r/k) است و در .env بنویسید:\n  CUSTOMER_CODE_COLUMN=g.اسم_ستون\n  PRODUCT_CODE_COLUMN=r.اسم_ستون"
    : "\nاین مقدار در هیچ ستونی پیدا نشد (شاید داخل متن بلندتری است، یا در جدول دیگری).");
}

(async () => {
  const pool = await sql.connect({
    server: process.env.SQL_SERVER,
    port: Number(process.env.SQL_PORT) || 1433,
    database: process.env.SQL_DATABASE,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    options: { encrypt: process.env.SQL_ENCRYPT === "true", trustServerCertificate: true },
  });
  const DB = process.env.SQL_DATABASE;
  if (process.argv.includes("--find")) {
    const v = process.argv[process.argv.indexOf("--find") + 1];
    if (!v) { console.log("مقدار را بنویسید:  node list-columns.js --find 1006902"); process.exit(1); }
    await findValue(pool, DB, v);
    await pool.close();
    process.exit(0);
  }
  if (process.argv.includes("--flags")) {
    await findFlagColumns(pool, DB);
    await pool.close();
    process.exit(0);
  }
  const prefix = { FactorsGir: "g", FactorsPool: "p", FactorsInfo: "i", Factors: "f", FactorsRiz: "(اقلام)", Moshtarian: "m (فرستنده)", cities: "c (شهر)" };

  for (const table of TABLES) {
    const cols = (await pool.request().query(
      `SELECT COLUMN_NAME, DATA_TYPE FROM ${DB}.INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '${table}' ORDER BY ORDINAL_POSITION`
    )).recordset;
    console.log(`\n=== ${table}  (پیشوند در .env: ${prefix[table]}) — ${cols.length} ستون ===`);
    for (const c of cols) {
      const isHav = HAVALE_RE.test(c.COLUMN_NAME);
      const isCount = COUNT_RE.test(c.COLUMN_NAME);
      let sample = "";
      if (isHav || isCount) {
        try {
          const safe = String(c.COLUMN_NAME).replace(/]/g, "]]");
          const r = await pool.request().query(
            `SELECT DISTINCT TOP 4 CAST([${safe}] AS nvarchar(60)) AS v FROM ${DB}.dbo.${table} WHERE [${safe}] IS NOT NULL ORDER BY 1`
          );
          sample = "   نمونه: " + r.recordset.map((x) => x.v).join(" ، ");
        } catch (e) { sample = "   (نمونه خوانده نشد)"; }
      }
      console.log(`${isHav || isCount ? "⭐" : "  "} ${c.COLUMN_NAME}  [${c.DATA_TYPE}]${isHav ? "  ← شبیه حواله" : ""}${isCount ? "  ← شبیه تعداد/تلفن/آدرس/ارزش" : ""}${sample}`);
    }
  }
  console.log("\nبعد از پیدا کردن ستون «تعداد مرسوله» در .env بنویسید، مثلاً:  PARCEL_COUNT_COLUMN=g.TedadMarsoleh  (g=FactorsGir ، p=FactorsPool ، i=FactorsInfo ، f=Factors)");
  await pool.close();
  process.exit(0);
})().catch((e) => { console.error("خطا:", e.message); process.exit(1); });
