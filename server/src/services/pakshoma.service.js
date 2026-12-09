// ---------------------------------------------------------------------
// ارسال «پلاک ماشین + تاریخ خروج» به وب‌سرویس SOAP پاکشوما
//   سرویس: cBijack  ←  PFMWebService/Bijack.asmx  ←  متد spGetRetailCarrierbarno
//   پارامترها: Username, Password, DateKhoroj (dateTime), Pelak (string)
//   پاسخ موفق: 200 با تگ خالی spGetRetailCarrierbarnoResponse (یعنی فقط ثبت می‌شود).
//
// متغیرهای محیطی (.env روی سرور):
//   PAKSHOMA_ENABLED=true
//   PAKSHOMA_SOAP_URL=http://<آدرس-قابل-دسترس>/PFMWebService/Bijack.asmx
//   PAKSHOMA_USER=<PAKSHOMA_USER>
//   PAKSHOMA_PASS=...
//   PAKSHOMA_PARTNER_IDS=12            (شناسه‌ی شرکت پاکشوما در جدول PartnerCompany؛ چند تا با ویرگول)
//   PAKSHOMA_TIMEOUT_MS=15000          (اختیاری)
//
// ارسال هیچ‌وقت ذخیره‌ی مرسوله را خراب/کند نمی‌کند: خطا فقط در Parcel.pakshomaError
// ذخیره می‌شود و با «ارسال مجدد» یا ذخیره‌ی بعدیِ مرسوله دوباره تلاش می‌شود.
// ---------------------------------------------------------------------
const { normalizeRef } = require("../utils/refs");
const { decryptSecret } = require("../utils/secretBox");

const SOAP_ACTION = '"AppService/spGetRetailCarrierbarno"';

const normalizeMode = (m) => {
  const v = String(m || "").trim().toLowerCase();
  return v === "soap" ? "soap" : v === "get" ? "get" : "json";
};
const GET_METHOD_NAME = "spGetRetailCarrierbarno";
// حالت get: آدرس باید به نام متد ختم شود (…/Bijack.asmx/spGetRetailCarrierbarno)
function targetForMode(mode, target) {
  const t = String(target || "").trim();
  if (normalizeMode(mode) !== "get" || !/^https?:\/\//i.test(t)) return t;
  const noQuery = t.split("?")[0].replace(/\/+$/, "");
  return noQuery.toLowerCase().endsWith("/" + GET_METHOD_NAME.toLowerCase()) ? noQuery : `${noQuery}/${GET_METHOD_NAME}`;
}

const DEFAULT_PAKSHOMA_URL = "http://2.57.3.86:5780/PFMWebService/Bijack.asmx";
const pakshomaUrl = (value) => String(value || DEFAULT_PAKSHOMA_URL).trim()
  .replace(/^https?:\/\/80\.210\.30\.52(?::\d+)?(?=\/|$)/, "http://2.57.3.86:5780");

function config() {
  return {
    enabled: process.env.PAKSHOMA_ENABLED === "true",
    url: pakshomaUrl(process.env.PAKSHOMA_SOAP_URL),
    user: process.env.PAKSHOMA_USER || "",
    pass: process.env.PAKSHOMA_PASS || "",
    timeoutMs: Number(process.env.PAKSHOMA_TIMEOUT_MS) || 15000,
    // json (پیش‌فرض) = POST با بدنه‌ی JSON ؛ soap = پاکت SOAP قدیمی (PAKSHOMA_SEND_MODE=soap)
    mode: normalizeMode(process.env.PAKSHOMA_SEND_MODE),
    partnerIds: (process.env.PAKSHOMA_PARTNER_IDS || "")
      .split(",")
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0),
  };
}

function isConfigured(cfg = config()) {
  return Boolean(cfg.enabled && cfg.url && cfg.user && cfg.pass);
}

function isPakshomaPartner(partnerCompanyId, cfg = config()) {
  return Boolean(partnerCompanyId) && cfg.partnerIds.includes(Number(partnerCompanyId));
}

const xmlEscape = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));

