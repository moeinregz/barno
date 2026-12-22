import { useEffect, useState, useCallback } from "react";
import axios from "axios";
import { Truck, Search, CheckCircle2, XCircle, Clock, AlertTriangle, Lock, ShieldCheck } from "lucide-react";

// صفحه‌ی عمومی «ثبت کد تحویل» برای راننده - بدون حساب کاربری و بدون ورود به پنل.
// راننده شماره حواله را می‌زند، گیرنده را انتخاب می‌کند و کدی را که از گیرنده گرفته می‌نویسد.
// آدرس: /driver  (اگر DRIVER_PAGE_PIN روی سرور تنظیم شده باشد، یک‌بار رمز می‌پرسد.)
//
// عمداً از نمونه‌ی axios مشترک سایت استفاده نمی‌کند: آن نمونه توکن ورود را می‌فرستد و با خطای ۴۰۱ کاربر را به /login می‌برد.
const http = axios.create({ baseURL: (import.meta.env.VITE_LOCAL_NETWORK === "true" ? window.location.origin + "/api" : import.meta.env.VITE_API_URL || "http://localhost:4000/api") });

const STATE_TEXT = {
  NONE: { text: "کدی ثبت نشده", cls: "bg-accent-soft text-navy" },
  SUBMITTED: { text: "کد ثبت شده - منتظر پاسخ پاکشوما", cls: "bg-amber-100 text-amber-800" },
  CONFIRMED: { text: "تایید شده", cls: "bg-success/10 text-success" },
  REJECTED: { text: "کد قبلی اشتباه بود", cls: "bg-danger/10 text-danger" },
};

