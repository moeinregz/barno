import PakshomaLoadBatch from "../components/PakshomaLoadBatch";
import { useEffect, useState } from "react";
import { Send, Copy, Check, FileDown, FilePlus2 } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from "../components/Layout";
import api from "../api/axios";
import JalaliDateInput from "../components/JalaliDateInput";
import { formatIsoDate } from "../stages";

// صفحه‌ی تست دستی وب‌سرویس SOAP پاکشوما (spGetRetailCarrierbarno).
// فیلدها همان‌هایی‌اند که در صفحه‌ی تست خودِ پاکشوما (Invoke) هست؛ درخواست از سمت سرور
// فرستاده می‌شود (مرورگر نمی‌تواند مستقیم به آدرس پاکشوما بزند: CORS / IP داخلی).
const nf = (n) => (n == null || n === "" ? "" : Number(n).toLocaleString("en-US"));

// برچسب فارسی همه‌ی فیلدهایی که پاکشوما می‌فرستد (فیلد ناشناخته هم با نام خودش در انتهای جدول می‌آید).
const FIELD_LABELS = [
  ["Number", "شماره تحویل"], ["OrderNumber", "شماره حواله"], ["Productnumber", "کد محصول (مد محصول)"], ["partname", "نام کالا"],
  ["groupname", "گروه کالا"], ["Quantity", "تعداد"], ["EffectiveNetPrice", "مبلغ"], ["kerayehaml", "کرایه بعهده‌ی"],
  ["GirandehName", "نام گیرنده"], ["telephoneGirandeh", "تلفن گیرنده"], ["Province", "استان"], ["city", "شهر"], ["NeshaniGirandeh", "آدرس گیرنده"],
  ["CarrierName", "شرکت حمل"], ["transportername", "حمل‌کننده"], ["PELAK", "پلاک"], ["VehicleType", "نوع وسیله"],
  ["dateGregorian", "تاریخ (میلادی)"], ["date", "تاریخ (خام)"], ["IssuPermitNumber", "شماره مجوز خروج"], ["Status", "وضعیت"],
  ["ShippingOrderID", "شناسه سفارش حمل"], ["IssuePermitID", "شناسه مجوز خروج"], ["OrderTitrID", "شناسه عنوان سفارش"],
  ["OrderItemID", "شناسه قلم سفارش"], ["InventoryVoucherRef", "مرجع حواله انبار"], ["InventoryVoucherItemID", "شناسه قلم حواله انبار"],
  ["ProvinceID", "شناسه استان"], ["cityID", "شناسه شهر"], ["OrderInfo", "اطلاعات سفارش"],
];
const HIGHLIGHT = new Set(["Productnumber", "kerayehaml"]);

