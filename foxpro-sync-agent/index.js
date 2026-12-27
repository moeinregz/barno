// override: مقدار فایل .env همیشه بر متغیرهای محیطی ویندوز (مثلاً یک SQL_SERVER قدیمی) اولویت دارد.
require("dotenv").config({ override: true });
const fs = require("fs");
const path = require("path");
const sql = require("mssql");
const axios = require("axios");
const cron = require("node-cron");
const {
  buildHeaderQuery, buildHeaderByIdsQuery, buildGirIdsQuery, buildOrphanQuery, buildGirExistsQuery, buildAuditInvoiceQuery,
  buildItemsQuery, buildFactorsPoolQuery, buildReconcileQuery, havaleValuesOfItems, HAVALE_ITEM_COLUMN, PARCEL_COUNT_COLUMN, PARCEL_COUNT_TABLE, PARCEL_COUNT_NAME, parcelCountRaw,
  REQUIRED_EXTRA_COLUMNS, returnFlagRaw, senderPhoneRaw, customerCodeRaw,
  mapToShipmentGroup, mapReceiver, fingerprintReconcileRow, FINGERPRINT_PREFIX, LAST_SYNC_COLUMN, companyIdentityForHeader, toBool, toISODate,
} = require("./config");

const STATE_FILE = path.join(__dirname, "state.json");
const COMPANY_CACHE_FILE = path.join(__dirname, "companies-cache.json");
const NEW_LOGINS_FILE = path.join(__dirname, "new-company-logins.csv");
// نگاشت ID(FactorsGir) -> { apiKey, fingerprint } برای همه‌ی گیرنده‌هایی
// که تا الان با موفقیت sync شده‌اند - پایه‌ی کار reconcileOnce برای
// تشخیص ویرایش/حذف در VFP. هرچه این فایل بزرگ‌تر شود یعنی رکوردهای
// بیشتری sync شده - حذف نمی‌شود مگر همان رکورد توی VFP هم حذف شده باشد.
const SYNCED_ROWS_FILE = path.join(__dirname, "synced-rows.json");
// گیرنده‌های «orphan» (فقط در FactorsRiz/Pool/Info، بدون ردیف FactorsGir): کلید `Sal|Shomareh|ShResid`
// -> { rowId (شناسه‌ی مصنوعی که سرور داده)، apiKey، fingerprint }.
const ORPHAN_ROWS_FILE = path.join(__dirname, "orphan-rows.json");
const ORPHAN_ENABLED = process.env.ORPHAN_SYNC !== "false"; // خاموش‌کردن: ORPHAN_SYNC=false
const ORPHAN_MAX_PER_RUN = Number(process.env.ORPHAN_MAX_PER_RUN) || 300;
// هر درخواست حداکثر این‌قدر گیرنده می‌فرستد (فاکتور ۱۵۰ گیرنده‌ای در چند درخواست؛ سرور جدید گیرنده‌های
// بعدی را به همان فاکتور اضافه می‌کند). مهلت هر درخواست هم بیشتر از قبل است چون سرور برای هر گیرنده‌ی
// جدید انبار تخلیه را پیدا می‌کند.
const SEND_CHUNK = Number(process.env.SEND_CHUNK) || 40;
const SEND_TIMEOUT_MS = Number(process.env.SEND_TIMEOUT_MS) || 120000;
// هر چند دقیقه یک‌بار «بازیابی گیرنده‌های جاافتاده + orphan» اجرا شود (علاوه بر اجرای اولِ برنامه).
const CATCHUP_EVERY_MINUTES = Number(process.env.CATCHUP_EVERY_MINUTES) || 10;
// بازیابی‌ها به‌طور پیش‌فرض بی‌پیامک‌اند (گیرنده‌ی دیررسیده نباید پیامک «ثبت فاکتور» بگیرد)؛ CATCHUP_SMS=true برای ارسال.
const CATCHUP_QUIET = process.env.CATCHUP_SMS !== "true";
// هر بار reconcileOnce حداکثر این‌تعداد ID را با هم توی یک کوئری IN(...) چک می‌کند.
const RECONCILE_BATCH_SIZE = 300;

const sqlConfig = {
  server: process.env.SQL_SERVER,
  port: Number(process.env.SQL_PORT) || 1433,
  database: process.env.SQL_DATABASE,
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  options: {
    encrypt: process.env.SQL_ENCRYPT === "true",
    trustServerCertificate: true,
  },
};

const apiClient = axios.create({
  baseURL: process.env.API_BASE_URL,
  timeout: 15000,
});

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { lastId: 0 };
  }
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