// تاریخ میلادی yyyy-MM-dd به وقت تهران (همان فرمتی که در صفحه‌ی تست پاکشوما کار می‌کرد).
function formatKhoroj(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function buildEnvelope({ user, pass, dateKhoroj, pelak }) {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <spGetRetailCarrierbarno xmlns="AppService">
      <Username>${xmlEscape(user)}</Username>
      <Password>${xmlEscape(pass)}</Password>
      <DateKhoroj>${xmlEscape(dateKhoroj)}</DateKhoroj>
      <Pelak>${xmlEscape(pelak)}</Pelak>
    </spGetRetailCarrierbarno>
  </soap:Body>
</soap:Envelope>`;
}

// بدنه و هدرهای درخواست پلاک، بسته به حالت ارسال.
//  json: POST با Content-Type/Accept = application/json و بدنه‌ی {Username,Password,DateKhoroj,Pelak}
//  soap: پاکت SOAP 1.1 با SOAPAction
function buildPelakRequest(mode, { user, pass, dateKhoroj, pelak }) {
  if (normalizeMode(mode) === "soap") {
    return {
      mode: "soap",
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: SOAP_ACTION },
      body: buildEnvelope({ user, pass, dateKhoroj, pelak }),
    };
  }
  if (normalizeMode(mode) === "get") {
    // GET با پارامترهای کوئری؛ مقدار هر پارامتر خودش یک مقدار JSON است (داخل "") مثل curl -G --data-urlencode 'Username="<PAKSHOMA_USER>"'
    const params = [["Username", user], ["Password", pass], ["DateKhoroj", dateKhoroj], ["Pelak", pelak]].map(([k, v]) => [k, JSON.stringify(String(v ?? ""))]);
    return {
      mode: "get",
      method: "GET",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: "",
      params,
      query: params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&"),
    };
  }
  return {
    mode: "json",
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" },
    body: JSON.stringify({ Username: user, Password: pass, DateKhoroj: dateKhoroj, Pelak: pelak }),
  };
}

// یک درخواست به پاکشوما (JSON یا SOAP). در صورت هر خطا (شبکه، HTTP غیر 2xx، soap:Fault) Error پرتاب می‌کند.
async function sendPelak({ dateKhoroj, pelak }) {
  const cfg = config();
  if (!isConfigured(cfg)) throw new Error("ارسال به پاکشوما فعال/تنظیم نشده است (PAKSHOMA_* در .env).");
  let res;
  try {
    const reqData = buildPelakRequest(cfg.mode, { user: cfg.user, pass: cfg.pass, dateKhoroj, pelak });
    const sendUrl = targetForMode(reqData.mode, cfg.url);
    res = await fetch(reqData.query ? `${sendUrl}?${reqData.query}` : sendUrl, {
      method: reqData.method,
      headers: reqData.headers,
      body: reqData.method === "GET" ? undefined : reqData.body,
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch (err) {
    const why = err?.name === "TimeoutError" ? "مهلت پاسخ تمام شد" : err?.cause?.code || err?.cause?.errors?.[0]?.code || err?.message || "خطای شبکه";
    throw new Error(`اتصال به سرویس پاکشوما ناموفق بود (${why}).`);
  }
  const text = await res.text();
  const fault = /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(text)?.[1]?.trim();
  const { payload } = splitJsonPrefix(text);
  const failMsg = fault || (payload?.success === false ? payload.message || "Success=false" : "");
  if (!res.ok || failMsg) {
    throw new Error(`پاسخ خطا از پاکشوما (HTTP ${res.status})${failMsg ? `: ${String(failMsg).slice(0, 300)}` : ""}`);
  }
  return { status: res.status, body: text };
}

// ارسال پلاک یک مرسوله و ثبت نتیجه روی همان مرسوله.
//  parcel باید invoice.partnerCompanyId را داشته باشد.
// برمی‌گرداند: { status: "sent" | "already-sent" | "skipped" | "failed", reason?, error? }
async function syncParcelVehicle(prisma, parcel, { force = false } = {}) {
  const cfg = config();
  if (!isConfigured(cfg)) return { status: "skipped", reason: "not-configured" };
  const partnerId = parcel.invoice?.partnerCompanyId;
  if (!isPakshomaPartner(partnerId, cfg)) return { status: "skipped", reason: "not-pakshoma" };

  const pelak = normalizeRef(parcel.vehiclePlate);
  const dateKhoroj = parcel.dispatchDate ? formatKhoroj(parcel.dispatchDate) : null;
  if (!pelak || !dateKhoroj) return { status: "skipped", reason: "missing-plate-or-date" };

  const key = `${dateKhoroj}|${pelak}`;
  if (!force && parcel.pakshomaSentKey === key) return { status: "already-sent" };

  // چند مرسوله‌ی یک ماشین در یک روز => فقط یک‌بار به پاکشوما می‌فرستیم.
  if (!force) {
    const twin = await prisma.parcel.findFirst({
      where: { id: { not: parcel.id }, pakshomaSentKey: key, pakshomaSentAt: { not: null }, invoice: { partnerCompanyId: partnerId } },
      select: { pakshomaSentAt: true },
    });
    if (twin) {
      await prisma.parcel.update({
        where: { id: parcel.id },
        data: { pakshomaSentKey: key, pakshomaSentAt: twin.pakshomaSentAt, pakshomaError: null },
      });
      return { status: "already-sent", reason: "same-plate-and-date" };
    }
  }

  try {
    await sendPelak({ dateKhoroj, pelak });
    await prisma.parcel.update({
      where: { id: parcel.id },
      data: { pakshomaSentKey: key, pakshomaSentAt: new Date(), pakshomaError: null },
    });
    return { status: "sent" };
  } catch (err) {
    const message = String(err.message || err).slice(0, 500);
    await prisma.parcel.update({ where: { id: parcel.id }, data: { pakshomaError: message } }).catch(() => {});
    console.error(`🚚 ارسال پلاک به پاکشوما (مرسوله ${parcel.id}):`, message);
    return { status: "failed", error: message };
  }
}


// ---------------------------------------------------------------------
// ابزار تست دستی (پنل ادمین): هر چهار فیلد را از فرم می‌گیرد، همان SOAP را می‌فرستد
// و پاسخ خام را برمی‌گرداند. برخلاف sendPelak:
//   - به PAKSHOMA_ENABLED وابسته نیست و چیزی در دیتابیس ذخیره نمی‌کند؛
//   - روی HTTP غیر 2xx یا soap:Fault هم خطا پرتاب نمی‌کند، بدنه‌ی پاسخ را نشان می‌دهد.
// ---------------------------------------------------------------------
function prettyXml(xml) {
  const text = String(xml || "").trim();
  if (!text.startsWith("<")) return text;
  const tokens = text.replace(/>\s+</g, "><").replace(/></g, ">\n<").split("\n");
  let depth = 0;
  return tokens
    .map((line) => {
      if (/^<\/[^>]+>/.test(line)) depth = Math.max(0, depth - 1);
      const out = "  ".repeat(depth) + line;
      const opens = /^<[^!?/][^>]*[^/]>.*$/.test(line) && !/<\/[^>]+>$/.test(line);
      if (opens) depth += 1;
      return out;
    })
    .join("\n");
}

const unescapeXml = (s) =>
  String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

// آخرین تگ‌های داخل <soap:Body> را به‌صورت «نام: مقدار» درمی‌آورد (برای نمایش خوانا).
function extractFields(xml) {
  const body = /<(?:\w+:)?Body[^>]*>([\s\S]*?)<\/(?:\w+:)?Body>/i.exec(xml)?.[1] ?? "";
  // اگر سرویس نتیجه را به‌صورت XML/JSON اسکیپ‌شده داخل یک تگ برگردانده، یک لایه باز می‌کنیم.
  const inner = body.includes("&lt;") ? unescapeXml(body) : body;
  const fields = [];
  const re = /<([A-Za-z_][\w:.-]*)(?:\s[^>]*)?>([^<]+)<\/\1>/g;
  let m;
  while ((m = re.exec(inner)) && fields.length < 200) {
    const value = unescapeXml(m[2]).trim();
    if (value) fields.push({ name: m[1], value });
  }
  return fields;
}


// متن کامل درخواست HTTP (خط اول + هدرها + بدنه) و معادل curl، با رمز مخفی؛ برای ارسال به پاکشوما به‌عنوان مدرک.
function describeRequest(target, req, secrets = []) {
  const u = new URL(target);
  if (req.mode === "get") {
    const shown = req.params.map(([k, v]) => [k, k === "Password" ? '"***"' : v]);
    const q = shown.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    let lines = shown.map(([k, v]) => `${k}=${v}`).join("\n");
    for (const secret of secrets) if (secret) lines = lines.split(secret).join("***");
    const http = `GET ${u.pathname}?${q} HTTP/1.1\nHost: ${u.host}\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join("\n") + "\n";
    const curl =
      `curl -i -G '${target}' \\\n` +
      Object.entries(req.headers).map(([k, v]) => `  -H '${k}: ${v}' \\\n`).join("") +
      shown.map(([k, v]) => `  --data-urlencode '${k}=${v.replace(/'/g, "'\\''")}'`).join(" \\\n");
    return { mode: "get", requestXml: lines, requestHttp: http, requestCurl: curl };
  }
  const isJson = req.mode === "json";
  let masked = isJson
    ? req.body.replace(/("Password"\s*:\s*)"(?:[^"\\]|\\.)*"/, '$1"***"')
    : req.body.replace(/(<Password>)[\s\S]*?(<\/Password>)/, "$1***$2");
  if (isJson) {
    try {
      const o = JSON.parse(req.body);
      masked = JSON.stringify({ ...o, Password: "***" }, null, 2);
    } catch { /* همان نسخه‌ی regex */ }
  }
  for (const secret of secrets) if (secret) masked = masked.split(secret).join("***");
  const len = Buffer.byteLength(req.body, "utf8");
  const headerLines = Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`);
  const http =
    `POST ${u.pathname}${u.search} HTTP/1.1\n` +
    `Host: ${u.host}\n` +
    headerLines.join("\n") + "\n" +
    `Content-Length: ${len}\n\n` +
    masked;
  const curl =
    `curl -i -X POST '${target}' \\\n` +
    Object.entries(req.headers).map(([k, v]) => `  -H '${k}: ${v}' \\\n`).join("") +
    (isJson ? `  --data-raw '${masked.replace(/'/g, "'\\''")}'` : `  --data-binary @request.xml`);
  return { mode: req.mode, requestXml: masked, requestHttp: http, requestCurl: curl };
}