// جدول کامل: هر ردیف دریافتی یک سطر، هر فیلد یک ستون (کد محصول و کرایه پررنگ).
function RawTable({ items }) {
  const known = FIELD_LABELS.map(([k]) => k);
  const extra = [...new Set(items.flatMap((r) => Object.keys(r || {})))].filter((k) => !known.includes(k));
  const cols = [...FIELD_LABELS.filter(([k]) => items.some((r) => r?.[k] !== undefined)), ...extra.map((k) => [k, k])];
  const show = (k, v) => {
    if (v === null || v === undefined || v === "") return "—";
    if (k === "EffectiveNetPrice") return nf(v);
    return typeof v === "object" ? JSON.stringify(v) : String(v).trim();
  };
  return (
    <div className="overflow-auto rounded-xl border border-line max-h-[28rem]">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 sticky top-0">
          <tr>
            <th className="p-2 text-right font-bold text-navy">#</th>
            {cols.map(([k, label]) => (
              <th key={k} className={`p-2 text-right font-bold whitespace-nowrap ${HIGHLIGHT.has(k) ? "bg-amber-100 text-navy" : "text-navy"}`}>
                <div>{label}</div>
                <div className="font-normal text-[10px] text-ink-soft" dir="ltr">{k}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              <td className="p-2 text-ink-soft">{i + 1}</td>
              {cols.map(([k]) => (
                <td key={k} className={`p-2 ${k === "OrderInfo" ? "min-w-[18rem]" : k === "partname" || k === "NeshaniGirandeh" ? "min-w-[12rem]" : "whitespace-nowrap"} ${HIGHLIGHT.has(k) ? "bg-amber-50 font-extrabold text-navy" : ""}`} dir={/^(Productnumber|telephoneGirandeh|PELAK|Number|OrderNumber|dateGregorian|date|EffectiveNetPrice)$/.test(k) ? "ltr" : undefined}>
                  {show(k, r?.[k])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// نمایش کامل پاسخ: گروه‌بندی ردیف‌ها بر اساس «شماره تحویل» (هر ردیف یک قلم کالاست).
function OrderCards({ items }) {
  const [q, setQ] = useState("");
  const groups = [];
  const byKey = new Map();
  for (const it of items) {
    const key = it.Number ?? it.ShippingOrderID ?? `row-${groups.length}`;
    if (!byKey.has(key)) {
      const g = { key, head: it, rows: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    byKey.get(key).rows.push(it);
  }
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? groups.filter((g) =>
        g.rows.some((r) =>
          [r.Number, r.OrderNumber, r.GirandehName, r.telephoneGirandeh, r.city, r.Province, r.partname, r.PELAK]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(needle)
        )
      )
    : groups;
  const totalQty = items.reduce((a, r) => a + (Number(r.Quantity) || 0), 0);

  const Field = ({ label, value, ltr }) =>
    value ? (
      <div className="min-w-0">
        <p className="text-[11px] text-ink-soft">{label}</p>
        <p className="text-sm break-words" dir={ltr ? "ltr" : undefined}>{value}</p>
      </div>
    ) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-accent-soft px-3 py-1 font-bold text-navy">{items.length} ردیف کالا</span>
        <span className="rounded-full bg-accent-soft px-3 py-1 font-bold text-navy">{groups.length} شماره تحویل</span>
        <span className="rounded-full bg-accent-soft px-3 py-1 font-bold text-navy">جمع تعداد: {totalQty}</span>
        <input
          className="input !h-9 !py-1 text-sm flex-1 min-w-[12rem]"
          placeholder="جستجو: نام گیرنده، تلفن، شهر، شماره حواله، کالا..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {shown.length === 0 && <p className="text-sm text-ink-soft">موردی پیدا نشد.</p>}
      {shown.map((g) => {
        const h = g.head;
        return (
          <div key={g.key} className="rounded-xl border border-line p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="text-sm font-extrabold text-navy">شماره تحویل {h.Number}</p>
              {h.dateGregorian && <span className="text-xs text-ink-soft" dir="ltr">{formatIsoDate(h.dateGregorian)}</span>}
              {h.PELAK && <span className="text-xs text-ink-soft" dir="ltr">{h.PELAK}</span>}
              {h.kerayehaml && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-navy">کرایه بعهده‌ی: {h.kerayehaml}</span>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="گیرنده" value={h.GirandehName} />
              <Field label="تلفن" value={h.telephoneGirandeh} ltr />
              <Field label="استان / شهر" value={[h.Province, h.city].filter(Boolean).join(" / ")} />
              <div className="sm:col-span-3"><Field label="آدرس" value={h.NeshaniGirandeh} /></div>
              <Field label="حمل‌کننده" value={h.transportername} />
              <Field label="شرکت حمل" value={h.CarrierName} />
            </div>
            <div className="overflow-auto rounded-lg border border-line">
              <table className="w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    {["کد محصول", "کالا", "گروه", "تعداد", "شماره حواله", "مبلغ"].map((c) => (
                      <th key={c} className="p-2 text-right font-bold text-navy whitespace-nowrap">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r, i) => (
                    <tr key={i} className="border-t border-line align-top">
                      <td className="p-2 whitespace-nowrap font-extrabold text-navy" dir="ltr">{r.Productnumber || "—"}</td>
                      <td className="p-2 min-w-[14rem]">{r.partname}</td>
                      <td className="p-2">{r.groupname}</td>
                      <td className="p-2">{r.Quantity}</td>
                      <td className="p-2 whitespace-nowrap">{r.OrderNumber}</td>
                      <td className="p-2 whitespace-nowrap" dir="ltr">{nf(r.EffectiveNetPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {h.OrderInfo && <p className="text-xs text-ink-soft leading-6 break-words">{h.OrderInfo.trim()}</p>}
            <details className="text-xs">
              <summary className="cursor-pointer text-ink-soft">همه‌ی فیلدهای دریافتی (JSON)</summary>
              <pre dir="ltr" className="mt-2 bg-slate-50 border border-line rounded-lg p-2 overflow-auto max-h-64 whitespace-pre-wrap break-all text-left">
                {JSON.stringify(g.rows, null, 2)}
              </pre>
            </details>
          </div>
        );
      })}
    </div>
  );
}

export default function PakshomaTest() {
  // آدرس سرویس، نام کاربری و رمز ثابت (پیش‌فرض) هستند و روی سرور نگه‌داری می‌شوند؛ فقط تاریخ خروج و پلاک وارد می‌شود. روش ارسال هم فقط SOAP است.
  const [form, setForm] = useState({ dateKhoroj: "", pelak: "" });
  const [defaults, setDefaults] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [result, setResult] = useState(null); // پاسخ سرور
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [ipInfo, setIpInfo] = useState(null);
  const [ipLoading, setIpLoading] = useState(false);

  // ثبت خودکار به‌عنوان فاکتور (اختیاری)
  const [partners, setPartners] = useState([]);
  const [partnerId, setPartnerId] = useState("");
  const [sendSms, setSendSms] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [regResult, setRegResult] = useState(null);
  const [regError, setRegError] = useState(null);

  useEffect(() => {
    api
      .get("/admin/pakshoma-test/defaults")
      .then(({ data }) => {
        setDefaults(data);
        setForm((f) => ({ ...f, dateKhoroj: data.today || "" }));
        if (data.partnerIds?.length) setPartnerId((cur) => cur || String(data.partnerIds[0]));
      })
      .catch(() => {});
    api
      .get("/admin/partners")
      .then(({ data }) => {
        const list = data.partners || [];
        setPartners(list);
        setPartnerId((cur) => cur || String(list.find((p) => /پاکشوما|pakshoma/i.test(p.name))?.id || ""));
      })
      .catch(() => {});
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const canSend = form.dateKhoroj.trim() && form.pelak.trim() && !fetching;
  const items = result?.items || [];

  async function invoke(e) {
    e?.preventDefault();
    setFetching(true);
    setError("");
    setResult(null);
    setRegResult(null);
    setRegError(null);
    try {
      const { data } = await api.post("/admin/pakshoma-test/fetch-load", { dateKhoroj: form.dateKhoroj, pelak: form.pelak });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || "دریافت اطلاعات از سرور ناموفق بود.");
    } finally {
      setFetching(false);
    }
  }

  // خروجی PDF: صفحه‌ی چاپ در تب جدید باز می‌شود و پنجره‌ی «ذخیره به‌صورت PDF» مرورگر خودکار می‌آید.
  function openPdf() {
    try {
      sessionStorage.setItem("pakshomaLoadPrint", JSON.stringify({ items, dateKhoroj: form.dateKhoroj, pelak: form.pelak, fetchedAt: new Date().toISOString() }));
    } catch { /* ignore */ }
    window.open("/pakshoma-load-print", "_blank");
  }

  async function registerInvoice() {
    if (!partnerId) { setRegError({ error: "شرکت پاکشوما را انتخاب کنید." }); return; }
    if (!window.confirm(`این بار (پلاک ${form.pelak}) به‌عنوان یک فاکتور برای شرکت انتخاب‌شده ثبت شود؟`)) return;
    setRegistering(true);
    setRegError(null);
    setRegResult(null);
    try {
      const { data } = await api.post("/admin/pakshoma-test/register-load", {
        dateKhoroj: form.dateKhoroj, pelak: form.pelak, partnerCompanyId: Number(partnerId), sendSms,
      });
      setRegResult(data);
    } catch (err) {
      setRegError(err.response?.data || { error: "ثبت فاکتور ناموفق بود." });
    } finally {
      setRegistering(false);
    }
  }

  async function checkIp() {
    setIpLoading(true);
    setIpInfo(null);
    try {
      const { data } = await api.get("/admin/pakshoma-test/my-ip");
      setIpInfo(data);
    } catch (err) {
      setIpInfo({ results: [], ips: [], failed: err.response?.data?.error || "دریافت آیپی ناموفق بود." });
    } finally {
      setIpLoading(false);
    }
  }

  async function copy(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* ignore */
    }
  }

  const CodeBox = ({ id, title, text }) => (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-sm font-bold text-navy">{title}</p>
        <button type="button" onClick={() => copy(id, text)} className="text-xs text-ink-soft hover:text-navy flex items-center gap-1">
          {copied === id ? <Check size={14} /> : <Copy size={14} />} {copied === id ? "کپی شد" : "کپی"}
        </button>
      </div>
      <pre dir="ltr" className="text-xs leading-5 bg-slate-50 border border-line rounded-xl p-3 overflow-auto max-h-96 whitespace-pre-wrap break-all text-left">
        {text}
      </pre>
    </div>
  );

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <Send size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-navy">وب‌سرویس پاکشوما</h1>
            <p className="text-xs text-ink-soft mt-0.5">
              تاریخ خروج و پلاک را وارد کنید؛ اطلاعات بار از پاکشوما (SOAP) گرفته می‌شود. بعد می‌توانید PDF بگیرید یا (اختیاری) آن را به‌عنوان فاکتور برای شرکت پاکشوما ثبت کنید.
            </p>
          </div>
        </div>

        <form onSubmit={invoke} className="card p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-line px-3 py-2 text-xs text-ink-soft leading-6">
            آدرس و حساب سرویس ثابت است:{" "}
            <span dir="ltr" className="font-bold text-navy break-all">{defaults?.url || "..."}</span>
            {" — "}کاربر <span dir="ltr" className="font-bold text-navy">{defaults?.username || "..."}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-bold text-navy mb-1">تاریخ خروج</label>
              <JalaliDateInput value={form.dateKhoroj} onChange={(v) => setForm((f) => ({ ...f, dateKhoroj: v }))} />
              <p className="text-[11px] text-ink-soft mt-1">تاریخ شمسی انتخاب می‌شود؛ به پاکشوما به‌صورت میلادی <span dir="ltr" className="font-bold">{form.dateKhoroj || "—"}</span> ارسال می‌شود.</p>
            </div>
            <div>
              <label className="block text-sm font-bold text-navy mb-1">پلاک</label>
              <input className="input" dir="ltr" placeholder="67ع661-55" value={form.pelak} onChange={set("pelak")} />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={!canSend} className="btn-primary min-h-[44px] px-8 disabled:opacity-40">
              {fetching ? "در حال دریافت..." : "دریافت اطلاعات بار"}
            </button>
          </div>
        </form>

        <PakshomaLoadBatch renderItems={(items) => <RawTable items={items} />} />

        {error && <div className="card p-4 border-2 border-danger/40 text-sm text-danger leading-6">{error}</div>}

        {result && (
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full px-3 py-1 text-sm font-extrabold text-white bg-success" dir="ltr">HTTP {result.status}</span>
              <span className="text-xs text-ink-soft">{result.durationMs} ms</span>
              {result.sync && <span className="text-xs">به‌روزشده {result.sync.updated} · پیدا نشد {result.sync.unmatched} · نیاز به بررسی {result.sync.ambiguous}</span>}
              {result.message ? <span className="text-xs text-ink-soft" dir="ltr">{result.message}</span> : null}
            </div>

            {items.length === 0 ? (
              <p className="text-sm text-ink-soft leading-6">
                سرویس با موفقیت پاسخ داد ولی برای این تاریخ و پلاک بازدهی نداشت. تاریخ و پلاک را بررسی کنید.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-slate-50 p-3">
                  <button type="button" onClick={openPdf} className="btn-primary min-h-[42px] px-5 inline-flex items-center gap-2">
                    <FileDown size={16} /> دریافت PDF
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-bold text-navy">جدول کامل اطلاعات دریافتی (همه‌ی فیلدها)</p>
                  <RawTable items={items} />
                </div>

                <OrderCards items={items} />

                <div className="rounded-xl border-2 border-dashed border-line p-4 space-y-3">
                  <div>
                    <p className="text-sm font-bold text-navy">ثبت خودکار به‌عنوان فاکتور (اختیاری)</p>
                    <p className="text-xs text-ink-soft mt-1 leading-6">
                      با زدن دکمه، این بار به‌صورت یک فاکتور در پنل شرکت انتخاب‌شده ثبت می‌شود (هر شماره حواله یک گیرنده). حواله‌ای که قبلاً ثبت شده باشد دوباره ثبت نمی‌شود.
                    </p>
                    <details className="text-[11px] text-ink-soft leading-6">
                      <summary className="cursor-pointer font-bold text-navy">هر فیلد کجای فاکتور ثبت می‌شود؟</summary>
                      <ul className="mt-1 list-disc pr-5 space-y-0.5">
                        <li>گیرنده: نام، تلفن، شهر و آدرس ← مشخصات گیرنده</li>
                        <li>شماره حواله ← شماره حواله (و کد رهگیری طبق تنظیم شرکت)؛ کد مشتری از اطلاعات سفارش</li>
                        <li>کد محصول، نام کالا، تعداد و مبلغ ← هر قلم کالا (ستون کد محصول)</li>
                        <li>کرایه بعهده‌ی «شرکت» ← پیش‌کرایه | «مشتری» ← پس‌کرایه</li>
                        <li>شرکت حمل ← باربری، پلاک ← پلاک ماشین، تاریخ خروج ← تاریخ ارسال</li>
                        <li>شماره تحویل، شماره مجوز خروج، حمل‌کننده، گروه کالا و اطلاعات سفارش ← یادداشت مرسوله</li>
                      </ul>
                    </details>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 items-end">
                    <div>
                      <label className="block text-xs font-bold text-navy mb-1">شرکت (پاکشوما)</label>
                      <select className="input" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
                        <option value="">— انتخاب کنید —</option>
                        {partners.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-ink-soft">
                      <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} />
                      ارسال پیامک ثبت به گیرندگان
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button type="button" onClick={registerInvoice} disabled={registering || !partnerId} className="btn-accent min-h-[42px] px-5 inline-flex items-center gap-2 disabled:opacity-40">
                      <FilePlus2 size={16} /> {registering ? "در حال ثبت..." : "ثبت به‌عنوان فاکتور"}
                    </button>
                  </div>
                  {regResult && (
                    <div className="rounded-lg bg-success/10 p-3 text-sm text-success leading-6">
                      فاکتور {regResult.invoiceNumber} ثبت شد ({regResult.created} گیرنده{regResult.skipped ? `، ${regResult.skipped} حواله‌ی تکراری رد شد` : ""}).{" "}
                      <Link to={`/invoices/${regResult.invoiceId}`} className="underline font-bold">مشاهده فاکتور</Link>
                    </div>
                  )}
                  {regError && (
                    <div className="rounded-lg bg-danger/10 p-3 text-sm text-danger leading-6">
                      {regError.error}{" "}
                      {regError.existingInvoiceId && <Link to={`/invoices/${regError.existingInvoiceId}`} className="underline font-bold">مشاهده فاکتور قبلی</Link>}
                    </div>
                  )}
                </div>
              </>
            )}

            {result.raw && (
              <details className="text-xs">
                <summary className="cursor-pointer text-ink-soft">پاسخ خام سرویس</summary>
                <div className="mt-2"><CodeBox id="res" title="پاسخ خام (Response)" text={result.raw} /></div>
              </details>
            )}
          </div>
        )}

        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-navy">آیپی خروجی این سرور</p>
              <p className="text-xs text-ink-soft mt-0.5">همان آیپی‌ای که پاکشوما از درخواست‌های این برنامه می‌بیند؛ برای مجاز کردن در فایروال آن‌ها.</p>
            </div>
            <button type="button" onClick={checkIp} disabled={ipLoading} className="btn-ghost min-h-[40px] px-4 disabled:opacity-40">
              {ipLoading ? "در حال بررسی..." : "نمایش آیپی خروجی"}
            </button>
          </div>
          {ipInfo?.failed && <p className="text-sm text-danger">{ipInfo.failed}</p>}
          {ipInfo && !ipInfo.failed && (
            <div className="space-y-2">
              {ipInfo.ips.length === 0 ? (
                <p className="text-sm text-danger">هیچ‌کدام از سرویس‌ها جواب ندادند (ممکن است ترافیک خروجی سرور بسته باشد).</p>
              ) : (
                <p className="text-sm">
                  آیپی خروجی: {ipInfo.ips.map((ip) => (
                    <span key={ip} dir="ltr" className="inline-block mx-1 rounded-lg bg-accent-soft px-2 py-0.5 font-extrabold text-navy">{ip}</span>
                  ))}
                  {ipInfo.ips.length > 1 && <span className="text-xs text-danger"> — چند آیپی متفاوت دیده شد، به پشتیبانی هاست اطلاع دهید.</span>}
                </p>
              )}
              <div className="text-xs text-ink-soft space-y-0.5" dir="ltr">
                {ipInfo.results.map((r) => (
                  <div key={r.service}>{r.service}: {r.ip || `✗ ${r.error}`}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