// نگاشت محلی externalCode -> apiKey، تا هر بار مجبور نباشیم دوباره از
// پنل بپرسیم که آیا این شرکت قبلاً ساخته شده یا نه.
function loadCompanyCache() {
  try {
    return JSON.parse(fs.readFileSync(COMPANY_CACHE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveCompanyCache(cache) {
  fs.writeFileSync(COMPANY_CACHE_FILE, JSON.stringify(cache, null, 2));
}

function loadSyncedRows() {
  try {
    return JSON.parse(fs.readFileSync(SYNCED_ROWS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveSyncedRows(rows) {
  fs.writeFileSync(SYNCED_ROWS_FILE, JSON.stringify(rows, null, 2));
}

function loadOrphanRows() {
  try {
    return JSON.parse(fs.readFileSync(ORPHAN_ROWS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveOrphanRows(rows) {
  fs.writeFileSync(ORPHAN_ROWS_FILE, JSON.stringify(rows, null, 2));
}

const recipientKey = (r) => `${String(r.Sal).trim()}|${String(r.Shomareh).trim()}|${String(r.ShResid).trim()}`;

// همون فیلدهایی که buildReconcileQuery برمی‌گرداند را از روی
// header+items+pool (که موقع ثبت اولیه در syncOnce از قبل در دست داریم)
// می‌سازد، تا اثرانگشت اولیه‌ی هر ردیف از همان لحظه‌ی ثبت با اثرانگشت
// دفعات بعدیِ reconcileOnce قابل مقایسه باشد.
function fingerprintFromInitialFetch(header, items, pool) {
  return fingerprintReconcileRow({
    NameGir: header.NameGir, Address: header.Address, OutOfCity: header.OutOfCity,
    Mobile: header.Mobile, Phone: header.Phone, CdShahr: header.CdShahr, ShRsdBarbary: header.ShRsdBarbary,
    TypeKerayeh: header.TypeKerayeh, TypeTahvil: header.TypeTahvil, BimehType: header.BimehType,
    IsIrad: header.IsIrad, Sharh: header.Sharh,
    Tarikh: header.Tarikh, CdFrst: header.CdFrst, CdFrstName: header.CdFrstName,
    CityName: header.CityName, ZamanTahvil: header.ZamanTahvil,
    HavaleMin: havaleValuesOfItems(items.map((it) => ({ ShHavahel: it.ShHavahel })))[0],
    HavaleMax: havaleValuesOfItems(items).slice(-1)[0],
    IsSend: header.IsSend, TarikhSend: header.TarikhSend,
    IsReceived: header.IsReceived, TarikhReceived: header.TarikhReceived,
    IsTahvil: header.IsTahvil, TarikhTahvil: header.TarikhTahvil,
    ArzeshKolKala: pool && pool.ArzeshKolKala, KerayehAsli: pool && pool.KerayehAsli,
    EzafehKerayehAsli: pool && pool.EzafehKerayehAsli,
    EzafehKerayehKharej: pool && pool.EzafehKerayehKharej, Takhfifat: pool && pool.Takhfifat,
    ArzeshAfzudeh: pool && pool.ArzeshAfzudeh, HzBargiry: pool && pool.HzBargiry, HzShahri: pool && pool.HzShahri,
    Bimeh: pool && pool.Bimeh, KharjShahri: pool && pool.KharjShahri,
    BimehPasKerayeh: pool && pool.BimehPasKerayeh, HazinehPasKerayeh: pool && pool.HazinehPasKerayeh,
    HavaleNumber: header.HavaleNumber,
    ParcelCount: parcelCountRaw(header, pool),
    ReturnFlag: returnFlagRaw(header, pool),
    SenderPhone: senderPhoneRaw(header, pool),
    CustomerCode: customerCodeRaw(header, pool),
    ItemCount: items.length, ItemQtySum: items.reduce((sum, it) => sum + (Number(it.Tedad) || 0), 0),
  });
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

// داده‌ی قدیمی FoxPro گاهی کاراکترهای غیرمجاز (کنترلی/سوروگیت خراب) توی
// فیلدهای متنی دارد که درایور SQL Server موقع ساخت پارامتر رد می‌کند
// («Invalid string»). این تابع چنین کاراکترهایی را قبل از ارسال حذف می‌کند.
function cleanSqlString(value) {
  if (value === null || value === undefined) return value;
  const str = String(value);
  // eslint-disable-next-line no-control-regex
  return str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[\uD800-\uDFFF]/g, "");
}

async function fetchItemsForHeader(pool, header) {
  const request = pool.request();
  request.input("sal", sql.NVarChar, cleanSqlString(header.Sal));
  request.input("shomareh", sql.NVarChar, cleanSqlString(header.Shomareh));
  request.input("shresid", sql.NVarChar, cleanSqlString(header.ShResid));
  // این پارامترها برای جوین با جدول Prices (پیدا کردن مبلغ کرایه) لازم‌اند.
  // CodeErsal طبق توضیح، همان کد فرستنده/مشتری (Moshtarian.Code) است.
  request.input("codeShahr", sql.NVarChar, cleanSqlString(header.CdShahr));
  request.input("codeErsal", sql.NVarChar, cleanSqlString(header.CdFrst));
  request.input("tarikh", sql.NVarChar, cleanSqlString(header.Tarikh));
  const result = await request.query(buildItemsQuery());
  return result.recordset || [];
}

// ردیف رسمی FactorsPool برای این گیرنده را می‌خواند: ارزش کل کالا +
// اضافه‌کرایه‌ها/ارزش‌افزوده/بارگیری/تخفیف/خرج‌شهری (به‌جای جمع دستی
// ستون‌های دیگر).
async function fetchPoolDataForHeader(pool, header) {
  const request = pool.request();
  request.input("sal", sql.NVarChar, cleanSqlString(header.Sal));
  request.input("shomareh", sql.NVarChar, cleanSqlString(header.Shomareh));
  request.input("shresid", sql.NVarChar, cleanSqlString(header.ShResid));
  const result = await request.query(buildFactorsPoolQuery());
  return (result.recordset || [])[0] || null;
}

// شرکت متناظر این رکورد را در پنل پیدا می‌کند یا (اگر اولین‌بار است)
// می‌سازد، و کلید API‌اش را برمی‌گرداند. نتیجه در فایل محلی کش می‌شود تا
// دفعات بعد نیازی به تماس مجدد نباشد.
async function resolveApiKey(companyCache, identity) {
  if (companyCache[identity.externalCode]) return companyCache[identity.externalCode];

  const { data } = await apiClient.post(
    "/api/partner/companies/auto",
    { externalCode: identity.externalCode, name: identity.name },
    { headers: { "X-Provision-Secret": process.env.SYNC_PROVISION_SECRET } }
  );

  companyCache[identity.externalCode] = data.apiKey;
  saveCompanyCache(companyCache);

  if (data.created && data.login) {
    const isNewFile = !fs.existsSync(NEW_LOGINS_FILE);
    const line = `${new Date().toISOString()},${identity.externalCode},"${identity.name}",${data.login.username},${data.login.password}\n`;
    if (isNewFile) fs.appendFileSync(NEW_LOGINS_FILE, "created_at,external_code,company_name,username,password\n");
    fs.appendFileSync(NEW_LOGINS_FILE, line);
    log(`🆕 شرکت جدید ساخته شد: «${identity.name}» - اطلاعات ورود در ${NEW_LOGINS_FILE} ذخیره شد.`);
  }

  return data.apiKey;
}

// قبل از هر sync مطمئن می‌شود دو ستونی که کوئری‌ها لازم دارند واقعاً وجود دارند. اگر نباشند
// کوئری‌ها خطا می‌دهند و (طبق منطق رد‌کردن داده‌ی خراب) همه‌ی فاکتورها بی‌صدا رد می‌شدند و
// مارکر جلو می‌رفت؛ پس در این حالت کلاً متوقف می‌شویم و چیزی را جلو نمی‌بریم.
async function assertRequiredColumns(pool) {
  const DB = process.env.SQL_DATABASE;
  const r = await pool.request().query(
    `SELECT TABLE_NAME, COLUMN_NAME FROM ${DB}.INFORMATION_SCHEMA.COLUMNS
     WHERE (TABLE_NAME = 'FactorsRiz' AND COLUMN_NAME = '${HAVALE_ITEM_COLUMN}') OR (TABLE_NAME = 'FactorsGir' AND COLUMN_NAME = 'ZamanTahvil')
        ${REQUIRED_EXTRA_COLUMNS.map((c) => `OR (TABLE_NAME = '${c.table}' AND COLUMN_NAME = '${c.name}')`).join(" ")}`
  );
  const have = new Set(r.recordset.map((x) => `${x.TABLE_NAME}.${x.COLUMN_NAME}`));
  const missing = [`FactorsRiz.${HAVALE_ITEM_COLUMN}`, "FactorsGir.ZamanTahvil", ...REQUIRED_EXTRA_COLUMNS.map((c) => `${c.table}.${c.name}`)].filter((c) => !have.has(c));
  if (missing.length) {
    throw new Error(`ستون‌های زیر در دیتابیس ${DB} پیدا نشدند: ${missing.join("، ")} - با «node list-columns.js» اسم واقعی ستون را پیدا کنید و در .env بنویسید: HAVALE_ITEM_COLUMN=اسم_واقعی`);
  }
}

// ارسال دسته‌ای از گیرنده‌های FactorsGir (headers) به پنل. گروه‌بندی بر اساس فاکتور (Sal+Shomareh)؛ هر
// فاکتور در تکه‌های SEND_CHUNK تایی فرستاده می‌شود (تکه‌ی اول فاکتور را می‌سازد و بقیه به همان فاکتور
// اضافه می‌شوند - سرور برای فاکتورِ موجودِ همین شرکت دیگر ۴۰۹ نمی‌دهد، گیرنده‌های جدید را اضافه می‌کند).
// state: فقط در دور عادی (مارکر lastId جلو می‌رود). quiet: بدون پیامک.
async function sendHeaderGroups(pool, headers, { state = null, quiet = false } = {}) {
  const companyCache = loadCompanyCache();
  const syncedRows = loadSyncedRows();
  const counts = { success: 0, skip: 0, fail: 0, added: 0 };

  const groups = new Map();
  const groupOrder = [];
  for (const header of headers) {
    const key = `${header.Sal}|${header.Shomareh}`;
    if (!groups.has(key)) {
      groups.set(key, []);
      groupOrder.push(key);
    }
    groups.get(key).push(header);
  }

  for (const key of groupOrder) {
    const groupHeaders = groups.get(key);
    const maxIdInGroup = Math.max(...groupHeaders.map((h) => h[LAST_SYNC_COLUMN]));
    const identity = companyIdentityForHeader(groupHeaders[0]);

    if (!identity) {
      log(`⚠️  فاکتور ${key} کد فرستنده ندارد - رد شد.`);
      if (state) state.lastId = maxIdInGroup;
      continue;
    }

    try {
      const apiKey = await resolveApiKey(companyCache, identity);
      for (const part of chunk(groupHeaders, SEND_CHUNK)) {
        const group = [];
        for (const header of part) {
          const items = await fetchItemsForHeader(pool, header);
          const poolData = await fetchPoolDataForHeader(pool, header);
          group.push({ header, items, pool: poolData });
        }
        const payload = mapToShipmentGroup(group);
        const { data } = await apiClient.post("/api/partner/shipments", payload, {
          headers: { "X-API-Key": apiKey, ...(quiet ? { "X-Skip-Notifications": "true" } : {}) },
          timeout: SEND_TIMEOUT_MS,
        });
        if (data?.merged) {
          counts.added += data.added || 0;
          if (data.failed?.length) log(`⚠️  فاکتور ${key}: ${data.failed.length} گیرنده در سرور ساخته نشد:`, JSON.stringify(data.failed).slice(0, 300));
          if (data.conflicts?.length) log(`⚠️  فاکتور ${key}: شناسه‌ی این گیرنده‌ها در فاکتور دیگری ثبت شده:`, data.conflicts.join(","));
        }

        // هر گیرنده را با apiKey همین شرکت + اثرانگشت فعلی‌اش توی کش synced-rows ذخیره می‌کنیم تا
        // reconcileOnce بعداً بتواند ویرایش/حذف این ردیف را در VFP تشخیص بدهد.
        const acknowledged=new Set((data?.parcels||[]).map(r=>String(r.foxproRowId)));
        const orphanRows = loadOrphanRows();
        let orphanDirty = false;
        for (const { header, items, pool: poolData } of group) {
          if(!acknowledged.has(String(header.ID)))continue;
          syncedRows[String(header.ID)] = { apiKey, fingerprint: fingerprintFromInitialFetch(header, items, poolData) };
          // اگر همین رسید قبلاً به‌صورت orphan ثبت شده بود، سرور آن را «تصاحب» کرده؛ ورودی orphan حذف می‌شود.
          const k = recipientKey(header);
          if (orphanRows[k]) { delete orphanRows[k]; orphanDirty = true; }
        }
        saveSyncedRows(syncedRows);
        if (orphanDirty) saveOrphanRows(orphanRows);
      }
      counts.success++;
    } catch (err) {
      if (err.response?.status === 409) {
        // سرور قدیمی (بدون قابلیت افزودن به فاکتور موجود) یا فاکتور شرکت دیگر.
        counts.skip++;
        log(`⚠️  فاکتور ${key} قبلاً ثبت شده و سرور افزودن گیرنده به آن را نپذیرفت (۴۰۹). اگر سرور را هنوز آپدیت نکرده‌اید، آپدیت کنید.`);
      } else if (err.code === "EPARAM" || err.code === "EREQUEST") {
        // خطای داده‌ی خراب سمت SQL - مشکل دائمی همین فاکتور است؛ فقط همین یکی رد می‌شود. (در بازیابی هر
        // دوره دوباره تلاش می‌شود.)
        counts.skip++;
        log("⚠️  فاکتور (", key, ") به‌خاطر داده‌ی نامعتبر رد شد و ادامه یافت:", err.message);
      } else {
        counts.fail++;
        log("⚠️  ارسال فاکتور", key, "ناموفق بود:", err.response?.data?.error || err.message);
        // این فاکتور را sync نشده در نظر می‌گیریم و متوقف می‌شویم تا مارکر جلوتر از این نرود و دور بعد
        // دوباره تلاش شود.
        break;
      }
    }

    if (state) state.lastId = maxIdInGroup;
  }
  return counts;
}

// An explicit admin reset invalidates local acknowledgments. Reimport old rows silently.
async function refreshRevision(){
  if(!process.env.SYNC_PROVISION_SECRET)return;
  const {data}=await apiClient.get("/api/partner/sync-revision",{headers:{"X-Provision-Secret":process.env.SYNC_PROVISION_SECRET}});
  const state=loadState();
  if(!state.checkedReceiptsV1&&!data?.shipmentRevision){
    const rows=loadSyncedRows();
    for(const ids of chunk(Object.keys(rows).map(Number),500)){
      const answer=await apiClient.post("/api/partner/sync-present",{ids},{headers:{"X-Provision-Secret":process.env.SYNC_PROVISION_SECRET}});
      if(!Array.isArray(answer.data?.ids))throw Error("Invalid receipt check");
      const present=new Set(answer.data.ids);
      for(const id of ids)if(!present.has(id))delete rows[String(id)];
    }
    saveSyncedRows(rows);
    state.checkedReceiptsV1=true;
    saveState(state);
  }
  if(!data?.syncRevision||state.syncRevision===data.syncRevision)return;
  saveCompanyCache({});
  if(data.shipmentRevision&&state.shipmentRevision!==data.shipmentRevision){
    if(state.rebuilding!==data.shipmentRevision){
      saveSyncedRows({});
      saveOrphanRows({});
      state.rebuilding=data.shipmentRevision;
      saveState(state);
    }
    if(!await catchUpOnce({quiet:true,all:true}))return false;
    delete state.rebuilding;
    state.shipmentRevision=data.shipmentRevision;
    state.lastId=loadState().lastId;
  }
  state.syncRevision=data.syncRevision;
  saveState(state);
}
async function syncOnce() {
  try{if(await refreshRevision()===false)return}catch(e){log("بررسی درخواست بازیابی انجام نشد",e.message);if(loadState().rebuilding)return}
  const state = loadState();
  log(`شروع sync (آخرین ID قبلی: ${state.lastId ?? 0}) - SQL: ${sqlConfig.server}:${sqlConfig.port}/${sqlConfig.database} - ستون حواله: FactorsRiz.${HAVALE_ITEM_COLUMN}`);

  let pool;
  try {
    pool = await sql.connect(sqlConfig);
  } catch (err) {
    log("❌ اتصال به SQL Server ناموفق بود:", err.message);
    return;
  }

  try {
    await assertRequiredColumns(pool);
    const headerRequest = pool.request();
    headerRequest.input("lastId", sql.BigInt, state.lastId || 0);
    const headerResult = await headerRequest.query(buildHeaderQuery());
    const headers = headerResult.recordset || [];

    if (headers.length === 0) {
      log("محموله‌ی جدیدی برای sync وجود نداشت.");
      return;
    }

    log(`${headers.length} محموله‌ی جدید پیدا شد. در حال ارسال به پنل...`);
    const c = await sendHeaderGroups(pool, headers, { state });
    saveState(state);
    log(`پایان sync -> موفق: ${c.success} فاکتور (گیرنده‌ی تازه‌اضافه‌شده به فاکتورهای موجود: ${c.added}) | رد شده: ${c.skip} | ناموفق: ${c.fail}`);
  } catch (err) {
    log("❌ خطا در حین sync:", err.message);
  } finally {
    await pool.close();
  }
}

// ---------------------------------------------------------------------
// بازیابی گیرنده‌های جاافتاده («هر جدولی گیرنده داشت بیاید»):
//   ۱) ردیف‌های FactorsGir که مارکر از رویشان رد شده ولی هیچ‌وقت با موفقیت ثبت نشده‌اند (مثلاً به‌خاطر
//      ۴۰۹ قدیمی، قطع شبکه یا داده‌ی خراب موقت). فقط تا lastId؛ بعدی‌ها را دور عادی می‌فرستد تا پیامک
//      «ثبت فاکتور» برایشان برود.
//   ۲) رسیدهایی که فقط در FactorsRiz/FactorsPool/FactorsInfo هستند و ردیف FactorsGir ندارند (orphan).
// ---------------------------------------------------------------------
async function syncOrphans(pool, { quiet = true } = {}) {
  const counts = { created: 0, updated: 0, deleted: 0, failed: 0 };
  if (!ORPHAN_ENABLED) return counts;

  let rows;
  try {
    rows = (await pool.request().query(buildOrphanQuery())).recordset || [];
  } catch (err) {
    log("⚠️  خواندن گیرنده‌های بدون ردیف FactorsGir ناموفق بود (بدون آن ادامه می‌دهیم):", err.message);
    return counts;
  }

  const orphanRows = loadOrphanRows();
  const companyCache = loadCompanyCache();
  const current = new Set();
  const fresh = [];
  const changed = [];
  for (const row of rows) {
    row.__orphan = true;
    const key = recipientKey(row);
    current.add(key);
    const fp = fingerprintReconcileRow(row);
    const cached = orphanRows[key];
    if (!cached) fresh.push({ row, key, fp });
    else if (cached.fingerprint !== fp) changed.push({ row, key, fp, cached });
  }
  log(`گیرنده‌ی بدون ردیف FactorsGir: ${rows.length} (تازه: ${fresh.length} | تغییرکرده: ${changed.length})`);

  const quietHeaders = quiet ? { "X-Skip-Notifications": "true" } : {};
  let budget = ORPHAN_MAX_PER_RUN;

  // --- تازه‌ها: ثبت/افزودن به فاکتور (سرور شناسه‌ی مصنوعی می‌دهد و در پاسخ برمی‌گرداند)
  const byInvoice = new Map();
  for (const it of fresh.slice(0, budget)) {
    const k = `${it.row.Sal}|${it.row.Shomareh}`;
    if (!byInvoice.has(k)) byInvoice.set(k, []);
    byInvoice.get(k).push(it);
  }
  budget -= Math.min(budget, fresh.length);
  for (const [invKey, list] of byInvoice) {
    const identity = companyIdentityForHeader(list[0].row);
    if (!identity) continue;
    try {
      const apiKey = await resolveApiKey(companyCache, identity);
      for (const part of chunk(list, SEND_CHUNK)) {
        const group = [];
        for (const it of part) group.push({ header: it.row, items: await fetchItemsForHeader(pool, it.row), pool: await fetchPoolDataForHeader(pool, it.row) });
        const { data } = await apiClient.post("/api/partner/shipments", mapToShipmentGroup(group), {
          headers: { "X-API-Key": apiKey, ...quietHeaders },
          timeout: SEND_TIMEOUT_MS,
        });
        const byReceipt = new Map((data.parcels || []).map((p) => [String(p.receiptNumber ?? "").trim(), p]));
        for (const it of part) {
          const p = byReceipt.get(String(it.row.ShResid).trim());
          if (p && p.foxproRowId) {
            orphanRows[it.key] = { rowId: p.foxproRowId, apiKey, fingerprint: it.fp };
            counts.created++;
          } else counts.failed++;
        }
        saveOrphanRows(orphanRows);
      }
    } catch (err) {
      counts.failed += list.length;
      log(`⚠️  ثبت گیرنده‌های بدون FactorsGir فاکتور ${invKey} ناموفق بود:`, err.response?.data?.error || err.message);
    }
  }

  // --- تغییرکرده‌ها: آپدیت با همان شناسه‌ی مصنوعی
  const updates = new Map();
  for (const it of changed.slice(0, Math.max(0, budget))) {
    try {
      const receiver = mapReceiver(it.row, await fetchItemsForHeader(pool, it.row), await fetchPoolDataForHeader(pool, it.row));
      receiver.foxproRowId = it.cached.rowId;
      delete receiver.orphan;
      const k = `${it.cached.apiKey}::${it.row.Sal}-${it.row.Shomareh}`;
      if (!updates.has(k)) updates.set(k, { apiKey: it.cached.apiKey, invoiceNumber: `${it.row.Sal}-${it.row.Shomareh}`, receivers: [], items: [] });
      updates.get(k).receivers.push(receiver);
      updates.get(k).items.push(it);
    } catch (err) {
      counts.failed++;
      log(`⚠️  خواندن اطلاعات گیرنده‌ی ${it.key} ناموفق بود:`, err.message);
    }
  }
  for (const u of updates.values()) {
    try {
      await apiClient.patch("/api/partner/shipments/sync", { invoiceNumber: u.invoiceNumber, receivers: u.receivers }, { headers: { "X-API-Key": u.apiKey, ...quietHeaders }, timeout: SEND_TIMEOUT_MS });
      for (const it of u.items) { orphanRows[it.key].fingerprint = it.fp; counts.updated++; }
      saveOrphanRows(orphanRows);
    } catch (err) {
      counts.failed += u.items.length;
      log(`⚠️  آپدیت گیرنده‌های بدون FactorsGir فاکتور ${u.invoiceNumber} ناموفق بود:`, err.response?.data?.error || err.message);
    }
  }

  // --- حذف‌شده‌ها: دیگر در هیچ جدولی نیستند و ردیف FactorsGir هم ندارند (اگر دارند یعنی سرور باید آن را
  //     «تصاحب» کند؛ دور عادی/بازیابی این کار را می‌کند، پس دست‌نخورده می‌ماند)
  for (const key of Object.keys(orphanRows).filter((k) => !current.has(k))) {
    const [sal, shomareh, shresid] = key.split("|");
    try {
      const rq = pool.request();
      rq.input("sal", sql.NVarChar, cleanSqlString(sal));
      rq.input("shomareh", sql.NVarChar, cleanSqlString(shomareh));
      rq.input("shresid", sql.NVarChar, cleanSqlString(shresid));
      const hasGir = ((await rq.query(buildGirExistsQuery())).recordset || []).length > 0;
      if (hasGir) continue;
      const entry = orphanRows[key];
      await apiClient.delete("/api/partner/shipments/sync", { headers: { "X-API-Key": entry.apiKey }, data: { foxproRowIds: [entry.rowId] } });
      delete orphanRows[key];
      counts.deleted++;
    } catch (err) {
      log(`⚠️  حذف گیرنده‌ی ${key} ناموفق بود:`, err.response?.data?.error || err.message);
    }
  }
  saveOrphanRows(orphanRows);
  return counts;
}

// all=true (فقط با --backfill --all): همه‌ی ردیف‌های FactorsGir که در کش نیستند فرستاده می‌شوند، نه فقط تا مارکر؛
// و در پایانِ موفق، مارکر روی بزرگ‌ترین ID می‌رود تا دور عادی دوباره همان‌ها را نفرستد.
async function catchUpOnce({ quiet = CATCHUP_QUIET, all = false } = {}) {
  const state = loadState();
  log(`شروع بازیابی گیرنده‌های جاافتاده${quiet ? " (بی‌پیامک)" : ""}${all ? " - حالت کامل (--all)" : ""}...`);
  let pool;
  try {
    pool = await sql.connect(sqlConfig);
    await assertRequiredColumns(pool);
  } catch (err) {
    log("❌ اتصال/بررسی دیتابیس برای بازیابی ناموفق بود:", err.message);
    if (pool) await pool.close().catch(() => {});
    return;
  }
  try {
    const syncedRows = loadSyncedRows();
    const lastId = Number(state.lastId) || 0;
    const allIds = ((await pool.request().query(buildGirIdsQuery())).recordset || []).map((r) => Number(r.ID));
    const missing = allIds.filter((id) => (all || id <= lastId) && !syncedRows[String(id)]);
    log(`FactorsGir: ${allIds.length} ردیف | هنوز sync‌نشده (تا مارکر): ${missing.length}`);

    let added = 0;
    let failed = false;
    let done = 0;
    for (const batch of chunk(missing, 200)) {
      const rq = pool.request();
      batch.forEach((id, idx) => rq.input(`id${idx}`, sql.BigInt, id));
      const headers = (await rq.query(buildHeaderByIdsQuery(batch))).recordset || [];
      if (headers.length === 0) continue;
      const c = await sendHeaderGroups(pool, headers, { quiet });
      added += c.added;
      done += batch.length;
      if (all) log(`  پیشرفت: ${done} از ${missing.length}`);
      if (c.fail) { failed = true; log("⚠️  بازیابی به‌خاطر خطا متوقف شد؛ دور بعد ادامه می‌یابد."); break; }
    }
    if (all && !failed && allIds.length) {
      const st = loadState();
      st.lastId = allIds.reduce((max,id)=>Math.max(max,id),Number(st.lastId)||0);
      saveState(st);
      log(`مارکر روی ${st.lastId} رفت (دور عادی از اینجا به بعد را می‌فرستد).`);
    }

    const o = await syncOrphans(pool, { quiet });
    log(`پایان بازیابی -> گیرنده‌ی تازه‌اضافه‌شده به فاکتورهای موجود: ${added} | بدون FactorsGir ← ثبت: ${o.created}، آپدیت: ${o.updated}، حذف: ${o.deleted}، ناموفق: ${o.failed}`);
    return !failed&&!o.failed;
  } catch (err) {
    log("❌ خطا در حین بازیابی:", err.message);
  } finally {
    await pool.close();
  }
}

// ممیزی (فقط می‌خواند): گیرنده‌ها در هر چهار جدول چند تا هستند و چند تا هنوز در پنل نیستند؟
//   node index.js --audit                  (خلاصه‌ی کل دیتابیس)
//   node index.js --audit 1405 1234        (یک فاکتور: Sal و Shomareh)
async function auditRecipients(salArg, shomarehArg) {
  const pool = await sql.connect(sqlConfig);
  try {
    const DB = process.env.SQL_DATABASE;
    const state = loadState();
    const syncedRows = loadSyncedRows();
    const orphanRows = loadOrphanRows();
    const lastId = Number(state.lastId) || 0;
    const orphanAll = (await pool.request().query(buildOrphanQuery())).recordset || [];

    if (salArg && shomarehArg) {
      const rq = pool.request();
      rq.input("sal", sql.NVarChar, cleanSqlString(salArg));
      rq.input("shomareh", sql.NVarChar, cleanSqlString(shomarehArg));
      const per = (await rq.query(buildAuditInvoiceQuery())).recordset || [];
      console.log(`\nفاکتور ${salArg}-${shomarehArg}: گیرنده‌ی متمایز (ShResid) در هر جدول`);
      per.forEach((r) => console.log(`  ${r.tbl.padEnd(12)} ${String(r.recipients).padStart(5)} گیرنده  (${r.rowsCount} ردیف)`));

      const rq2 = pool.request();
      rq2.input("sal", sql.NVarChar, cleanSqlString(salArg));
      rq2.input("shomareh", sql.NVarChar, cleanSqlString(shomarehArg));
      const gir = (await rq2.query(`SELECT g.ID, g.ShResid FROM ${DB}.dbo.FactorsGir g WHERE g.Sal = @sal AND g.Shomareh = @shomareh`)).recordset || [];
      const notCached = gir.filter((r) => !syncedRows[String(r.ID)]);
      const orph = orphanAll.filter((r) => String(r.Sal).trim() === String(salArg).trim() && String(r.Shomareh).trim() === String(shomarehArg).trim());
      const orphPending = orph.filter((r) => !orphanRows[recipientKey(r)]);
      console.log(`\nردیف FactorsGir این فاکتور: ${gir.length} | هنوز در کش sync نیست: ${notCached.length}`);
      console.log(`رسیدهای بدون ردیف FactorsGir (orphan): ${orph.length} | هنوز ثبت‌نشده: ${orphPending.length}`);
      console.log(`مجموع گیرنده‌ی قابل ثبت این فاکتور = ${gir.length} + ${orph.length} = ${gir.length + orph.length}`);
      if (notCached.length || orphPending.length) console.log("برای ثبت جاافتاده‌ها: node index.js --backfill");
    } else {
      const total = (await pool.request().query(`SELECT COUNT(*) AS n FROM ${DB}.dbo.FactorsGir`)).recordset[0].n;
      const ids = ((await pool.request().query(buildGirIdsQuery())).recordset || []).map((r) => Number(r.ID));
      const behind = ids.filter((id) => id <= lastId && !syncedRows[String(id)]).length;
      const ahead = ids.filter((id) => id > lastId).length;
      const orphPending = orphanAll.filter((r) => !orphanRows[recipientKey(r)]).length;
      console.log(`\nFactorsGir: ${total} ردیف | مارکر فعلی (lastId): ${lastId}`);
      console.log(`در کش sync: ${Object.keys(syncedRows).length}`);
      console.log(`جاافتاده (تا مارکر، ثبت‌نشده): ${behind}   |   جلوتر از مارکر (دور عادی می‌فرستد): ${ahead}`);
      console.log(`رسید بدون ردیف FactorsGir (orphan): ${orphanAll.length} | هنوز ثبت‌نشده: ${orphPending} | ثبت‌شده: ${Object.keys(orphanRows).length}`);
      if (behind || orphPending) console.log("برای ثبت جاافتاده‌ها: node index.js --backfill");
    }
  } finally {
    await pool.close();
  }
}

// ---------------------------------------------------------------------
// بررسی رکوردهایی که قبلاً sync شده‌اند: آیا توی VFP ویرایش یا حذف
// شده‌اند؟ چون FactorsGir ستون «آخرین تغییر» ندارد، تنها راه، خواندن
// دوره‌ای دوباره‌ی همان ID‌ها (دسته‌دسته) و مقایسه‌ی اثرانگشت است.
// ---------------------------------------------------------------------
// وقتی فقط منطق نگاشت خودِ config.js عوض می‌شود (نه خودِ داده‌ی FoxPro)،
// reconcile عادی چیزی نمی‌فرسته - چون اثرانگشت (fingerprint) رکوردهای
// قدیمی با ستون‌های خام FoxPro هنوز عوض نشده، فقط تفسیر ما از همون
// ستون‌ها عوض شده. برای اینکه همه‌ی رکوردهای قبلاً sync‌شده یک‌بار با
// منطق جدید دوباره فرستاده شوند (مثلاً بعد از تغییر نگاشت IsTahvil/
// TarikhReceived)، با «node index.js --once --force-reconcile» اجرا کنید
// - این فقط همین یک‌بار چک اثرانگشت را نادیده می‌گیرد و همه را «تغییریافته»
// در نظر می‌گیرد؛ هیچ داده‌ای در VFP لمس نمی‌شود.
async function reconcileOnce(forceAll = false) {
  const syncedRows = loadSyncedRows();
  const ids = Object.keys(syncedRows).map(Number).filter((n) => Number.isInteger(n));

  if (ids.length === 0) {
    log("هنوز هیچ رکوردی برای بررسی ویرایش/حذف در کش نیست - reconcile رد شد.");
    return;
  }

  log(`شروع reconcile برای ${ids.length} رکورد قبلاً sync‌شده${forceAll ? " (--force-reconcile: همه بدون توجه به اثرانگشت دوباره فرستاده می‌شوند)" : ""}...`);

  let pool;
  try {
    pool = await sql.connect(sqlConfig);
    await assertRequiredColumns(pool);
  } catch (err) {
    log("❌ اتصال/بررسی دیتابیس برای reconcile ناموفق بود:", err.message);
    if (pool) await pool.close().catch(() => {});
    return;
  }

  // خروجی: به تفکیک apiKey، لیست foxproRowId هایی که باید حذف شوند.
  const deletionsByApiKey = new Map();
  // خروجی: به تفکیک apiKey+invoiceNumber، لیست گیرنده‌هایی که باید آپدیت شوند.
  const updatesByInvoice = new Map(); // key: `${apiKey}::${invoiceNumber}` -> { apiKey, invoiceNumber, receivers: [] }

  let editedCount = 0;
  let deletedCount = 0;

  try {
    for (const batchIds of chunk(ids, RECONCILE_BATCH_SIZE)) {
      const request = pool.request();
      batchIds.forEach((id, idx) => request.input(`id${idx}`, sql.BigInt, id));
      const result = await request.query(buildReconcileQuery(batchIds));
      const foundById = new Map((result.recordset || []).map((row) => [Number(row.ID), row]));

      for (const id of batchIds) {
        const cached = syncedRows[String(id)];
        const row = foundById.get(id);

        if (!row) {
          // دیگر توی VFP نیست -> حذف شده.
          deletedCount++;
          if (!deletionsByApiKey.has(cached.apiKey)) deletionsByApiKey.set(cached.apiKey, []);
          deletionsByApiKey.get(cached.apiKey).push(id);
          continue;
        }

        const currentFingerprint = fingerprintReconcileRow(row);
        if (!forceAll && currentFingerprint === cached.fingerprint) continue; // چیزی عوض نشده

        // اثرانگشت با نسخه‌ی قدیمی (بدون پیشوند فعلی) ثبت شده یعنی «تغییر»
        // ناشی از عوض‌شدن نگاشت/ستون‌های agent است، نه ویرایش واقعی در VFP؛
        // این رکوردها یک‌بار دوباره فرستاده می‌شوند ولی بدون پیامک.
        const isMigration = !String(cached.fingerprint || "").startsWith(FINGERPRINT_PREFIX);

        // چیزی عوض شده - اقلام و FactorsPool را دوباره کامل می‌خوانیم تا
        // آپدیت کامل (نه فقط فیلدهای سبک) به سرور فرستاده شود.
        editedCount++;
        try {
          const items = await fetchItemsForHeader(pool, row);
          const poolData = await fetchPoolDataForHeader(pool, row);
          const receiver = mapReceiver(row, items, poolData);
          const invoiceNumber = `${row.Sal}-${row.Shomareh}`;
          const skipSms = forceAll || isMigration;
          const groupKey = `${cached.apiKey}::${invoiceNumber}::${skipSms ? "quiet" : "normal"}`;
          if (!updatesByInvoice.has(groupKey)) {
            updatesByInvoice.set(groupKey, { apiKey: cached.apiKey, invoiceNumber, receivers: [], skipSms });
          }
          updatesByInvoice.get(groupKey).receivers.push(receiver);
          // اثرانگشت کش را همین‌جا به‌روز می‌کنیم؛ اگر ارسال به سرور بعداً
          // ناموفق شد، این ردیف در دور بعدی reconcile دوباره «تغییریافته»
          // در نظر گرفته نمی‌شود چون فیلد fingerprint عوض شده - برای همین
          // فقط بعد از ارسال موفق آپدیت می‌کنیم (پایین‌تر).
          syncedRows[String(id)]._pendingFingerprint = currentFingerprint;
        } catch (err) {
          log(`⚠️  خواندن اطلاعات کامل رکورد ${id} برای reconcile ناموفق بود:`, err.message);
        }
      }
    }

    // ارسال آپدیت‌ها
    let updateFailCount = 0;
    for (const { apiKey, invoiceNumber, receivers, skipSms } of updatesByInvoice.values()) {
      try {
        // موقع --force-reconcile یا بازنویسی خودکارِ بعد از تغییر نسخه‌ی اثرانگشت،
        // سرور نباید برای جابه‌جایی‌های مرحله پیامک بفرستد.
        const {data:syncResult}=await apiClient.patch(
          "/api/partner/shipments/sync",
          { invoiceNumber, receivers },
          { headers: { "X-API-Key": apiKey, ...(skipSms ? { "X-Skip-Notifications": "true" } : {}) } }
        );
        for (const r of receivers) {
          if(syncResult?.notFoundFoxproRowIds?.some(id=>String(id)===String(r.foxproRowId))){
            delete syncedRows[String(r.foxproRowId)];continue;
          }
          const cached = syncedRows[String(r.foxproRowId)];
          if (cached && cached._pendingFingerprint) {
            cached.fingerprint = cached._pendingFingerprint;
            delete cached._pendingFingerprint;
          }
        }
      } catch (err) {
        updateFailCount++;
        log(`⚠️  آپدیت فاکتور ${invoiceNumber} (reconcile) ناموفق بود:`, err.response?.data?.error || err.message);
      }
    }

    // ارسال حذف‌ها
    let deleteFailCount = 0;
    for (const [apiKey, foxproRowIds] of deletionsByApiKey.entries()) {
      try {
        await apiClient.delete("/api/partner/shipments/sync", {
          headers: { "X-API-Key": apiKey },
          data: { foxproRowIds },
        });
        for (const id of foxproRowIds) delete syncedRows[String(id)];
      } catch (err) {
        deleteFailCount++;
        log("⚠️  حذف رکوردهای", foxproRowIds.join(","), "(reconcile) ناموفق بود:", err.response?.data?.error || err.message);
      }
    }

    // پاک‌سازی فیلدهای کمکی که ممکن است روی رکوردهای ناموفق مانده باشند.
    for (const key of Object.keys(syncedRows)) {
      if (syncedRows[key] && syncedRows[key]._pendingFingerprint) delete syncedRows[key]._pendingFingerprint;
    }

    saveSyncedRows(syncedRows);
    log(
      `پایان reconcile -> ویرایش‌شده: ${editedCount} (ناموفق: ${updateFailCount}) | حذف‌شده: ${deletedCount} (ناموفق: ${deleteFailCount})`
    );
  } catch (err) {
    log("❌ خطا در حین reconcile:", err.message);
  } finally {
    await pool.close();
  }
}

// تشخیص: چرا بعضی رسیدها با IsTahvil=1 به مرحله‌ی ۴ نمی‌رسند؟
//   node index.js --diagnose
// فقط می‌خواند؛ نوع ستون‌ها، مقدارهای واقعی، و اینکه چند رسید (و چند رسید
// داخل کش sync) با نگاشت فعلی «تحویل‌شده» حساب می‌شوند را نشان می‌دهد.
async function diagnoseFlags() {
  const pool = await sql.connect(sqlConfig);
  const DB = process.env.SQL_DATABASE;
  try {
    const types = await pool.request().query(
      `SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH FROM ${DB}.INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_NAME = 'FactorsInfo' AND COLUMN_NAME IN ('IsSend','IsReceived','IsTahvil')`
    );
    console.log("نوع ستون‌ها:", JSON.stringify(types.recordset));
    for (const col of ["IsSend", "IsReceived", "IsTahvil"]) {
      const r = await pool.request().query(
        `SELECT CAST(${col} AS nvarchar(20)) AS v, COUNT(*) AS n FROM ${DB}.dbo.FactorsInfo GROUP BY CAST(${col} AS nvarchar(20))`
      );
      console.log(`مقدارهای ${col}:`, JSON.stringify(r.recordset.map((x) => ({ مقدار: x.v === null ? "NULL" : `"${x.v}"`, تعداد: x.n }))));
    }
    // ستون‌هایی که اسمشان شبیه «حواله» است (برای تنظیم HAVALE_COLUMN در .env)
    const havaleCols = await pool.request().query(
      `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM ${DB}.INFORMATION_SCHEMA.COLUMNS
       WHERE COLUMN_NAME LIKE '%Havale%' OR COLUMN_NAME LIKE '%Havaleh%' OR COLUMN_NAME LIKE '%Hvl%' OR COLUMN_NAME LIKE '%Havl%' OR COLUMN_NAME LIKE '%حواله%'
       ORDER BY TABLE_NAME, COLUMN_NAME`
    );
    console.log("ستون‌های شبیه «حواله»:", havaleCols.recordset.length ? JSON.stringify(havaleCols.recordset) : "هیچ ستونی با این اسم‌ها پیدا نشد");

    // «محل تحویل» (TypeTahvil): مقدارهای واقعی ستون با تعداد + چند نمونه آدرس، و جدول‌های
    // احتمالی تعریف‌کننده‌ی این کدها (اگر در دیتابیس باشند). برای تنظیم
    // TAHVIL_AT_ADDRESS / TAHVIL_AT_TERMINAL در .env همین را بفرستید.
    const tahvil = await pool.request().query(
      `SELECT CAST(TypeTahvil AS nvarchar(20)) AS v, COUNT(*) AS n FROM ${DB}.dbo.FactorsGir GROUP BY CAST(TypeTahvil AS nvarchar(20)) ORDER BY n DESC`
    );
    console.log("مقدارهای TypeTahvil (FactorsGir):", JSON.stringify(tahvil.recordset.map((x) => ({ مقدار: x.v === null ? "NULL" : `"${x.v}"`, تعداد: x.n }))));
    for (const row of tahvil.recordset.slice(0, 4)) {
      if (row.v === null) continue;
      const smp = await pool.request().query(
        `SELECT TOP 3 NameGir, Address, OutOfCity FROM ${DB}.dbo.FactorsGir WHERE CAST(TypeTahvil AS nvarchar(20)) = '${String(row.v).replace(/'/g, "")}' ORDER BY ID DESC`
      );
      console.log(`  TypeTahvil=${row.v} نمونه:`, smp.recordset.map((r) => `${r.NameGir} | ${String(r.Address || "").slice(0, 40)} | OutOfCity=${r.OutOfCity}`).join(" || "));
    }
    const lookups = await pool.request().query(
      `SELECT TABLE_NAME FROM ${DB}.INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME LIKE '%Tahvil%' OR TABLE_NAME LIKE '%TypeT%'`
    );
    for (const { TABLE_NAME: t } of lookups.recordset) {
      try {
        const rows = await pool.request().query(`SELECT TOP 20 * FROM ${DB}.dbo.[${t}]`);
        console.log(`جدول ${t}:`, JSON.stringify(rows.recordset).slice(0, 600));
      } catch {
        /* جدول قابل خواندن نیست */
      }
    }

    // ستون‌های تاریخ FactorsInfo + نمونه‌ی واقعی TarikhSend و اینکه تبدیل می‌شود یا نه
    const dateCols = await pool.request().query(
      `SELECT COLUMN_NAME, DATA_TYPE FROM ${DB}.INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_NAME = 'FactorsInfo' AND COLUMN_NAME LIKE '%Tarikh%'`
    );
    console.log("ستون‌های تاریخ FactorsInfo:", JSON.stringify(dateCols.recordset));
    for (const { COLUMN_NAME: col } of dateCols.recordset) {
      const c = await pool.request().query(
        `SELECT COUNT(*) AS n FROM ${DB}.dbo.FactorsInfo WHERE ${col} IS NOT NULL AND LTRIM(RTRIM(CAST(${col} AS nvarchar(50)))) <> ''`
      );
      console.log(`  ${col}: ${c.recordset[0].n} ردیف مقدار دارد`);
    }
    const sendSamples = await pool.request().query(
      `SELECT TOP 8 Sal, Shomareh, ShResid, IsSend, TarikhSend FROM ${DB}.dbo.FactorsInfo
       WHERE TarikhSend IS NOT NULL AND LTRIM(RTRIM(CAST(TarikhSend AS nvarchar(50)))) <> '' ORDER BY NEWID()`
    );
    console.log("نمونه‌ی TarikhSend (مقدار خام ← تبدیل‌شده):");
    sendSamples.recordset.forEach((r) => {
      const raw = r.TarikhSend instanceof Date ? `Date(${r.TarikhSend.toISOString()})` : JSON.stringify(r.TarikhSend);
      console.log(`  ${raw}  ←  ${toISODate(r.TarikhSend) ?? "❌ قابل تبدیل نیست"}   (IsSend=${r.IsSend})`);
    });
    const allSend = await pool.request().query(
      `SELECT TarikhSend FROM ${DB}.dbo.FactorsInfo WHERE TarikhSend IS NOT NULL AND LTRIM(RTRIM(CAST(TarikhSend AS nvarchar(50)))) <> ''`
    );
    const bad = allSend.recordset.filter((r) => !toISODate(r.TarikhSend));
    console.log(`TarikhSend: ${allSend.recordset.length} مقدار دارد، ${bad.length} تای آن هنوز قابل تبدیل نیست.`);
    if (bad.length) console.log("  نمونه‌ی غیرقابل‌تبدیل:", bad.slice(0, 5).map((r) => JSON.stringify(r.TarikhSend)).join(" | "));

    // زمان تحویل (موعود) = FactorsGir.ZamanTahvil و حواله = FactorsRiz.ShHavahel
    const zt = await pool.request().query(
      `SELECT TOP 8 ZamanTahvil FROM ${DB}.dbo.FactorsGir WHERE ZamanTahvil IS NOT NULL AND LTRIM(RTRIM(CAST(ZamanTahvil AS nvarchar(50)))) <> '' ORDER BY NEWID()`
    );
    console.log("نمونه‌ی ZamanTahvil (مقدار خام ← تبدیل‌شده):");
    zt.recordset.forEach((r) => {
      const raw = r.ZamanTahvil instanceof Date ? `Date(${r.ZamanTahvil.toISOString()})` : JSON.stringify(r.ZamanTahvil);
      console.log(`  ${raw}  ←  ${toISODate(r.ZamanTahvil) ?? "❌ قابل تبدیل نیست"}`);
    });
    const hv = await pool.request().query(
      `SELECT COUNT(*) AS total,
         SUM(CASE WHEN LTRIM(RTRIM(CAST([${HAVALE_ITEM_COLUMN}] AS nvarchar(100)))) <> '' THEN 1 ELSE 0 END) AS withHavale
       FROM ${DB}.dbo.FactorsRiz`
    );
    const multi = await pool.request().query(
      `SELECT COUNT(*) AS n FROM (SELECT Sal, Shomareh, ShResid FROM ${DB}.dbo.FactorsRiz
         WHERE LTRIM(RTRIM(CAST([${HAVALE_ITEM_COLUMN}] AS nvarchar(100)))) <> ''
         GROUP BY Sal, Shomareh, ShResid HAVING COUNT(DISTINCT LTRIM(RTRIM(CAST([${HAVALE_ITEM_COLUMN}] AS nvarchar(100))))) > 1) d`
    );
    console.log(`ShHavahel: ${hv.recordset[0].withHavale} از ${hv.recordset[0].total} ردیف قلم حواله دارند؛ گیرنده‌هایی با چند حوالهٔ متفاوت: ${multi.recordset[0].n}`);

    const dup = await pool.request().query(
      `SELECT COUNT(*) AS n FROM (SELECT Sal, Shomareh, ShResid FROM ${DB}.dbo.FactorsInfo
        GROUP BY Sal, Shomareh, ShResid HAVING COUNT(*) > 1) d`
    );
    console.log("تعداد کلیدهای (Sal+Shomareh+ShResid) تکراری در FactorsInfo:", dup.recordset[0].n);

    // چند رسید FactorsGir با join فعلی IsTahvil حقیقی دارند و چند تا در کش sync هستند
    const rows = await pool.request().query(
      `SELECT g.ID, i.IsTahvil FROM ${DB}.dbo.FactorsGir g
       JOIN ${DB}.dbo.FactorsInfo i ON i.Sal = g.Sal AND i.Shomareh = g.Shomareh AND i.ShResid = g.ShResid`
    );
    const synced = loadSyncedRows();
    let truthy = 0, truthyInCache = 0, rawTruthyButToBoolFalse = 0;
    for (const r of rows.recordset) {
      const t = toBool(r.IsTahvil);
      if (t) {
        truthy++;
        if (synced[String(r.ID)]) truthyInCache++;
      } else if (r.IsTahvil !== null && r.IsTahvil !== 0 && r.IsTahvil !== false && String(r.IsTahvil).trim() !== "" && String(r.IsTahvil).trim() !== "0") {
        rawTruthyButToBoolFalse++;
      }
    }
    console.log(`رسیدهای join‌شده: ${rows.recordset.length} | IsTahvil=شده: ${truthy} | از اینها داخل کش sync: ${truthyInCache}`);
    if (rawTruthyButToBoolFalse) console.log(`⚠️ ${rawTruthyButToBoolFalse} رسید مقدار عجیبی دارند که شده حساب نمی‌شود - نمونه را بفرستید.`);
    if (truthy && truthyInCache < truthy) console.log("• بعضی رسیدهای تحویل‌شده هنوز داخل کش sync نیستند (هنوز اولین بار sync نشده‌اند).");
    console.log("اگر همه‌ی اعداد بالا درست است ولی پنل هنوز مرحله ۴ ندارد، reconcile هنوز تمام نشده - لاگ را دنبال کنید.");
  } finally {
    await pool.close();
  }
}

// اصلاح فرستنده‌ی فاکتورهایی که قبلاً اشتباه ثبت شده‌اند:
//   node index.js --fix-senders            (فقط گزارش؛ چیزی تغییر نمی‌کند)
//   node index.js --fix-senders --apply    (اعمال)
// برای هر فاکتور، Factors.CdFrst را با Moshtarian.Code تطبیق می‌دهد و نام (Moshtarian.Name) و شرکتِ همان کد را روی فاکتور می‌گذارد.
async function fixSenders(apply) {
  const pool = await sql.connect(sqlConfig);
  const DB = process.env.SQL_DATABASE;
  const headers = { "X-Provision-Secret": process.env.SYNC_PROVISION_SECRET };
  try {
    const r = await pool.request().query(
      `SELECT f.Sal, f.Shomareh, f.CdFrst, m.Name AS MName FROM ${DB}.dbo.Factors f
       LEFT JOIN ${DB}.dbo.Moshtarian m ON m.Code = f.CdFrst WHERE f.CdFrst IS NOT NULL`
    );
    const items = [];
    let noName = 0;
    for (const row of r.recordset) {
      // همان نرمال‌سازی حروف عربی→فارسی (ي/ى→ی ، ك→ک) که موقع ثبت فاکتور انجام می‌شود، تا فقط تفاوت حروف «اصلاح لازم» حساب نشود.
      const name = row.MName == null ? "" : String(row.MName).replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
      if (!name) { noName++; continue; }
      items.push({ invoiceNumber: `${row.Sal}-${row.Shomareh}`, externalCode: String(row.CdFrst), name });
    }
    log(`فاکتور در فاکس‌پرو: ${r.recordset.length} | با نامِ معتبر در Moshtarian: ${items.length} | بدون نام (رد می‌شود): ${noName}`);

    if (apply) {
      // شرکتِ هر کد باید در پنل وجود داشته باشد (اگر نبود ساخته می‌شود)
      const seen = new Map();
      for (const it of items) if (!seen.has(it.externalCode)) seen.set(it.externalCode, it.name);
      for (const [externalCode, name] of seen) {
        const { data } = await apiClient.post("/api/partner/companies/auto", { externalCode, name }, { headers });
        if (data.created && data.login) {
          const isNewFile = !fs.existsSync(NEW_LOGINS_FILE);
          if (isNewFile) fs.appendFileSync(NEW_LOGINS_FILE, "created_at,external_code,company_name,username,password\n");
          fs.appendFileSync(NEW_LOGINS_FILE, `${new Date().toISOString()},${externalCode},"${name}",${data.login.username},${data.login.password}\n`);
        }
      }
    }

    const total = { changed: 0, same: 0, notInPanel: 0, noPartner: 0 };
    const samples = [];
    const renamed = [];
    const pChanged = [];
    const missing = new Set();
    for (let i = 0; i < items.length; i += 500) {
      const { data } = await apiClient.post("/api/partner/invoices/fix-senders", { items: items.slice(i, i + 500), apply }, { headers, timeout: 120000 });
      for (const k of Object.keys(total)) total[k] += data[k] || 0;
      samples.push(...data.sample);
      pChanged.push(...(data.partnerChangedList || []));
      renamed.push(...data.renamedPartners);
      data.missingCodes.forEach((c) => missing.add(c));
    }
    const uniqRenamed = [...new Map(renamed.map((x) => [x.code, x])).values()];
    log(`${apply ? "اعمال شد" : "گزارش (چیزی تغییر نکرد)"} -> اصلاح لازم: ${total.changed} | درست از قبل: ${total.same} | در پنل نیست: ${total.notInPanel} | شرکتِ کد ندارد: ${total.noPartner}`);
    if (missing.size) log(`کدهایی که شرکت ندارند (با --apply ساخته می‌شوند): ${[...missing].join(", ")}`);
    if (uniqRenamed.length) { log(`نام شرکت‌هایی که با Moshtarian یکی نیست (${uniqRenamed.length}):`); uniqRenamed.slice(0, 30).forEach((x) => log(`  کد ${x.code}: «${x.from}» -> «${x.to}»`)); }
    if (pChanged.length) {
      log(`فاکتورهایی که شرکتشان عوض می‌شود (${pChanged.length}):`);
      pChanged.slice(0, 60).forEach((x) => log(`  ${x.invoiceNumber}: شرکت «${x.fromPartner}» -> «${x.toPartner}»`));
    } else log("هیچ فاکتوری به شرکت اشتباه وصل نیست (همه‌ی فاکتورها به شرکتِ کد فرستنده‌ی خودشان وصل‌اند).");
    if (samples.length) { log("نمونه‌ی فاکتورهای اصلاح‌شونده:"); samples.slice(0, 15).forEach((x) => log(`  ${x.invoiceNumber}: «${x.from}» -> «${x.to}»${x.partnerChanged ? " (شرکت هم عوض می‌شود)" : ""}`)); }
    if (!apply && total.changed) log("برای اعمال: node index.js --fix-senders --apply");
  } finally {
    await pool.close();
  }
}

async function exportCarrierDirectory(filename) {
  const pool = await sql.connect(sqlConfig);
  try {
    const { recordset } = await pool.request().query("SELECT [Code], [Name] FROM [Barbary] ORDER BY [Code]");
    const carriers = recordset.map((row) => ({ code: String(row.Code ?? "").trim(), name: String(row.Name ?? "").trim() }));
    fs.writeFileSync(filename, JSON.stringify(carriers, null, 2), { flag: "wx" });
    log(`Barbary: ${carriers.length} rows → ${filename}`);
  } finally {
    await pool.close();
  }
}

async function main() {
  const exportIndex = process.argv.indexOf("--export-carriers");
  if (exportIndex !== -1) {
    await exportCarrierDirectory(process.argv[exportIndex + 1] || "barbary.json");
    return;
  }
  if (process.argv.includes("--fix-senders")) {
    await fixSenders(process.argv.includes("--apply"));
    process.exit(0);
  }
  if (process.argv.includes("--diagnose")) {
    await diagnoseFlags();
    process.exit(0);
  }
  if (process.argv.includes("--audit")) {
    const i = process.argv.indexOf("--audit");
    await auditRecipients(process.argv[i + 1], process.argv[i + 2]);
    process.exit(0);
  }
  if (process.argv.includes("--backfill")) {
    // ثبت همه‌ی گیرنده‌های جاافتاده و orphan (پیش‌فرض بی‌پیامک؛ با --with-sms پیامک هم می‌رود)
    await catchUpOnce({ quiet: !process.argv.includes("--with-sms"), all: process.argv.includes("--all") });
    process.exit(0);
  }
  const runOnce = process.argv.includes("--once");
  const forceReconcile = process.argv.includes("--force-reconcile");

  if (runOnce) {
    await syncOnce();
    await catchUpOnce();
    await reconcileOnce(forceReconcile);
    process.exit(0);
  }

  const interval = Number(process.env.SYNC_INTERVAL_MINUTES) || 5;
  log(`عامل همگام‌سازی شروع شد - هر ${interval} دقیقه یک‌بار اجرا می‌شود.`);

  await syncOnce(); // یک بار همین اول اجرا کن، بعد طبق زمان‌بندی
  await catchUpOnce(); // گیرنده‌های جاافتاده‌ی قبلی (مثل فاکتور ۱۵۰ گیرنده‌ای که فقط ۱۰ تایش آمده) همین اول ثبت می‌شوند
  let lastCatchUp = Date.now();
  await reconcileOnce();
  // بازنویسی گروهی (مثلاً اولین اجرا بعد از عوض‌شدن نگاشت) ممکن است بیشتر
  // از یک دوره طول بکشد؛ تا دور قبلی تمام نشده دور جدید شروع نمی‌شود.
  let running = false;
  cron.schedule(`*/${interval} * * * *`, async () => {
    if (running) {
      log("دور قبلی هنوز تمام نشده - این دور رد شد.");
      return;
    }
    running = true;
    try {
      await syncOnce();
      if (Date.now() - lastCatchUp >= CATCHUP_EVERY_MINUTES * 60 * 1000) {
        await catchUpOnce();
        lastCatchUp = Date.now();
      }
      await reconcileOnce();
    } finally {
      running = false;
    }
  });
}

if (require.main === module) {
  main();
}

// فقط برای تست خودکار (اجرای عادی برنامه از این استفاده نمی‌کند).
module.exports = { sendHeaderGroups, catchUpOnce, syncOrphans, syncOnce, recipientKey };