// پاسخ واقعی پاکشوما: یک متن JSON ({Data:"[...]", Message, Success, TotalCount}) که «قبل از» پاکت XML خالیِ SOAP آمده،
// یعنی بدنه XML معتبر نیست. اینجا بخش JSON را جدا و (Data دوبار-کدشده) را باز می‌کنیم.
function splitJsonPrefix(text) {
  const idx = text.search(/<\?xml|<(?:\w+:)?Envelope/i);
  const head = (idx === -1 ? text : text.slice(0, idx)).trim();
  const rest = idx === -1 ? "" : text.slice(idx);
  if (!head || (head[0] !== "{" && head[0] !== "[")) return { payload: null, rest: text };
  try {
    const obj = JSON.parse(head);
    let data = obj && typeof obj === "object" ? obj.Data : null;
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch { /* می‌ماند رشته */ }
    }
    const tehranDate = (ms) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(ms));
    const items = Array.isArray(data)
      ? data.slice(0, 1000).map((it) => {
          const m = /\/Date\((-?\d+)/.exec(it?.date || "");
          return m ? { ...it, dateGregorian: tehranDate(Number(m[1])) } : it;
        })
      : null;
    return {
      payload: { success: obj.Success, message: obj.Message, totalCount: obj.TotalCount, items, rawHead: head },
      rest,
    };
  } catch {
    return { payload: null, rest: text };
  }
}