export default function DriverDelivery() {
  const [config, setConfig] = useState(null); // { pinRequired }
  const [pin, setPin] = useState(() => localStorage.getItem("driverPin") || "");
  const [pinInput, setPinInput] = useState("");
  const [pinOk, setPinOk] = useState(false);

  const [havale, setHavale] = useState("");
  const [lookedUp, setLookedUp] = useState(""); // حواله‌ی جستجوشده
  const [receivers, setReceivers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [code, setCode] = useState("");
  const [driverName, setDriverName] = useState(() => localStorage.getItem("driverName") || "");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null); // { message, attemptsLeft, who }

  // این صفحه نباید در گوگل بیاید
  useEffect(() => {
    document.title = "ثبت کد تحویل | بارنو";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  const authHeaders = useCallback((p) => (p ? { "X-Driver-Pin": p } : {}), []);

  // تنظیم صفحه (رمز دارد یا نه) + اعتبارسنجی رمز ذخیره‌شده
  useEffect(() => {
    (async () => {
      try {
        const { data } = await http.get("/public/driver/config");
        setConfig(data);
        if (!data.pinRequired) return setPinOk(true);
        if (pin) {
          try {
            await http.post("/public/driver/check", { pin });
            setPinOk(true);
          } catch {
            localStorage.removeItem("driverPin");
            setPin("");
          }
        }
      } catch {
        setConfig({ pinRequired: false });
        setPinOk(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitPin(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await http.post("/public/driver/check", { pin: pinInput.trim() });
      localStorage.setItem("driverPin", pinInput.trim());
      setPin(pinInput.trim());
      setPinOk(true);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در اتصال به سرور.");
    } finally {
      setBusy(false);
    }
  }

  function handleAuthError(err) {
    if (err.response?.status === 401) {
      localStorage.removeItem("driverPin");
      setPin("");
      setPinOk(false);
      setError("رمز صفحه نادرست یا منقضی است؛ دوباره وارد کنید.");
      return true;
    }
    return false;
  }

  async function lookup(h = havale) {
    const value = String(h || "").trim();
    if (!value) return;
    setBusy(true);
    setError("");
    setDone(null);
    setSelected(null);
    setCode("");
    try {
      const { data } = await http.get("/public/driver/lookup", { params: { havale: value }, headers: authHeaders(pin) });
      setReceivers(data.receivers);
      setLookedUp(data.havale);
      // فقط یک گیرنده‌ی قابل‌ثبت هست؟ مستقیم انتخابش کن
      const open = data.receivers.filter((r) => r.canSubmit);
      if (data.receivers.length === 1 && open.length === 1) setSelected(open[0]);
    } catch (err) {
      if (handleAuthError(err)) return;
      setReceivers([]);
      setLookedUp("");
      setError(err.response?.data?.error || "خطا در جستجو.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await http.post(
        "/public/driver/submit",
        { havale: lookedUp, parcelId: selected.id, code, driverName },
        { headers: authHeaders(pin) }
      );
      localStorage.setItem("driverName", driverName.trim());
      setDone({ message: data.message, result: data.result, attemptsLeft: data.attemptsLeft, who: selected.receiverName });
      setSelected(null);
      setCode("");
      // وضعیت گیرنده‌ها را تازه کن (تا «کد ثبت شده» دیده شود)
      const fresh = await http.get("/public/driver/lookup", { params: { havale: lookedUp }, headers: authHeaders(pin) });
      setReceivers(fresh.data.receivers);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err.response?.data?.error || "ثبت کد ناموفق بود.");
      if (err.response?.status === 423 || err.response?.status === 409) lookup(lookedUp); // وضعیت قفل را نشان بده
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    setHavale("");
    setLookedUp("");
    setReceivers([]);
    setSelected(null);
    setCode("");
    setDone(null);
    setError("");
  }

  return (
    <div className="min-h-screen bg-bg px-4 py-8">
      <div className="max-w-md mx-auto">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-accent mb-3">
            <Truck size={24} />
          </div>
          <h1 className="text-xl font-extrabold text-navy">ثبت کد تحویل</h1>
          <p className="text-sm text-ink-soft mt-1">کد را از گیرنده بگیرید و با شماره حواله ثبت کنید؛ درست یا نادرست بودنش همان لحظه معلوم می‌شود</p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* ۱) رمز صفحه (اگر سرور خواسته باشد) */}
        {config?.pinRequired && !pinOk && (
          <form onSubmit={submitPin} className="card p-5 space-y-3">
            <p className="flex items-center gap-2 text-sm font-bold text-navy"><Lock size={16} /> رمز ورود به این صفحه</p>
            <input
              className="input text-center tracking-widest"
              dir="ltr"
              autoFocus
              type="password"
              inputMode="text"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="رمز"
            />
            <button disabled={busy || !pinInput.trim()} className="btn-primary w-full justify-center">ورود</button>
          </form>
        )}

        {(!config?.pinRequired || pinOk) && config && (
          <>
            {/* ۲) شماره حواله */}
            <form
              onSubmit={(e) => { e.preventDefault(); lookup(); }}
              className="card p-4 flex items-center gap-2 mb-4"
            >
              <input
                className="input flex-1 text-lg"
                dir="ltr"
                inputMode="text"
                autoComplete="off"
                autoFocus
                placeholder="شماره حواله"
                value={havale}
                onChange={(e) => setHavale(e.target.value)}
              />
              <button disabled={busy || !havale.trim()} className="btn-primary h-[46px]">
                <Search size={18} /> جستجو
              </button>
            </form>

            {/* ۳) نتیجه: گیرنده‌ها */}
            {lookedUp && receivers.length > 0 && (
              <div className="space-y-3 mb-4">
                <p className="text-xs text-ink-soft">
                  حواله <span className="font-bold text-navy tracking-code" dir="ltr">{lookedUp}</span> - گیرنده را انتخاب کنید:
                </p>
                {receivers.map((r) => {
                  const st = STATE_TEXT[r.state] || STATE_TEXT.NONE;
                  const active = selected?.id === r.id;
                  return (
                    <button
                      type="button"
                      key={r.id}
                      disabled={!r.canSubmit}
                      onClick={() => { setSelected(r); setDone(null); setError(""); }}
                      className={`card w-full text-right p-4 transition ${active ? "ring-2 ring-brand" : ""} ${r.canSubmit ? "hover:shadow-md" : "opacity-60 cursor-not-allowed"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-extrabold text-navy">{r.receiverName || "گیرنده"}</p>
                        <span className={`badge ${st.cls}`}>{st.text}</span>
                      </div>
                      <p className="text-xs text-ink-soft mt-1">
                        {[r.receiverCity, r.companyName].filter(Boolean).join(" · ")}
                      </p>
                      {!r.canSubmit && (
                        <p className="text-[11px] text-danger mt-1">
                          {r.state === "CONFIRMED" ? "کد این گیرنده تایید شده است." : "تعداد دفعات مجاز ثبت تمام شده؛ با پشتیبانی تماس بگیرید."}
                        </p>
                      )}
                      {r.canSubmit && (r.state === "SUBMITTED" || r.state === "REJECTED") && (
                        <p className="text-[11px] text-ink-soft mt-1">می‌توانید دوباره ثبت کنید ({r.attemptsLeft.toLocaleString("en-US")} بار باقی مانده).</p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* ۴) ثبت کد */}
            {selected && (
              <form onSubmit={submit} className="card p-5 space-y-3 mb-4">
                <p className="text-sm font-bold text-navy">
                  کد تحویل <span className="text-brand">{selected.receiverName}</span>
                </p>
                <input
                  className="input text-center text-2xl font-extrabold tracking-widest"
                  dir="ltr"
                  inputMode="text"
                  autoComplete="off"
                  autoFocus
                  placeholder="کد تحویل"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <div>
                  <label className="label">نام شما (راننده / تحویل‌دهنده)</label>
                  <input className="input" value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="مثلاً احمد رضایی" />
                </div>
                <button disabled={busy || !code.trim() || driverName.trim().length < 2} className="btn-primary w-full justify-center text-base py-3">
                  <ShieldCheck size={18} /> {busy ? "در حال ارسال به پاکشوما..." : "ثبت و ارسال کد تحویل"}
                </button>
                <p className="text-[11px] text-ink-soft">کد را دقیق وارد کنید. برای هر گیرنده فقط {selected.attemptsLeft.toLocaleString("en-US")} بار می‌توانید ثبت کنید.</p>
              </form>
            )}

            {/* ۵) موفقیت */}
            {done && (
              <div className={`card p-5 text-center mb-4 border ${done.result === "CONFIRMED" ? "border-success/30" : done.result === "REJECTED" ? "border-danger/40" : "border-amber-300"}`}>
                {done.result === "CONFIRMED" && <CheckCircle2 size={36} className="mx-auto text-success mb-2" />}
                {done.result === "REJECTED" && <XCircle size={36} className="mx-auto text-danger mb-2" />}
                {done.result === "PENDING" && <Clock size={36} className="mx-auto text-amber-600 mb-2" />}
                <p className="font-extrabold text-navy">{done.message}</p>
                <p className="text-xs text-ink-soft mt-1">گیرنده: {done.who}</p>
                {done.result === "REJECTED" && done.attemptsLeft > 0 && (
                  <p className="text-xs text-ink-soft mt-1">{done.attemptsLeft.toLocaleString("en-US")} بار دیگر می‌توانید ثبت کنید.</p>
                )}
                <div className="flex gap-2 mt-4">
                  {done.result === "REJECTED" && done.attemptsLeft > 0 ? (
                    <button onClick={() => { const again = receivers.find((r) => r.canSubmit && r.receiverName === done.who); if (again) setSelected(again); setDone(null); }} className="flex-1 btn-primary justify-center">وارد کردن دوباره‌ی کد</button>
                  ) : (
                    <button onClick={() => setDone(null)} className="flex-1 rounded-xl border border-line px-3 py-2 text-sm font-bold text-navy">گیرنده‌ی دیگر</button>
                  )}
                  <button onClick={resetAll} className="flex-1 rounded-xl border border-line px-3 py-2 text-sm font-bold text-navy">حواله‌ی جدید</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
