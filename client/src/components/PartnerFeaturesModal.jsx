import { useState } from "react";
import { X, Save, RefreshCw } from "lucide-react";
import api from "../api/axios";

const SOURCES = [
  { value: "NONE", label: "ندارد (فقط وقتی خود شرکت یا ادمین بنویسد)" },
  { value: "RECEIPT_NUMBER", label: "همان «شماره رسید» مرسوله" },
  { value: "INVOICE_NUMBER", label: "همان «شماره فاکتور»" },
];

// تنظیمات ویژه‌ی هر شرکت: API اطلاعات حمل، کد تحویل (تایید خودکار با پاکشوما)، برچسب کرایه و «شماره حواله به‌عنوان کد پیگیری».
export default function PartnerFeaturesModal({ partner, onClose, onSaved }) {
  const [defaults,setDefaults]=useState(null);
  const [labelApiEnabled, setLabelApiEnabled] = useState(Boolean(partner.labelApiEnabled));
  const [deliveryCodeEnabled, setDeliveryCodeEnabled] = useState(Boolean(partner.deliveryCodeEnabled));
  const [havaleSource, setHavaleSource] = useState(partner.havaleSource || "NONE");
  const [havaleAsTracking, setHavaleAsTracking] = useState(Boolean(partner.havaleAsTracking));
  const [freightPayerLabels, setFreightPayerLabels] = useState(Boolean(partner.freightPayerLabels));
  const [showPakshomaCodes, setShowPakshomaCodes] = useState(Boolean(partner.showPakshomaCodes));
  const [showReceiverConfirm, setShowReceiverConfirm] = useState(Boolean(partner.showReceiverConfirm));
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [msg, setMsg] = useState(null);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      await api.patch(`/admin/partners/${partner.id}`, { defaults, labelApiEnabled, deliveryCodeEnabled, havaleSource, havaleAsTracking, freightPayerLabels, showPakshomaCodes, showReceiverConfirm });
      setMsg({ ok: true, text: "ذخیره شد. این تنظیمات برای فاکتورهای جدید اعمال می‌شود." });
      onSaved?.();
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.error || "ذخیره ناموفق بود." });
    } finally {
      setSaving(false);
    }
  }

  async function applyToOld() {
    if (!window.confirm("شماره حواله و کد رهگیری همه‌ی فاکتورهای قبلی این شرکت هم طبق تنظیمات بالا تغییر کند؟ (کدهای رهگیری قبلی که تغییر کنند دیگر کار نمی‌کنند.)")) return;
    setApplying(true);
    setMsg(null);
    try {
      await save();
      const { data } = await api.post(`/admin/partners/${partner.id}/apply-havale`);
      setMsg({ ok: true, text: `${data.checked.toLocaleString("en-US")} مرسوله بررسی و ${data.changed.toLocaleString("en-US")} مرسوله به‌روزرسانی شد.` });
      onSaved?.();
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.error || "اعمال ناموفق بود." });
    } finally {
      setApplying(false);
    }
  }

  const check = (checked, onChange, title, hint) => (
    <label className="flex items-start gap-3 rounded-xl border border-line px-4 py-3 cursor-pointer hover:bg-bg">
      <input type="checkbox" className="mt-1 h-4 w-4 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-bold text-navy text-sm">{title}</span>
        <span className="block text-xs text-ink-soft mt-0.5 leading-5">{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-navy-darker/60 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-extrabold text-navy text-lg">تنظیمات ویژه‌ی «{partner.name}»</h2>
          <button type="button" onClick={onClose} className="text-ink-soft hover:text-danger" aria-label="بستن"><X size={18} /></button>
        </div>

        <fieldset className="grid grid-cols-3 gap-2 text-sm"><legend className="font-bold mb-2">پیش‌فرض فاکتور و مشتری</legend>
          {Object.entries({defFreight:["کرایه","PREPAID","پیش‌کرایه","POSTPAID","پس‌کرایه"],defDelivery:["تحویل","AT_TERMINAL","باربری","AT_ADDRESS","محل"],defInsurance:["بیمه","NORMAL","عادی","GOLD","طلایی"]}).map(([key,[label,a,b,c,d]])=>
            <label key={key}>{label}<select className="input" value={(defaults||partner.defaults)?.[key]||""} onChange={e=>setDefaults({...defaults||partner.defaults,[key]:e.target.value})}><option value="">عمومی</option><option value={a}>{b}</option><option value={c}>{d}</option></select></label>)}
        </fieldset>
        {check(labelApiEnabled, setLabelApiEnabled, "API اطلاعات حمل (برچسب بیجک)", "شرکت با کلید API خودش اطلاعات بیجک (شامل کالا) گیرنده‌ها را با شماره حواله دریافت می‌کند: GET /api/partner/bijak/:havale")}
        {check(deliveryCodeEnabled, setDeliveryCodeEnabled, "سیستم کد تحویل", "تحویل‌دهنده‌ی ما کدِ گرفته‌شده از گیرنده را با شماره حواله ثبت می‌کند و همان لحظه کد به وب‌سرویس پاکشوما فرستاده می‌شود؛ پاسخ درست/نادرست پاکشوما خودکار ثبت می‌شود (بدون تایید دستی). فقط برای شرکت پاکشوما روشن کنید.")}

        {check(freightPayerLabels, setFreightPayerLabels, "نمایش کرایه به‌صورت «شرکت / مشتری»", "به‌جای «پیش‌کرایه» نوشته می‌شود «شرکت» و به‌جای «پس‌کرایه» نوشته می‌شود «مشتری» (جدول‌ها، رسید، چاپ، خروجی اکسل و فرم‌های همین شرکت). فقط متن نمایشی عوض می‌شود.")}
        {check(showPakshomaCodes, setShowPakshomaCodes, "نمایش «کد مشتری / کد محصول»", "ستون‌های کد مشتری و کد محصول در جدول گیرنده‌ها نشان داده می‌شود، و کد مشتری، کد استان/شهر، کد و نام محصول در وب‌سرویس حواله می‌آید. مقدارها از فاکس‌پرو (FactorsGir.CodeGirSherkat و FactorsRiz.CodeKalaSherkat) می‌آید.")}
        {check(showReceiverConfirm, setShowReceiverConfirm, "نمایش «تایید دریافت توسط گیرنده»", "وقتی گیرنده در صفحه‌ی لینک پیامک «بار به دستم رسید» را بزند، همین شرکت در جدول گیرنده‌ها و جزئیات فاکتور برچسب «تایید گیرنده» با تاریخ تایید می‌بیند.")}

        <div className="rounded-xl border border-line px-4 py-3 space-y-3">
          <p className="font-bold text-navy text-sm">شماره حواله</p>
          <div>
            <label className="label">شماره حواله از کجا می‌آید؟</label>
            <select className="input" value={havaleSource} onChange={(e) => setHavaleSource(e.target.value)}>
              {SOURCES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          {check(havaleAsTracking, setHavaleAsTracking, "شماره حواله = کد پیگیری (رهگیری)", "کد رهگیری همه‌ی گیرنده‌ها و فاکتورهای این شرکت همان شماره حواله می‌شود. اگر یک حواله چند گیرنده داشته باشد، به ترتیب «-۲»، «-۳» ... به آخرش اضافه می‌شود.")}
        </div>

        {labelApiEnabled && (
          <div className="rounded-xl bg-bg px-4 py-3 text-xs leading-6">
            <p className="font-bold text-navy mb-1">نمونه‌ی فراخوانی (وب‌سرویس بیجک با شماره حواله)</p>
            <pre dir="ltr" className="whitespace-pre-wrap break-all text-[11px] text-ink-soft">{`curl -H "X-API-Key: ${partner.apiKey || "YOUR_KEY"}" \\
  "${window.location.origin}/api/partner/bijak/123456"`}</pre>
            <p className="text-ink-soft mt-1">مستند کامل برای تحویل به شرکت: docs/PAKSHOMA-BIJAK-API.md</p>
          </div>
        )}

        {msg && <p className={`text-sm font-bold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={saving || applying} onClick={save} className="btn-primary min-h-[44px]">
            <Save size={15} /> {saving ? "در حال ذخیره..." : "ذخیره"}
          </button>
          <button type="button" disabled={saving || applying || havaleSource === "NONE"} onClick={applyToOld} className="btn-ghost border border-line min-h-[44px] disabled:opacity-40" title="اول منبع شماره حواله را انتخاب کنید">
            <RefreshCw size={15} /> {applying ? "در حال اعمال..." : "ذخیره و اعمال روی فاکتورهای قبلی"}
          </button>
        </div>
      </div>
    </div>
  );
}