async function testSoapCall({ url, username, password, dateKhoroj, pelak, mode }) {
  const cfg = config();
  const target = targetForMode(mode || cfg.mode, String(url || cfg.url || "").trim());
  if (!/^https?:\/\//i.test(target)) {
    const e = new Error("آدرس سرویس معتبر نیست (باید با http:// یا https:// شروع شود). PAKSHOMA_SOAP_URL را در .env بگذارید یا در فرم وارد کنید.");
    e.status = 400;
    throw e;
  }
  const reqData = buildPelakRequest(mode || cfg.mode, { user: username, pass: password, dateKhoroj, pelak });
  const startedAt = Date.now();
  let res;
  try {
    res = await fetch(reqData.query ? `${target}?${reqData.query}` : target, {
      method: reqData.method,
      headers: reqData.headers,
      body: reqData.method === "GET" ? undefined : reqData.body,
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch (err) {
    const why = err?.name === "TimeoutError" ? "مهلت پاسخ تمام شد" : err?.cause?.code || err?.cause?.errors?.[0]?.code || err?.message || "خطای شبکه";
    return {
      ok: false,
      networkError: `اتصال به سرویس برقرار نشد (${why}).`,
      url: target,
      durationMs: Date.now() - startedAt,
      ...describeRequest(target, reqData, [password]),
    };
  }
  const text = await res.text();
  const { payload, rest } = splitJsonPrefix(text);
  const fault = /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(text)?.[1]?.trim() || null;
  const { rawHead, ...json } = payload || {};
  return {
    ok: res.ok && !fault && payload?.success !== false,
    json: payload ? json : null,
    status: res.status,
    statusText: res.statusText,
    contentType: res.headers.get("content-type") || "",
    durationMs: Date.now() - startedAt,
    url: target,
    fault,
    fields: extractFields(rest),
    responseXml: payload
      ? `${payload.rawHead.slice(0, 200000)}\n\n${prettyXml(rest.slice(0, 20000))}`
      : prettyXml(text.slice(0, 200000)),
    ...describeRequest(target, reqData, [password]),
  };
}

// ---------------------------------------------------------------------
// تایید خودکار «کد تحویل» با وب‌سرویس پاکشوما
//   وقتی راننده کد تحویل را (با شماره حواله) ثبت می‌کند، همان لحظه کد + شماره حواله به این سرویس SOAP
//   فرستاده می‌شود و پاسخِ «درست / نادرست» پاکشوما نتیجه را تعیین می‌کند (دیگر تایید دستی شرکت لازم نیست).
//
//   نام متد و پارامترها را پاکشوما تعیین می‌کند، پس از .env خوانده می‌شوند (بدون آن ارسالی انجام نمی‌شود):
//     PAKSHOMA_DELIVERY_METHOD=...            نام متد وب‌سرویس (الزامی)
//     PAKSHOMA_DELIVERY_PARAMS=Username={user};Password={pass};Havale={havale};Code={code}
//         نام‌پارامتر=مقدار، با «;» یا خط جدید جدا می‌شوند. جاگذاری‌ها: {user} {pass} {havale} {code}
//         {trackingCode} {receiptNumber} {receiverPhone} {date}
//     PAKSHOMA_DELIVERY_NAMESPACE=AppService  (اختیاری)
//     PAKSHOMA_DELIVERY_SOAP_ACTION=...       (اختیاری؛ پیش‌فرض "namespace/method")
//     PAKSHOMA_DELIVERY_OK_REGEX / PAKSHOMA_DELIVERY_FAIL_REGEX   (اختیاری) اگر پاسخ پاکشوما شکل دیگری دارد،
//         عبارتی که پاسخ «درست»/«نادرست» را مشخص می‌کند (روی پیام یا متن نتیجه، بدون حساسیت به حروف).
//   آدرس و نام کاربری و رمز همان PAKSHOMA_SOAP_URL / PAKSHOMA_USER / PAKSHOMA_PASS هستند.
//
//   تفسیر پاسخ (به‌ترتیب): regexهای بالا ← JSON پاسخ ({Success, Message}، مثل سرویس پلاک) ← متن نتیجه‌ی XML
//   (true/1/ok/تایید = درست ؛ false/0/خطا/اشتباه = نادرست) ← در غیر این صورت «نامشخص» (هیچ‌وقت حدسی تایید/رد نمی‌شود).
// ---------------------------------------------------------------------
const DEFAULT_DELIVERY_PARAMS = "Username={user};Password={pass};Havale={havale};Code={code}";
const IDENT = /^[A-Za-z_][\w.-]*$/;

const rx = (v) => {
  const t = String(v || "").trim();
  if (!t) return null;
  try { return new RegExp(t, "i"); } catch { return null; }
};
const quoteAction = (a) => (String(a).startsWith('"') ? String(a) : `"${a}"`);

// مقادیر .env (اختیاری؛ فقط وقتی که در پنل چیزی ذخیره نشده)
function envDeliveryConfig() {
  const method = (process.env.PAKSHOMA_DELIVERY_METHOD || "").trim();
  const ns = (process.env.PAKSHOMA_DELIVERY_NAMESPACE || "AppService").trim();
  return {
    method, ns,
    soapAction: (process.env.PAKSHOMA_DELIVERY_SOAP_ACTION || "").trim(),
    params: (process.env.PAKSHOMA_DELIVERY_PARAMS || "").trim(),
    okRe: rx(process.env.PAKSHOMA_DELIVERY_OK_REGEX),
    failRe: rx(process.env.PAKSHOMA_DELIVERY_FAIL_REGEX),
  };
}

// تنظیمات نهایی = مقدار ذخیره‌شده در پنل (ردیف PakshomaDeliverySettings) و در نبودش .env.
function resolveDeliveryConfig(row = null) {
  const base = config();
  const env = envDeliveryConfig();
  const r = row || {};
  const url = pakshomaUrl(r.url || base.url);
  const user = String(r.username || base.user || "").trim();
  let pass = "";
  if (r.passwordEnc) {
    try { pass = decryptSecret(r.passwordEnc); } catch { pass = ""; }
  }
  const passFrom = pass ? "panel" : base.pass ? "env" : "none";
  pass = pass || base.pass || "";
  const method = String(r.method || env.method || "").trim();
  const ns = String(r.namespace || env.ns || "AppService").trim();
  const soapAction = quoteAction(String(r.soapAction || env.soapAction || "").trim() || `${ns}/${method}`);
  const params = String(r.params || env.params || "").trim() || DEFAULT_DELIVERY_PARAMS;
  const missing = [];
  if (!/^https?:\/\//i.test(url)) missing.push("آدرس سرویس");
  if (!user) missing.push("نام کاربری");
  if (!pass) missing.push("رمز");
  if (!method) missing.push("نام متد");
  return {
    url, user, pass, passFrom, method, ns, soapAction, params,
    okRe: rx(r.okRegex) || env.okRe, failRe: rx(r.failRegex) || env.failRe,
    timeoutMs: base.timeoutMs, missing, configured: missing.length === 0,
  };
}

let deliveryRowWarned = false;
async function loadDeliveryRow() {
  try {
    const prisma = require("../config/prisma");
    return await prisma.pakshomaDeliverySettings.findUnique({ where: { id: 1 } });
  } catch (err) {
    if (!deliveryRowWarned) {
      deliveryRowWarned = true;
      console.error("⚠️ خواندن تنظیمات تایید کد تحویل ناموفق بود (آیا prisma db push و generate زده شده؟):", String(err.message).split("\n").pop());
    }
    return null;
  }
}

// "Name=value;Name2=value2" -> [[name, value], ...]
function parseDeliveryParams(text) {
  const out = [];
  for (const part of String(text || "").split(/[;\n]+/)) {
    const t = part.trim();
    if (!t) continue;
    const i = t.indexOf("=");
    if (i < 1) throw new Error(`پارامتر «${t}» باید به شکل نام=مقدار باشد.`);
    const name = t.slice(0, i).trim();
    if (!IDENT.test(name)) throw new Error(`نام پارامتر «${name}» نامعتبر است.`);
    out.push([name, t.slice(i + 1).trim()]);
  }
  if (!out.length) throw new Error("حداقل یک پارامتر لازم است.");
  return out;
}

// جاگذاری {نام} با مقدارِ اسکیپ‌شده‌ی XML؛ بخش‌های ثابتِ مقدار هم اسکیپ می‌شوند.
function fillParams(pairs, vars) {
  return pairs.map(([name, value]) => [
    name,
    String(value).split(/(\{\w+\})/).map((p) => {
      const m = /^\{(\w+)\}$/.exec(p);
      return xmlEscape(m ? vars[m[1]] ?? "" : p);
    }).join(""),
  ]);
}

function buildOperationEnvelope({ method, ns, pairs }) {
  if (!IDENT.test(method)) throw new Error("نام متد نامعتبر است.");
  const body = pairs.map(([n, v]) => `      <${n}>${v}</${n}>`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <${method} xmlns="${xmlEscape(ns)}">
${body}
    </${method}>
  </soap:Body>
</soap:Envelope>`;
}

const OK_WORDS = /^(true|1|ok|yes|success|succeeded|valid|correct|تایید|تأیید|تاييد|درست|صحیح|موفق)$/i;
const FAIL_WORDS = /^(false|0|no|fail|failed|invalid|incorrect|wrong|error|نادرست|اشتباه|غلط|رد|مغایرت|ناموفق)$/i;

// پاسخ خام -> { verdict: "OK" | "REJECT" | "UNKNOWN", message }
function interpretDeliveryResponse(text, dc = resolveDeliveryConfig()) {
  const { payload, rest } = splitJsonPrefix(String(text || ""));
  const fields = extractFields(rest);
  const resultText = (fields.find((f) => /result/i.test(f.name)) || fields[0])?.value || "";
  const message = String(payload?.message || (payload ? "" : resultText) || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const hay = [payload?.message, resultText].filter(Boolean).join(" ");
  if (dc.okRe && dc.okRe.test(hay)) return { verdict: "OK", message };
  if (dc.failRe && dc.failRe.test(hay)) return { verdict: "REJECT", message };
  if (payload && typeof payload.success === "boolean") return { verdict: payload.success ? "OK" : "REJECT", message };
  const t = resultText.trim();
  if (OK_WORDS.test(t)) return { verdict: "OK", message };
  if (FAIL_WORDS.test(t)) return { verdict: "REJECT", message };
  return { verdict: "UNKNOWN", message: (message || String(text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 300) };
}

// یک فراخوانی SOAP؛ خطای شبکه Error پرتاب می‌کند، HTTP غیر 2xx / Fault را در خروجی برمی‌گرداند.
async function postSoap({ url, soapAction, envelope, timeoutMs }) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: soapAction },
      body: envelope,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const why = err?.name === "TimeoutError" ? "مهلت پاسخ تمام شد" : err?.cause?.code || err?.cause?.errors?.[0]?.code || err?.message || "خطای شبکه";
    throw new Error(`اتصال به سرویس پاکشوما ناموفق بود (${why}).`);
  }
  const text = await res.text();
  const fault = /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(text)?.[1]?.trim() || null;
  return { httpStatus: res.status, statusText: res.statusText, contentType: res.headers.get("content-type") || "", text, fault, ok: res.ok && !fault };
}

// استفاده‌ی اصلی: تایید کد تحویل یک مرسوله. ورودی: { havale, code, pelak, trackingCode, receiptNumber, bijakNumber,
// invoiceNumber, receiverName, receiverPhone, receiverCity, driverName } (برای جاگذاری در پارامترها).
// verdict: OK | REJECT | UNKNOWN | ERROR (شبکه/HTTP/Fault) | NOT_CONFIGURED | NO_HAVALE
async function verifyDeliveryCode(input) {
  const dc = resolveDeliveryConfig(await loadDeliveryRow());
  if (!dc.configured) {
    return { verdict: "NOT_CONFIGURED", message: `تنظیمات ارسال کد تحویل به پاکشوما کامل نیست (${dc.missing.join("، ")}). از پنل «تست وب‌سرویس پاکشوما» تنظیم کنید.` };
  }
  if (!input?.havale) return { verdict: "NO_HAVALE", message: "شماره حواله‌ی این مرسوله ثبت نشده است." };
  try {
    const vars = { ...input, user: dc.user, pass: dc.pass, date: formatKhoroj(new Date()) };
    const envelope = buildOperationEnvelope({ method: dc.method, ns: dc.ns, pairs: fillParams(parseDeliveryParams(dc.params), vars) });
    const r = await postSoap({ url: dc.url, soapAction: dc.soapAction, envelope, timeoutMs: dc.timeoutMs });
    if (!r.ok) return { verdict: "ERROR", message: `پاسخ خطا از پاکشوما (HTTP ${r.httpStatus})${r.fault ? `: ${r.fault.slice(0, 200)}` : ""}` };
    return interpretDeliveryResponse(r.text, dc);
  } catch (err) {
    console.error("🔑 تایید کد تحویل با پاکشوما:", err.message);
    return { verdict: "ERROR", message: String(err.message || err).slice(0, 300) };
  }
}

// ابزار تست پنل ادمین: با مقدارهای داخل فرم (و در نبودشان، تنظیمات ذخیره‌شده) درخواست می‌فرستد؛ چیزی ذخیره نمی‌شود.
async function testDeliveryCall(over = {}) {
  const dc = resolveDeliveryConfig(await loadDeliveryRow());
  const pick = (v, d) => (String(v ?? "").trim() ? String(v).trim() : d);
  const url = pick(over.url, dc.url);
  const user = pick(over.username, dc.user);
  const pass = over.password ? String(over.password) : dc.pass;
  const method = pick(over.method, dc.method);
  const ns = pick(over.ns, dc.ns);
  const params = pick(over.paramsText, dc.params);
  const action = over.soapAction ? quoteAction(String(over.soapAction).trim()) : over.method || over.ns ? quoteAction(`${ns}/${method}`) : dc.soapAction;
  const dcTest = { ...dc, okRe: rx(over.okRegex) || dc.okRe, failRe: rx(over.failRegex) || dc.failRe };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  if (!/^https?:\/\//i.test(url)) throw bad("آدرس سرویس معتبر نیست (باید با http:// یا https:// شروع شود).");
  if (!method) throw bad("نام متد را وارد کنید.");
  if (!user || !pass) throw bad("نام کاربری و رمز لازم است (در فرم بنویسید یا قبلاً ذخیره کرده باشید).");
  let envelope;
  try {
    const vars = { ...(over.vars || {}), user, pass, date: formatKhoroj(new Date()) };
    envelope = buildOperationEnvelope({ method, ns, pairs: fillParams(parseDeliveryParams(params), vars) });
  } catch (err) {
    throw bad(err.message);
  }
  const secrets = [xmlEscape(pass)];
  const startedAt = Date.now();
  let r;
  try {
    r = await postSoap({ url, soapAction: action, envelope, timeoutMs: dc.timeoutMs });
  } catch (err) {
    return { ok: false, networkError: err.message, url, durationMs: Date.now() - startedAt, ...describeRequest(url, { mode: "soap", headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: action }, body: envelope }, secrets) };
  }
  const { payload, rest } = splitJsonPrefix(r.text);
  const verdict = interpretDeliveryResponse(r.text, dcTest);
  const { rawHead, ...json } = payload || {};
  return {
    ok: r.ok, status: r.httpStatus, statusText: r.statusText, contentType: r.contentType,
    durationMs: Date.now() - startedAt, url, fault: r.fault,
    verdict: r.ok ? verdict.verdict : "ERROR", verdictMessage: verdict.message,
    json: payload ? json : null, fields: extractFields(rest),
    responseXml: payload ? `${rawHead.slice(0, 20000)}\n\n${prettyXml(rest.slice(0, 20000))}` : prettyXml(r.text.slice(0, 200000)),
    ...describeRequest(url, { mode: "soap", headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: action }, body: envelope }, secrets),
  };
}

function testDefaults() {
  const cfg = config();
  return { url: cfg.url, mode: cfg.mode, username: cfg.user, hasPassword: Boolean(cfg.pass), today: formatKhoroj(new Date()) };

}

// آیپی عمومیِ خروجی همین پروسه‌ی Node (همان آیپی‌ای که پاکشوما می‌بیند) از چند سرویس «آیپی من».
async function checkOutboundIp() {
  const services = [
    { name: "api.ipify.org", url: "https://api.ipify.org" },
    { name: "icanhazip.com", url: "https://icanhazip.com" },
    { name: "checkip.amazonaws.com", url: "https://checkip.amazonaws.com" },
    { name: "ipinfo.io", url: "https://ipinfo.io/ip" },
  ];
  const results = await Promise.all(
    services.map(async (svc) => {
      try {
        const r = await fetch(svc.url, { signal: AbortSignal.timeout(7000), headers: { "User-Agent": "curl/8" } });
        const ip = (await r.text()).trim().slice(0, 64);
        if (!r.ok || !/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return { service: svc.name, error: `HTTP ${r.status}` };
        return { service: svc.name, ip };
      } catch (err) {
        return { service: svc.name, error: err?.name === "TimeoutError" ? "timeout" : err?.cause?.code || err?.message || "خطا" };
      }
    })
  );
  return { results, ips: [...new Set(results.filter((r) => r.ip).map((r) => r.ip))] };
}

module.exports = { splitJsonPrefix, unescapeXml, SOAP_ACTION, resolveDeliveryConfig, loadDeliveryRow, DEFAULT_DELIVERY_PARAMS, verifyDeliveryCode, testDeliveryCall, interpretDeliveryResponse, parseDeliveryParams, fillParams, buildOperationEnvelope, checkOutboundIp, testSoapCall, testDefaults, syncParcelVehicle, sendPelak, buildEnvelope, formatKhoroj, isConfigured, isPakshomaPartner };
