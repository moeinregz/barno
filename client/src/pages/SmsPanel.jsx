import { useEffect, useState, useCallback, useRef } from "react";
import { MessageSquare, Save, Building2, Power } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { SMS_SLOTS, SMS_GROUP_TITLES, SMS_VARIANTS, formatDate } from "../stages";

const dkey = (stage, variant = "DEFAULT") => `${stage}|${variant}`;

// پنل مدیریت متن پیامکِ هر مرحله (۱ تا ۴). دو حالت دارد:
//  - «پیش‌فرض کلی» (هیچ شرکتی انتخاب نشده): متنی که برای همه‌ی شرکت‌ها
//    اعمال می‌شود مگر خودشان override مخصوص داشته باشند.
//  - یک شرکت خاص انتخاب شده: متن مخصوص همان شرکت برای هر مرحله (خالی =
//    یعنی این شرکت override ندارد و از پیش‌فرض کلی استفاده می‌شود).
export default function SmsPanel() {
  const [companies, setCompanies] = useState([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState(""); // "" = پیش‌فرض کلی
  const [, setTemplates] = useState([]); // همه‌ی قالب‌ها (کلی + override همه‌ی شرکت‌ها) - نسخه‌ی کاری در templatesRef است
  const templatesRef = useRef([]);
  const [draftSeed, setDraftSeed] = useState(0); // فقط با بارگذاری کامل یا عوض‌شدن شرکت، فرم‌ها از نو پر می‌شوند
  const [drafts, setDrafts] = useState({}); // "stage|variant" -> { message, isActive }
  const [loading, setLoading] = useState(true);
  const [savingStage, setSavingStage] = useState(null);

  // کلید اصلی: روشن/خاموش‌کردن کل ارسال پیامک + تاریخ شروع پیامک فاکتورهای فاکس‌پرو
  const [master, setMaster] = useState(null); // { enabled, foxproStartAt, envEnabled }
  const [masterSaving, setMasterSaving] = useState(false);

  const loadMaster = useCallback(async () => {
    try {
      const { data } = await api.get("/sms/master");
      setMaster(data);
    } catch {
      /* نمایش این کادر حیاتی نیست */
    }
  }, []);

  useEffect(() => {
    loadMaster();
  }, [loadMaster]);

  async function saveMaster(patch) {
    setMasterSaving(true);
    try {
      const { data } = await api.put("/sms/master", patch);
      setMaster(data);
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره ناموفق بود.");
    } finally {
      setMasterSaving(false);
    }
  }

  // پیامک آزمایشی: نتیجه و علت نرفتن را همان‌جا نشان می‌دهد
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await api.post("/sms/test", { phone: testPhone });
      setTestResult({ ok: data.sent, text: data.explanation, detail: data.detail });
    } catch (err) {
      setTestResult({ ok: false, text: err.response?.data?.error || "ارسال آزمایشی ناموفق بود." });
    } finally {
      setTesting(false);
    }
  }

  // تست «تایید تحویل»: پیامک واقعی «رسید به مقصد» با لینک تایید
  const [cPhone, setCPhone] = useState("");
  const [cCode, setCCode] = useState("");
  const [cBusy, setCBusy] = useState(false);
  const [cResult, setCResult] = useState(null);
  async function sendConfirmTest() {
    if (cCode.trim() && !window.confirm("با کد رهگیری، لینک همان بار واقعی ساخته می‌شود و اگر گیرنده «به دستم رسید» را بزند آن بار واقعاً تحویل‌شده ثبت می‌شود. ادامه می‌دهید؟")) return;
    setCBusy(true); setCResult(null);
    try {
      const { data } = await api.post("/sms/test-confirm", { phone: cPhone, trackingCode: cCode });
      setCResult({ ok: data.sent, text: data.explanation, detail: data.detail, message: data.message, link: data.link, real: data.real });
    } catch (err) {
      setCResult({ ok: false, text: err.response?.data?.error || "ارسال آزمایشی ناموفق بود." });
    } finally { setCBusy(false); }
  }

  const [suffixCompanies, setSuffixCompanies] = useState([]);
  const [globalSuffix, setGlobalSuffix] = useState("");
  const [suffixSaving, setSuffixSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [companiesRes, templatesRes, suffixRes] = await Promise.all([
        api.get("/admin/partners"),
        api.get("/sms/templates"),
        api.get("/sms/suffix-settings"),
      ]);
      setCompanies(companiesRes.data.items || companiesRes.data.partners || []);
      const items = templatesRes.data.items || [];
      templatesRef.current = items;
      setTemplates(items);
      setDraftSeed((n) => n + 1);
      setSuffixCompanies(suffixRes.data.companies || []);
      setGlobalSuffix(suffixRes.data.globalSuffix || "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // فرم هر ۴ مرحله فقط وقتی از روی قالب‌های ذخیره‌شده پر می‌شود که شرکت عوض شود یا
  // بارگذاری کامل انجام شود - نه بعد از ذخیره‌ی یک مرحله، تا متن‌های ذخیره‌نشده‌ی
  // مرحله‌های دیگر پاک نشوند و کل صفحه رفرش نشود.
  useEffect(() => {
    const companyId = selectedCompanyId ? Number(selectedCompanyId) : null;
    const next = {};
    for (const s of SMS_SLOTS) {
      for (const v of ["DEFAULT", ...SMS_VARIANTS.map((x) => x.key)]) {
        const existing = templatesRef.current.find(
          (t) => t.stage === s.stage && (t.variant || "DEFAULT") === v && (t.partnerCompanyId || null) === companyId
        );
        next[dkey(s.stage, v)] = { message: existing?.message || "", isActive: existing?.isActive ?? true };
      }
    }
    setDrafts(next);
  }, [selectedCompanyId, draftSeed]);

  async function handleSaveStage(stage, variant = "DEFAULT") {
    const key = dkey(stage, variant);
    const draft = drafts[key];
    const isCompany = Boolean(selectedCompanyId);
    if (!draft?.message?.trim() && !isCompany && variant === "DEFAULT") {
      alert("متن پیش‌فرض کلی نمی‌تواند خالی باشد.");
      return;
    }
    setSavingStage(key);
    try {
      const { data } = await api.put("/sms/templates", {
        stage,
        variant,
        partnerCompanyId: selectedCompanyId || undefined,
        message: draft.message,
        isActive: draft.isActive,
      });
      // فقط همین یک قالب را در لیست محلی جایگزین/حذف می‌کنیم؛ بقیه‌ی فرم‌ها دست‌نخورده می‌مانند.
      const companyId = selectedCompanyId ? Number(selectedCompanyId) : null;
      const rest = templatesRef.current.filter(
        (t) => !(t.stage === stage && (t.variant || "DEFAULT") === variant && (t.partnerCompanyId || null) === companyId)
      );
      const updated = data.template ? [...rest, data.template] : rest;
      templatesRef.current = updated;
      setTemplates(updated);
      if (!data.template) {
        // override شرکت حذف شد: همین مرحله خالی بماند (یعنی از پیش‌فرض کلی استفاده می‌شود)
        setDrafts((d) => ({ ...d, [key]: { message: "", isActive: true } }));
      }
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره ناموفق بود.");
    } finally {
      setSavingStage(null);
    }
  }

  async function handleSaveGlobalSuffix() {
    setSuffixSaving(true);
    try {
      await api.put("/sms/suffix-settings", { globalSuffix });
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره ناموفق بود.");
    } finally {
      setSuffixSaving(false);
    }
  }

  async function toggleCompanySuffix(id, enabled) {
    setSuffixCompanies((list) => list.map((c) => (c.id === id ? { ...c, smsSuffixEnabled: enabled } : c)));
    try {
      await api.patch(`/sms/companies/${id}/suffix`, { enabled });
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره ناموفق بود.");
      await load();
    }
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <MessageSquare size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-navy">پنل SMS</h1>
            <p className="text-xs text-ink-soft mt-0.5">
              متن پیامکِ هر مرحله از مرسوله را مدیریت کنید - می‌توانید برای هر شرکت همکار جدا هم تنظیم کنید. پیامک هر مرحله فقط برای «گیرنده‌ی بار» (شماره‌ی ثبت‌شده روی خود مرسوله) ارسال می‌شود، نه برای خود شرکت همکار.
            </p>
          </div>
        </div>

        {/* ── کلید اصلی ارسال پیامک ── */}
        {master && (
          <div className={`card p-5 border-2 ${master.enabled ? "border-success/40" : "border-danger/40"}`}>
            <div className="flex flex-wrap items-center gap-4">
              <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white ${master.enabled ? "bg-success" : "bg-danger"}`}>
                <Power size={26} />
              </span>
              <div className="flex-1 min-w-[200px]">
                <p className="font-black text-navy text-lg leading-tight">
                  ارسال پیامک: {master.enabled ? "فعال" : "غیرفعال"}
                </p>
                <p className="text-xs text-ink-soft mt-1">
                  {master.enabled
                    ? "پیامک مرحله‌ی مرسوله‌ها و اطلاع‌رسانی‌ها طبق متن‌های پایین ارسال می‌شود."
                    : "هیچ پیامکی (مرحله، تیکت و ...) ارسال نمی‌شود تا دوباره فعالش کنید."}
                </p>
                {!master.envEnabled && (
                  <p className="text-xs text-danger mt-1">
                    توجه: روی سرور SMS_ENABLED=true تنظیم نشده؛ تا آن را در .env روشن نکنید، حتی با فعال بودن این کلید پیامکی ارسال نمی‌شود.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={masterSaving}
                onClick={() => saveMaster({ enabled: !master.enabled })}
                className={`min-h-[52px] rounded-xl px-6 text-base font-extrabold text-white disabled:opacity-60 ${master.enabled ? "bg-danger hover:opacity-90" : "bg-success hover:opacity-90"}`}
              >
                {masterSaving ? "..." : master.enabled ? "غیرفعال کردن" : "فعال کردن"}
              </button>
            </div>

            <div className="mt-4 pt-4 border-t border-line flex flex-wrap items-center gap-3 text-sm">
              <p className="text-ink-soft flex-1 min-w-[220px]">
                فاکتورهای واردشده از فاکس‌پرو فقط اگر تاریخ ثبتشان از{" "}
                <b className="text-navy">{formatDate(master.foxproStartAt)}</b> به بعد باشد پیامک می‌گیرند؛ فاکتورهای قدیمی‌تر پیامک نمی‌گیرند.
              </p>
              <button
                type="button"
                disabled={masterSaving}
                onClick={() => {
                  if (window.confirm("تاریخ شروع پیامک فاکس‌پرو روی امروز تنظیم شود؟ فاکتورهای قبل از امروز پیامک نمی‌گیرند.")) saveMaster({ foxproStartFromNow: true });
                }}
                className="btn-ghost border border-line"
              >
                شروع از امروز
              </button>
            </div>
            <div className="mt-4 pt-4 border-t border-line">
              <p className="text-sm font-bold text-navy mb-2">ارسال پیامک آزمایشی</p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  className="input !w-auto min-w-[200px]"
                  dir="ltr"
                  placeholder="09123456789"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                />
                <button type="button" disabled={testing || !testPhone.trim()} onClick={sendTest} className="btn-primary min-h-[44px] disabled:opacity-40">
                  {testing ? "در حال ارسال..." : "ارسال آزمایشی"}
                </button>
              </div>
              {testResult && (
                <p className={`text-sm mt-2 leading-6 ${testResult.ok ? "text-success" : "text-danger"}`}>
                  {testResult.text}
                  {testResult.detail && <span className="block text-xs text-ink-soft break-all">{testResult.detail}</span>}
                </p>
              )}
            </div>
            <div className="mt-4 pt-4 border-t border-line">
              <p className="text-sm font-bold text-navy mb-1">تست «تایید تحویل» (پیامک «رسید به مقصد» با لینک تایید)</p>
              <p className="text-xs text-ink-soft mb-2 leading-6">شماره‌ی خودتان را بدهید. اگر کد رهگیری ننویسید، لینکِ آزمایشی ساخته می‌شود که دکمه‌ی «بار به دستم رسید» را می‌شود زد بدون اینکه چیزی در سیستم ثبت شود. اگر کد رهگیری یک بار واقعی را بنویسید، لینک همان بار ساخته می‌شود.</p>
              <div className="flex flex-wrap items-center gap-3">
                <input className="input !w-auto min-w-[180px]" dir="ltr" placeholder="09123456789" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
                <input className="input !w-auto min-w-[180px]" dir="ltr" placeholder="کد رهگیری (اختیاری)" value={cCode} onChange={(e) => setCCode(e.target.value)} />
                <button type="button" disabled={cBusy || !cPhone.trim()} onClick={sendConfirmTest} className="btn-primary min-h-[44px] disabled:opacity-40">
                  {cBusy ? "در حال ارسال..." : "ارسال پیامک تست تایید"}
                </button>
              </div>
              {cResult && (
                <div className={`text-sm mt-2 leading-6 ${cResult.ok ? "text-success" : "text-danger"}`}>
                  {cResult.text}
                  {cResult.detail && <span className="block text-xs text-ink-soft break-all">{cResult.detail}</span>}
                  {cResult.message && (
                    <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-accent-soft p-3 text-xs text-navy font-sans">{cResult.message}</pre>
                  )}
                  {cResult.link && <a href={cResult.link} target="_blank" rel="noreferrer" className="block text-xs text-teal underline break-all" dir="ltr">{cResult.link}</a>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── متن هر مرحله ── */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Building2 size={15} className="text-ink-soft" />
            <label className="label !mb-0">شرکت:</label>
            <select
              className="input w-auto"
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
            >
              <option value="">پیش‌فرض کلی (همه‌ی شرکت‌ها)</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {loading && <p className="text-sm text-ink-soft">در حال بارگذاری...</p>}

          {!loading &&
            SMS_SLOTS.map((s, idx) => (
              <div key={s.stage} className="border-t border-line pt-4 first:border-t-0 first:pt-0">
                {(idx === 0 || SMS_SLOTS[idx - 1].group !== s.group) && (
                  <p className="text-xs font-extrabold text-brand mb-3">{SMS_GROUP_TITLES[s.group]}</p>
                )}
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-bold text-navy">{s.title}</p>
                  <label className="flex items-center gap-1.5 text-xs text-ink-soft cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-teal"
                      checked={drafts[dkey(s.stage)]?.isActive ?? true}
                      onChange={(e) =>
                        setDrafts((d) => ({ ...d, [dkey(s.stage)]: { ...d[dkey(s.stage)], isActive: e.target.checked } }))
                      }
                    />
                    ارسال فعال باشد
                  </label>
                </div>
                {s.hint && <p className="text-[11px] text-ink-soft mb-1.5">{s.hint}</p>}
                <textarea
                  className="input min-h-[70px]"
                  placeholder={
                    selectedCompanyId
                      ? "خالی بگذارید تا از پیش‌فرض کلی استفاده شود..."
                      : "متن پیامک... می‌توانید از {trackingCode} {city} {receiverName} {bijakNumber} {confirmLink} {paymentMethod} {deliveryMethod} {amount} استفاده کنید"
                  }
                  value={drafts[dkey(s.stage)]?.message || ""}
                  onChange={(e) =>
                    setDrafts((d) => ({ ...d, [dkey(s.stage)]: { ...d[dkey(s.stage)], message: e.target.value } }))
                  }
                />
                <button
                  onClick={() => handleSaveStage(s.stage)}
                  disabled={savingStage === dkey(s.stage)}
                  className="btn-primary text-xs mt-2"
                >
                  <Save size={14} /> ذخیره متن ({s.short})
                </button>

                {/* متن‌های اختصاصی: فقط وقتی استفاده می‌شوند که نوع کرایه / نحوه‌ی تحویل مرسوله با آن بخواند */}
                <details className="mt-3 rounded-lg border border-line bg-bg/50 px-3 py-2" open={SMS_VARIANTS.some((v) => drafts[dkey(s.stage, v.key)]?.message)}>
                  <summary className="cursor-pointer text-xs font-bold text-navy">
                    متن جدا برای پیش‌کرایه / پس‌کرایه و تحویل در باربری / تحویل در محل (اختیاری)
                  </summary>
                  <p className="text-[11px] text-ink-soft mt-2 mb-3">
                    اولویت: ترکیبی ← نحوه‌ی تحویل ← نوع کرایه ← متن بالا. هر کدام را خالی بگذارید یعنی نداشته باشد. متغیر {"{amount}"} مبلغ کل گیرنده است.
                  </p>
                  <div className="space-y-3">
                    {SMS_VARIANTS.map((v) => {
                      const k = dkey(s.stage, v.key);
                      return (
                        <div key={v.key}>
                          <div className="flex items-center justify-between mb-1">
                            <p className="text-xs font-bold text-ink">{v.label}</p>
                            <label className="flex items-center gap-1.5 text-[11px] text-ink-soft cursor-pointer">
                              <input
                                type="checkbox"
                                className="h-3.5 w-3.5 accent-teal"
                                checked={drafts[k]?.isActive ?? true}
                                onChange={(e) => setDrafts((d) => ({ ...d, [k]: { ...d[k], isActive: e.target.checked } }))}
                              />
                              فعال
                            </label>
                          </div>
                          <textarea
                            className="input min-h-[56px] text-sm"
                            placeholder="خالی = برای این حالت متن جدا ندارد"
                            value={drafts[k]?.message || ""}
                            onChange={(e) => setDrafts((d) => ({ ...d, [k]: { ...d[k], message: e.target.value } }))}
                          />
                          <button onClick={() => handleSaveStage(s.stage, v.key)} disabled={savingStage === k} className="btn-primary text-[11px] mt-1.5">
                            <Save size={12} /> ذخیره ({v.label})
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </details>
              </div>
            ))}
        </div>

        {/* ── متن ثابت اختیاری ── */}
        <div className="card p-5 space-y-4">
          <p className="text-sm font-bold text-navy">متن ثابت اضافه (اختیاری)</p>
          <p className="text-xs text-ink-soft -mt-2">
            این متن را یک‌بار بنویسید؛ بعد با تیک‌زدن کنار هر شرکت، همین متن به انتهای همه‌ی پیامک‌های آن شرکت اضافه می‌شود.
          </p>
          <textarea className="input min-h-[60px]" value={globalSuffix} onChange={(e) => setGlobalSuffix(e.target.value)} />
          <button onClick={handleSaveGlobalSuffix} disabled={suffixSaving} className="btn-primary text-xs">
            <Save size={14} /> ذخیره متن ثابت
          </button>

          <div className="border-t border-line pt-4 space-y-2">
            {suffixCompanies.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-teal"
                  checked={c.smsSuffixEnabled}
                  onChange={(e) => toggleCompanySuffix(c.id, e.target.checked)}
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
