import { useEffect, useState, useCallback } from "react";
import { Route, Power, Save } from "lucide-react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { JALALI_MONTHS, jalaliMonthLength, jalaliToIso, isoToJalali, todayJalali } from "../utils/jalali";

const fa = (n) => Number(n).toLocaleString("en-US", { useGrouping: false });

// کنترل مسیریاب خودکار فاکتورهای VisualFox/FoxPro: کلید روشن/خاموش + تاریخ
// شروع (شمسی). فاکتورهای فاکس‌پرو که تاریخ ثبتشان از این روز به بعد باشد
// نزدیک‌ترین انبار برایشان خودکار پیدا می‌شود؛ قدیمی‌ترها نه.
export default function FoxproAutoRouteCard() {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN";

  const [gate, setGate] = useState(null); // { enabled, from } از سرور
  const [jy, setJy] = useState(1405);
  const [jm, setJm] = useState(7);
  const [jd, setJd] = useState(12);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/warehouses/foxpro-auto-route");
      setGate(data);
      const j = isoToJalali(data.from);
      setJy(j.jy);
      setJm(j.jm);
      setJd(j.jd);
    } catch (err) {
      setError(err.response?.data?.error || "دریافت تنظیمات ناموفق بود.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const maxDay = jalaliMonthLength(jy, jm);
  const safeDay = Math.min(jd, maxDay);
  const pickedIso = jalaliToIso(jy, jm, safeDay);
  const dirty = gate && pickedIso !== gate.from;

  async function save(patch) {
    setSaving(true);
    setError("");
    try {
      const { data } = await api.put("/warehouses/foxpro-auto-route", patch);
      setGate(data);
    } catch (err) {
      setError(err.response?.data?.error || "ذخیره ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  function setFromJalali(j) {
    setJy(j.jy);
    setJm(j.jm);
    setJd(j.jd);
  }

  if (!gate) return error ? <p className="text-sm text-danger mb-4">{error}</p> : null;

  const startJ = isoToJalali(gate.from);
  const startText = `${fa(startJ.jy)}/${fa(startJ.jm)}/${fa(startJ.jd)}`; // عددی: سال/ماه/روز
  const today = todayJalali();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowIso = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;

  return (
    <div className={`card p-5 mb-5 border-2 ${gate.enabled ? "border-accent" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-4">
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${gate.enabled ? "bg-navy text-gold" : "bg-line text-ink-soft"}`}>
          <Route size={22} />
        </span>
        <div className="flex-1 min-w-[220px]">
          <p className="font-black text-navy text-lg leading-tight">مسیریاب خودکار فاکتورهای VisualFox</p>
          <p className="text-xs text-ink-soft mt-1 leading-6">
            {gate.enabled ? (
              <>
                انبار تخلیه فقط برای فاکتورهایی که <b className="text-navy">تاریخ ثبتشان از {startText}</b> به بعد باشد خودکار پیدا می‌شود؛ فاکتورهای
                قدیمی‌تر مسیریاب نمی‌خورند.
              </>
            ) : (
              "مسیریاب خودکار برای فاکتورهای VisualFox خاموش است و هیچ‌کدام مسیریاب نمی‌خورند."
            )}{" "}
            فاکتورهایی که دستی در پنل ثبت می‌شوند همیشه مسیریاب می‌خورند.
          </p>
        </div>
        <button
          type="button"
          disabled={!canEdit || saving}
          onClick={() => save({ enabled: !gate.enabled })}
          className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 text-sm font-extrabold text-white disabled:opacity-50 ${gate.enabled ? "bg-danger" : "bg-success"}`}
        >
          <Power size={16} /> {gate.enabled ? "خاموش کردن" : "روشن کردن"}
        </button>
      </div>

      <div className="mt-4 pt-4 border-t border-line">
        <p className="text-sm font-bold text-navy mb-2">تاریخ شروع مسیریابی (شمسی)</p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">سال</label>
            <select className="input !w-auto min-w-[90px]" value={jy} disabled={!canEdit} onChange={(e) => setJy(Number(e.target.value))}>
              {Array.from({ length: 8 }, (_, i) => today.jy - 1 + i).map((y) => (
                <option key={y} value={y}>{fa(y)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">ماه</label>
            <select className="input !w-auto min-w-[120px]" value={jm} disabled={!canEdit} onChange={(e) => setJm(Number(e.target.value))}>
              {JALALI_MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>{name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">روز</label>
            <select className="input !w-auto min-w-[80px]" value={safeDay} disabled={!canEdit} onChange={(e) => setJd(Number(e.target.value))}>
              {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{fa(d)}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!canEdit || saving || !dirty}
            onClick={() => save({ from: pickedIso })}
            className="btn-primary min-h-[44px] disabled:opacity-40"
          >
            <Save size={15} /> {saving ? "در حال ذخیره..." : "ذخیره تاریخ"}
          </button>
          <button type="button" disabled={!canEdit} onClick={() => setFromJalali(today)} className="btn-ghost border border-line min-h-[44px]">
            امروز
          </button>
          <button type="button" disabled={!canEdit} onClick={() => setFromJalali(isoToJalali(tomorrowIso))} className="btn-ghost border border-line min-h-[44px]">
            فردا
          </button>
        </div>
        {dirty && <p className="text-xs text-ink-soft mt-2">تاریخ انتخاب‌شده هنوز ذخیره نشده است.</p>}
        {!canEdit && <p className="text-xs text-ink-soft mt-2">فقط ادمین می‌تواند این تنظیم را تغییر دهد.</p>}
        {error && <p className="text-sm text-danger mt-2">{error}</p>}
      </div>
    </div>
  );
}
