import { usePettyCashPicker } from "./PettyCashPicker";
import { useState, useRef, useEffect, useCallback } from "react";
import MoneyInput from "./MoneyInput";
import { X, AlertTriangle } from "lucide-react";
import api from "../api/axios";
import FileUploadField from "./FileUploadField";
import ParcelItemsEditor from "./ParcelItemsEditor";
import { paymentMethodOptions, DELIVERY_METHODS } from "../constants";
import { itemsFromParcel, applyItemsSummary, cleanItems, summarizeItems } from "../parcelItems";
import { suggestNearestWarehouse } from "../nearestWarehouse";
import AddressMapPicker from "./AddressMapPicker";
import { formatDateTime } from "../stages";
import JalaliDateInput from "./JalaliDateInput";
import { todayIso } from "../utils/jalali";

const additionalCosts = {
  insuranceCost: "مبلغ بیمه", waitingCost: "هزینه معطلی", carrierFreightCost: "کرایه قراردادی باربری",
  carrierOtherCosts: "سایر هزینه‌های باربری", carrierCityCost: "خرج شهری باربری",
  declaredCarrierFreightCost: "کرایه اعلامی باربری", declaredCarrierOtherCosts: "سایر هزینه‌های اعلامی",
  declaredCarrierCityCost: "خرج شهری اعلامی", unloadPercent: "درصد تخلیه بار",
  unloadCarryToSite: "هزینه حمل تا محل", unloadCarryToTrip: "هزینه حمل تا سفر",
  unloadOutOfCityExtra: "اضافه خارج شهر تخلیه بار", postInsuranceCost: "بیمه پس‌کرایه", postFreightCost: "کرایه پس‌کرایه",
};
const additionalFields = {
  waitingNote: "توضیح معطلی", carrierSettleDate: "تاریخ تسویه باربری", carrierSettleBy: "تسویه‌کننده باربری",
  unloadSettleDate: "تاریخ تسویه تخلیه بار", unloadSettleBy: "تسویه‌کننده تخلیه بار",
};
const additionalFlags = {
  outOfCity: "خارج از شهر", receivedFromReceiver: "تحویل از گیرنده", settleByUnloader: "تسویه توسط تخلیه بار",
  carrierSettled: "تسویه باربری", unloadSettled: "تسویه تخلیه بار",
};

const empty = {
  receiverName: "", receiverPhone: "", receiverCity: "", receiverAddress: "",
  items: [{ title: "", quantity: "" }], goodsValue: "",
  paymentMethod: "PREPAID", deliveryMethod: "AT_TERMINAL", destinationHub: "",
  promisedDeliveryDate: "", promisedDeliveryNote: "",
  carrierName: "", tehranAgentPhone: "", receiptNumber: "", dispatchDate: "", vehiclePlate: "", isReturnLoad: false,
  havaleNumber: "", customerCode: "", isSend: false, arrivedAtDestination: false, isTahvil: false, actualDeliveryDate: "",
  bijakNumber: "", checkinTime: "", checkoutTime: "",
  currency: "ریال", freightCost: "", insuranceType: "GOLDEN", otherCosts: "", declaredCityCost: "",
  agreedFreightCost: "", agreedCityCost: "",
  extraFreightCost: "", outOfCityExtraFreightCost: "", vatCost: "", loadingCost: "", discount: "",
  goodsPhotoUrl: "", carrierReceiptUrl: "", deliveryProofPhotoUrl: "",
  hasIssue: false, issueDescription: "", issuePhotoUrl: "", damageCost: "",
  notes: "",
};

/**
 * @param {number} invoiceId
 * @param {object|null} parcel - existing parcel to edit, or null to create a new one
 */
export default function ParcelFormModal({ invoiceId, parcel, payerLabels, pakshomaCodes, onClose, onSaved }) {
  const showPakshomaCodes = Boolean(pakshomaCodes ?? parcel?.pakshomaCodes);
  const isEdit = Boolean(parcel);
  const paymentOptions = paymentMethodOptions(Boolean(payerLabels ?? parcel?.payerLabels));
  const [cities,setCities]=useState([]);
  useEffect(()=>{api.get("/invoices/meta/lookups").then(r=>setCities(r.data.cities||[])).catch(()=>setError("دریافت فهرست شهرها ناموفق بود."))},[]);
  const [form, setForm] = useState(() => {
    if (!parcel) return empty;
    return {
      ...empty,
      ...parcel,
      items: itemsFromParcel(parcel),
      goodsValue: parcel.goodsValue ?? "",
      freightCost: parcel.freightCost ?? "",
      insuranceType: parcel.insuranceType || "GOLDEN",
      otherCosts: parcel.otherCosts ?? "",
      declaredCityCost: parcel.declaredCityCost ?? "",
      agreedFreightCost: parcel.agreedFreightCost ?? "",
      agreedCityCost: parcel.agreedCityCost ?? "",
      checkinTime: parcel.checkinTime ?? "",
      checkoutTime: parcel.checkoutTime ?? "",
      extraFreightCost: parcel.extraFreightCost ?? "",
      outOfCityExtraFreightCost: parcel.outOfCityExtraFreightCost ?? "",
      vatCost: parcel.vatCost ?? "",
      loadingCost: parcel.loadingCost ?? "",
      discount: parcel.discount ?? "",
      damageCost: parcel.damageCost ?? "",
      promisedDeliveryDate: parcel.promisedDeliveryDate ? parcel.promisedDeliveryDate.slice(0, 10) : "",
      dispatchDate: parcel.dispatchDate ? parcel.dispatchDate.slice(0, 10) : "",
      havaleNumber: parcel.havaleNumber || "",
      customerCode: parcel.customerCode || "",
      vehiclePlate: parcel.vehiclePlate || "",
      isReturnLoad: Boolean(parcel.isReturnLoad),
      isSend: Boolean(parcel.isSend),
      arrivedAtDestination: Boolean(parcel.arrivedAtDestination),
      isTahvil: Boolean(parcel.isTahvil),
      actualDeliveryDate: parcel.actualDeliveryDate ? parcel.actualDeliveryDate.slice(0, 10) : "",
      issueDescription: parcel.issueDescription || "",
      issuePhotoUrl: parcel.issuePhotoUrl || "",
    };
  });
  const [manualContent, setManualContent] = useState(() => {
    const saved = parcel?.content;
    return saved && saved !== summarizeItems(itemsFromParcel(parcel)).content ? saved : null;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // وضعیت ارسال پلاک به پاکشوما (فقط ادمین، فقط وقتی سرور برای این شرکت فعالش کرده)
  const [pk, setPk] = useState({ sentAt: parcel?.pakshomaSentAt || null, error: parcel?.pakshomaError || "", busy: false });

  const [receiverQuery, setReceiverQuery] = useState(parcel?.receiverName || "");
  const [receiverResults, setReceiverResults] = useState([]);
  const [showReceiverResults, setShowReceiverResults] = useState(false);
  const [hubSuggestion, setHubSuggestion] = useState(null);
  const carrierNameRef = useRef(null);

  function update(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }
  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  useEffect(() => {
    if (receiverQuery.trim().length < 2 || receiverQuery === form.receiverName) {
      setReceiverResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      try {
        const { data } = await api.get("/receivers/search", { params: { q: receiverQuery } });
        setReceiverResults(data.receivers);
      } catch {
        setReceiverResults([]);
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [receiverQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  function selectReceiver(r) {
    setForm((f) => ({
      ...f,
      receiverName: r.name,
      receiverPhone: r.phone || f.receiverPhone,
      receiverCity: r.city || f.receiverCity,
      receiverAddress: r.address || f.receiverAddress,
      carrierName: r.defaultCarrierName || r.lastCarrierName || f.carrierName,
      tehranAgentPhone: r.defaultTehranAgentPhone || r.lastTehranAgentPhone || f.tehranAgentPhone,
    }));
    setReceiverQuery(r.name);
    setShowReceiverResults(false);
    setTimeout(() => carrierNameRef.current?.focus(), 0);
  }

  // نزدیک‌ترین انبار تخلیه بار را از روی آدرس کامل گیرنده پیشنهاد می‌دهد
  // (نه فقط اسم شهر) - آدرس با نشان سمت سرور geocode و با لیست انبارهای
  // «پنل انبارهای تخلیه بار» مقایسه می‌شود. اگر point داده شود (کاربر روی
  // نقشه کلیک کرده)، مختصات دقیق مستقیم استفاده می‌شود - دیگر نیازی به
  // geocode متن نیست.
  const suggestHub = useCallback(async (address, point) => {
    if (!point && !address) return setHubSuggestion(null);
    const result = await suggestNearestWarehouse(address, form.receiverCity, point,undefined,form.deliveryMethod,invoiceId);
    setHubSuggestion(result);
    if (result && !form.destinationHub) set("destinationHub", result.label);
  }, [form.destinationHub, form.receiverCity, form.deliveryMethod, invoiceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const leftWarehouse = Boolean(form.carrierName && form.receiptNumber && form.dispatchDate);
  const isPostpaid = form.paymentMethod === "POSTPAID";

  // ارسال مجدد دستی به پاکشوما - با پلاک و تاریخ ارسالِ «ذخیره‌شده» (اگر چیزی را عوض کرده‌اید اول ذخیره کنید)
  async function resendToPakshoma() {
    setPk((s) => ({ ...s, busy: true }));
    try {
      const { data } = await api.post(`/parcels/${parcel.id}/pakshoma-send`);
      setPk({ sentAt: data.parcel?.pakshomaSentAt || null, error: data.parcel?.pakshomaError || "", busy: false });
    } catch (err) {
      setPk((s) => ({ ...s, busy: false, error: err.response?.data?.error || "ارسال مجدد ناموفق بود." }));
    }
  }

  const { pick, picker } = usePettyCashPicker();

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = applyItemsSummary(form, cleanItems(form.items));
      delete payload.carrierFreightCost;
      const pettyCashAccountId = await pick(parcel || {}, payload);
      if (pettyCashAccountId === undefined) return;
      if (isEdit) {
        if (manualContent !== null) payload.content = manualContent.trim();
        await api.put(`/parcels/${parcel.id}`, { ...payload, pettyCashAccountId });
      } else {
        await api.post(`/parcels/invoices/${invoiceId}/parcels`, { ...payload, pettyCashAccountId });
      }
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || "ذخیره مرسوله با خطا مواجه شد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy/40 backdrop-blur-sm flex items-start justify-center p-4 z-50 overflow-y-auto">
      <form onSubmit={handleSubmit} className="card w-full max-w-3xl my-8 p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold text-navy text-lg">{isEdit ? "ویرایش مرسوله" : "افزودن گیرنده/مرسوله جدید"}</h2>
          <button type="button" onClick={onClose} className="text-ink-soft hover:text-danger"><X size={18} /></button>
        </div>

        <section>
          <h3 className="font-bold text-navy mb-3 text-sm">اطلاعات گیرنده</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="relative sm:col-span-2">
              <label className="label">نام گیرنده * (جستجو در گیرنده‌های قبلی)</label>
              <input
                required
                className="input"
                value={receiverQuery}
                onChange={(e) => {
                  setReceiverQuery(e.target.value);
                  set("receiverName", e.target.value);
                  setShowReceiverResults(true);
                }}
                onFocus={() => setShowReceiverResults(true)}
                onBlur={() => setTimeout(() => setShowReceiverResults(false), 150)}
              />
              {showReceiverResults && receiverResults.length > 0 && (
                <ul className="absolute z-20 mt-1 w-full card max-h-56 overflow-y-auto divide-y divide-line">
                  {receiverResults.map((r) => (
                    <li key={r.id}>
                      <button type="button" onMouseDown={() => selectReceiver(r)} className="w-full text-right px-4 py-2.5 text-sm hover:bg-bg">
                        <p className="font-semibold text-navy">{r.name}</p>
                        <p className="text-xs text-ink-soft">
                          {r.phone} {r.city ? `· ${r.city}` : ""}
                          {(r.defaultCarrierName || r.lastCarrierName) && ` · باربری: ${r.defaultCarrierName || r.lastCarrierName}`}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <label className="label">شماره گیرنده</label>
              <input className="input" dir="ltr" inputMode="numeric" required={!parcel?.id} value={form.receiverPhone} onChange={e=>{const v=e.target.value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16)).replace(/[^0-9]/g,"");setForm(f=>({...f,receiverPhone:v}))}} />
            </div>
            {isEdit && <label>
              <span className="label">تلفن ثابت گیرنده</span>
              <input className="input" dir="ltr" type="tel" value={form.receiverTel ?? ""} onChange={update("receiverTel")} />
            </label>}
            <div>
              <label className="label">شهر مقصد</label>
              <select className="input" value={form.receiverCity} onChange={e=>setForm(f=>({...f,receiverCity:e.target.value,destinationHub:""}))}>
                <option value="">انتخاب شهر و استان</option>
                {[...new Set([form.receiverCity,...cities].filter(Boolean))].map(c=><option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">آدرس گیرنده</label>
              <input
                className="input"
                placeholder="مثال: تهران، ری، خیابان شهید رجایی، کوچه ۱۲، پلاک ۴"
                value={form.receiverAddress}
                onChange={update("receiverAddress")}
                onBlur={() => suggestHub(form.receiverAddress)}
              />
              <p className="text-[11px] text-ink-soft mt-1 leading-5">
                اول نام <b>استان</b> را بنویسید، بعد شهر، خیابان و پلاک. مثال: تهران، ری، خیابان شهید رجایی، کوچه ۱۲، پلاک ۴
              </p>
              <AddressMapPicker onPick={(point) => suggestHub(form.receiverAddress, point)} />
            </div>
          </div>
        </section>

        <section>
          <h3 className="font-bold text-navy mb-3 text-sm">محتوای مرسوله</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <ParcelItemsEditor hideHavale={isEdit} items={form.items} onChange={(items) => set("items", items)} showProductCode={isEdit || showPakshomaCodes} />
            {isEdit && <div className="sm:col-span-3">
              <label className="label" htmlFor="parcel-content">محتوای مرسوله</label>
              <textarea id="parcel-content" className="input" rows={2} value={manualContent ?? summarizeItems(form.items).content} onChange={(e) => setManualContent(e.target.value)} />
              {manualContent !== null && <button type="button" className="text-xs text-teal underline" onClick={() => setManualContent(null)}>ساخت محتوا از روی اقلام</button>}
            </div>}
            <div className="sm:col-span-3">
              <label className="label">مجموع ارزش مرسوله (ریال)</label>
              <MoneyInput className="input" value={form.goodsValue} onChange={update("goodsValue")} />
            </div>
          </div>
        </section>

        <section>
          <h3 className="font-bold text-navy mb-3 text-sm">شیوه پرداخت، تحویل و مقصد</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">ساعت ورود</label>
              <input className="input" placeholder="مثلاً: 10:30" value={form.checkinTime} onChange={update("checkinTime")} />
            </div>
            <div>
              <label className="label">ساعت خروج</label>
              <input className="input" placeholder="مثلاً: 14:15" value={form.checkoutTime} onChange={update("checkoutTime")} />
            </div>
            <div>
              <label className="label">شیوه پرداخت</label>
              <select className="input" value={form.paymentMethod} onChange={update("paymentMethod")}>
                {paymentOptions.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">محل تحویل</label>
              <select className="input" value={form.deliveryMethod} onChange={update("deliveryMethod")}>
                {DELIVERY_METHODS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">مقصد ارسالی به باربری</label>
              <input className="input" value={form.destinationHub} onChange={update("destinationHub")} />
              {hubSuggestion && (
                <p className="text-xs text-teal mt-1">
                  پیشنهاد: {hubSuggestion.label} (~{hubSuggestion.distanceKm} کیلومتر)
                </p>
              )}
            </div>
            <div>
              <label className="label">تاریخ تحویل (موعود)</label>
              <JalaliDateInput value={form.promisedDeliveryDate} onChange={(v) => set("promisedDeliveryDate", v)} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">توضیحات موعود تحویل</label>
              <input className="input" value={form.promisedDeliveryNote} onChange={update("promisedDeliveryNote")} />
            </div>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-navy text-sm">اطلاعات باربری، بیجک و هزینه‌ها</h3>
            <span className={`badge ${leftWarehouse ? "bg-success/10 text-success" : "bg-line text-ink-soft"}`}>
              {leftWarehouse ? "بار از انبار خارج شده" : "هنوز در انبار"}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="label">نام باربری</label>
                <input ref={carrierNameRef} className="input" value={form.carrierName} onChange={update("carrierName")} />
              </div>
              <div>
                <label className="label">شماره متصدی تهران</label>
                <input className="input" value={form.tehranAgentPhone} onChange={update("tehranAgentPhone")} />
              </div>
            </div>
            <div>
              <label className="label">شماره رسید</label>
              <input className="input" value={form.receiptNumber} onChange={update("receiptNumber")} />
            </div>
            <div>
              <label className="label">شماره حواله</label>
              <input className="input" dir="ltr" value={form.havaleNumber} onChange={update("havaleNumber")} placeholder="اختیاری - برای شرکت‌هایی مثل پاکشوما" />
            </div>
            {showPakshomaCodes && (
              <div>
                <label className="label">کد مشتری</label>
                <input className="input" dir="ltr" value={form.customerCode} onChange={update("customerCode")} placeholder="کد مشتری پاکشوما" />
              </div>
            )}
            <div>
              <label className="label">تاریخ ارسال</label>
              <JalaliDateInput value={form.dispatchDate} onChange={(v) => set("dispatchDate", v)} />
            </div>
            <div>
              <label className="label">پلاک ماشین</label>
              <input className="input" dir="ltr" value={form.vehiclePlate} onChange={update("vehiclePlate")} placeholder="مثلاً 67ع661-55 (دو رقم، حرف، سه رقم، خط تیره، کد ایران)" />
              <p className="text-xs text-ink-soft mt-1">
                برای شرکت‌های دارای اتصال (مثل پاکشوما)، بعد از ذخیره همراه «تاریخ ارسال» خودکار برایشان ارسال می‌شود.
              </p>
              {isEdit && (pk.sentAt || pk.error) && (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  {pk.sentAt && !pk.error && <span className="text-success">✓ به پاکشوما ارسال شد ({formatDateTime(pk.sentAt)})</span>}
                  {pk.error && <span className="text-danger">ارسال به پاکشوما ناموفق: {pk.error}</span>}
                  <button type="button" className="underline text-brand disabled:opacity-50" disabled={pk.busy} onClick={resendToPakshoma}>
                    {pk.busy ? "در حال ارسال..." : "ارسال مجدد (مقدار ذخیره‌شده)"}
                  </button>
                </div>
              )}
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-6 rounded-xl border border-line bg-cream/50 p-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand"
                  checked={Boolean(form.isSend || form.dispatchDate)}
                  onChange={(e) => {
                    set("isSend", e.target.checked);
                    if (!e.target.checked) set("dispatchDate", "");
                  }}
                />
                <span className="text-sm text-navy">ارسال شده (مرحله {form.isReturnLoad ? 3 : 2})</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand"
                  checked={form.arrivedAtDestination}
                  onChange={(e) => set("arrivedAtDestination", e.target.checked)}
                />
                <span className="text-sm text-navy">رسیدن به مقصد (مرحله {form.isReturnLoad ? 4 : 3})</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-success"
                  checked={Boolean(form.isTahvil || form.actualDeliveryDate)}
                  onChange={(e) => {
                    set("isTahvil", e.target.checked);
                    set("actualDeliveryDate", e.target.checked ? todayIso() : "");
                  }}
                />
                <span className="text-sm text-navy">تحویل به گیرنده (مرحله {form.isReturnLoad ? 5 : 4})</span>
              </label>
              {form.actualDeliveryDate && (
                <div>
                  <label className="label">تاریخ تحویل</label>
                  <JalaliDateInput value={form.actualDeliveryDate} onChange={(v) => set("actualDeliveryDate", v)} />
                </div>
              )}
              <p className="w-full text-[11px] text-ink-soft/70">
                مرحله مرسوله (۱ تا ۴) خودکار از روی این سه تیک محاسبه می‌شود (برای فاکتورهای فاکس‌پرو از ستون‌های IsSend / IsReceived / IsTahvil جدول FactorsInfo). اگر سیستم آن را عوض نکرد، از ستون «وضعیت مرسوله» در جدول فاکتور (دکمه‌ی مداد) دستی تغییرش بدهید.
              </p>
            </div>
            <div>
              <label className="label">شماره بیجک</label>
              <input className="input" value={form.bijakNumber} onChange={update("bijakNumber")} />
            </div>
            <div>
              <label className="label">کرایه (ریال)</label>
              <MoneyInput className="input" value={form.freightCost} onChange={update("freightCost")} />
            </div>
            <div>
              <label className="label">
                اضافه کرایه <span className="text-ink-soft font-normal">(بعداً خودکار از VFP - فعلاً دستی)</span>
              </label>
              <MoneyInput className="input" value={form.extraFreightCost} onChange={update("extraFreightCost")} />
            </div>
            <div>
              <label className="label">
                اضافه کرایه خارج از شهر <span className="text-ink-soft font-normal">(بعداً خودکار از VFP - فعلاً دستی)</span>
              </label>
              <MoneyInput className="input" value={form.outOfCityExtraFreightCost} onChange={update("outOfCityExtraFreightCost")} />
            </div>
            <div>
              <label className="label">ارزش افزوده (ریال)</label>
              <MoneyInput className="input" value={form.vatCost} onChange={update("vatCost")} />
            </div>
            <div>
              <label className="label">کرایه بارگیری (ریال)</label>
              <MoneyInput className="input" value={form.loadingCost} onChange={update("loadingCost")} />
            </div>
            <div>
              <label className="label">تخفیف <span className="text-ink-soft font-normal">(از قیمت اصلی کم می‌شود)</span></label>
              <MoneyInput className="input" value={form.discount} onChange={update("discount")} />
            </div>
            <div>
              <label className="label">بیمه</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => set("insuranceType", "NORMAL")}
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition ${form.insuranceType === "NORMAL" ? "border-teal bg-teal-soft text-teal" : "border-line text-ink-soft"}`}>
                  عادی
                </button>
                <button type="button" onClick={() => set("insuranceType", "GOLDEN")}
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition ${form.insuranceType === "GOLDEN" ? "border-accent bg-accent-soft text-navy" : "border-line text-ink-soft"}`}>
                  طلایی
                </button>
              </div>
            </div>
            <div>
              <label className="label">سایر هزینه‌ها (ریال)</label>
              <MoneyInput className="input" value={form.otherCosts} onChange={update("otherCosts")} />
            </div>
            {isPostpaid && (
              <div>
                <label className="label">خرج شهری اعلامی (ریال)</label>
                <MoneyInput className="input" value={form.declaredCityCost} onChange={update("declaredCityCost")} />
              </div>
            )}
            <div>
              <label className="label">کرایه توافقی <span className="text-ink-soft font-normal">(روی بیجک چاپ می‌شود)</span></label>
              <MoneyInput className="input" value={form.agreedFreightCost} onChange={update("agreedFreightCost")} />
            </div>
            {isPostpaid && (
              <div>
                <label className="label">خرج شهری توافقی <span className="text-ink-soft font-normal">(روی بیجک چاپ می‌شود)</span></label>
                <MoneyInput className="input" value={form.agreedCityCost} onChange={update("agreedCityCost")} />
              </div>
            )}
            <div>
              <label className="label">واحد پول</label>
              <input className="input" value={form.currency} onChange={update("currency")} />
            </div>
          </div>
        </section>

        <section>
          <h3 className="font-bold text-navy mb-3 text-sm">فایل‌ها</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <FileUploadField label="عکس کالا" value={form.goodsPhotoUrl} onChange={(url) => set("goodsPhotoUrl", url)} />
            <FileUploadField label="رسید باربری" value={form.carrierReceiptUrl} onChange={(url) => set("carrierReceiptUrl", url)} />
            <FileUploadField label="عکس تحویل کالا" value={form.deliveryProofPhotoUrl} onChange={(url) => set("deliveryProofPhotoUrl", url)} />
          </div>
        </section>

        <section className={`rounded-2xl border p-4 ${form.hasIssue ? "border-danger/40 bg-danger/5" : "border-line"}`}>
          <label className="flex items-center gap-2 font-bold cursor-pointer">
            <input type="checkbox" checked={form.hasIssue} onChange={(e) => set("hasIssue", e.target.checked)} className="h-4 w-4 accent-danger" />
            <AlertTriangle size={16} className={form.hasIssue ? "text-danger" : "text-ink-soft"} />
            <span className={form.hasIssue ? "text-danger" : "text-navy"}>کسری یا مشکل در کالا / عدم تحویل</span>
          </label>
          {form.hasIssue && (
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="label text-danger">توضیحات مشکل *</label>
                <textarea
                  required={form.hasIssue}
                  className="input border-danger/40 focus:ring-danger/40 focus:border-danger"
                  rows={2}
                  value={form.issueDescription}
                  onChange={update("issueDescription")}
                />
              </div>
              <div>
                <label className="label">قیمت خسارت <span className="text-ink-soft font-normal">(فقط نمایشی - در جمع قیمت اصلی حساب نمی‌شود)</span></label>
                <MoneyInput className="input" value={form.damageCost} onChange={update("damageCost")} />
              </div>
              <div className="sm:col-span-2">
                <FileUploadField label="عکس مستند مشکل" value={form.issuePhotoUrl} onChange={(url) => set("issuePhotoUrl", url)} danger />
              </div>
            </div>
          )}
        </section>

        {isEdit && <details className="rounded-xl border border-line p-4">
          <summary className="cursor-pointer font-bold text-navy">اطلاعات تکمیلی، هزینه‌ها و تسویه</summary>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label>
              <span className="label">نوع ماشین</span>
              <select className="input" value={form.vehicleType ?? ""} onChange={update("vehicleType")}>
                <option value="">انتخاب نوع ماشین</option>
                {[["NISSAN", "نیسان"], ["KHAVAR", "خاور"], ["TAK", "تک"], ["TEN_WHEEL", "ده‌چرخ"], ["TRAILER", "تریلی"]].map(([value, name]) =>
                  <option key={value} value={value}>{name}</option>
                )}
              </select>
            </label>
            <div>
              <span className="label">تاریخ رسیدن به مقصد</span>
              <JalaliDateInput value={form.arrivedDate?.slice(0, 10) || ""} onChange={(value) => set("arrivedDate", value)} />
            </div>
            {Object.entries(additionalCosts).map(([key, label]) => (
              <label key={key}>
                <span className="label">{label}{key === "unloadPercent" ? " (%)" : " (ریال)"}</span>
                <MoneyInput className="input" readOnly={key === "carrierFreightCost"} value={form[key] ?? ""} onChange={update(key)} />
              </label>
            ))}
            {Object.entries(additionalFields).map(([key, label]) => (
              <label key={key}>
                <span className="label">{label}</span>
                <input className="input" value={form[key] ?? ""} onChange={update(key)} />
              </label>
            ))}
            {Object.entries(additionalFlags).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-navy">
                <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => set(key, e.target.checked)} />
                {label}
              </label>
            ))}
          </div>
        </details>}

        <div>
          <label className="label">توضیحات رسید</label>
          <textarea className="input" rows={2} value={form.notes} onChange={update("notes")} />
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost border border-line">انصراف</button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "در حال ذخیره..." : isEdit ? "ذخیره تغییرات" : "افزودن مرسوله"}
          </button>
        </div>
        {picker}
      </form>
    </div>
  );
}
