import { useState } from "react";
import MoneyInput from "../components/MoneyInput";
import { useNavigate } from "react-router-dom";
import { FileText, PlusCircle, Trash2, Clock } from "lucide-react";
import Layout from "../components/Layout";
import ParcelItemsEditor from "../components/ParcelItemsEditor";
import api from "../api/axios";
import { paymentMethodOptions, DELIVERY_METHODS } from "../constants";
import { useAuth } from "../context/AuthContext";
import { emptyItem, applyItemsSummary, cleanItems } from "../parcelItems";
import { suggestNearestWarehouse } from "../nearestWarehouse";
import AddressMapPicker from "../components/AddressMapPicker";

const emptyParcel = () => ({
  receiverName: "", receiverPhone: "", receiverCity: "", receiverAddress: "",
  destinationHub: "",
  items: [emptyItem()], goodsValue: "",
  paymentMethod: "PREPAID", deliveryMethod: "AT_TERMINAL", insuranceType: "GOLDEN",
});

export default function CompanyInvoiceForm() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const paymentOptions = paymentMethodOptions(Boolean(user?.payerLabels));
  const [senderName, setSenderName] = useState("");
  const [notes, setNotes] = useState("");
  const [parcels, setParcels] = useState([emptyParcel()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [hubSuggestions, setHubSuggestions] = useState({});
  const [hubLoading, setHubLoading] = useState({});

  function updateParcel(index, field) {
    return (e) => {
      const value = e.target.value;
      setParcels((list) => list.map((p, i) => (i === index ? { ...p, [field]: value, ...(field==="destinationHub"?{_auto:false}:{}),...(["receiverCity","deliveryMethod"].includes(field)&&p._auto?{destinationHub:""}:{}) } : p)));
      if(field==="deliveryMethod")suggestHubForRow(index,parcels[index].receiverAddress,null,value);
    };
  }

  function updateParcelItems(index, items) {
    setParcels((list) => list.map((p, i) => (i === index ? { ...p, items } : p)));
  }

  async function suggestHubForRow(index, address, point,method=parcels[index]?.deliveryMethod) {
    if (!point && !address && !parcels[index]?.receiverCity) return;
    setHubLoading((m) => ({ ...m, [index]: true }));
    const result = await suggestNearestWarehouse(address, parcels[index]?.receiverCity, point,undefined,method);
    setHubLoading((m) => ({ ...m, [index]: false }));
    setHubSuggestions((m) => ({ ...m, [index]: result }));
    if (result) {
      setParcels((list) =>
        list.map((p, i) => (i === index && p.deliveryMethod===method && p.receiverCity===parcels[index]?.receiverCity && (!p.destinationHub||p._auto) ? { ...p, destinationHub: result.label,_auto:true } : p))
      );
    }
  }

  function addParcelRow() {
    // New receivers are added above the existing ones, not below - the most
    // recently added receiver should always be the top row.
    setParcels((list) => [emptyParcel(), ...list]);
  }

  // A manually-typed "مجموع ارزش مرسوله" always takes priority over the
  // sum computed from the item rows below it. هر قلم خودش ارزش کل است
  // (نه ارزش واحد)، پس بدون ضرب در تعداد جمع می‌شود.
  function parcelGoodsValue(p) {
    if (p.goodsValue !== "" && p.goodsValue != null) return Number(p.goodsValue) || 0;
    return (p.items || []).reduce((s, it) => s + (Number(it.goodsValue) || 0), 0);
  }

  function removeParcelRow(index) {
    setParcels((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : list));
  }

  const grandTotal = parcels.reduce((sum, p) => sum + parcelGoodsValue(p), 0);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const parcelsPayload = parcels.map((p) => applyItemsSummary(p, cleanItems(p.items)));
      await api.post("/invoices/mine", {
        senderName, notes,
        parcels: parcelsPayload,
      });
      navigate("/dashboard?submitted=1");
    } catch (err) {
      setError(err.response?.data?.error || "ثبت درخواست با خطا مواجه شد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout wide>
      <div className="max-w-6xl">
        <div className="flex items-center gap-2 mb-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <FileText size={20} />
          </div>
          <h1 className="text-2xl font-extrabold text-navy">ثبت درخواست بار جدید</h1>
        </div>

        <div className="flex items-start gap-3 rounded-xl bg-teal-soft px-4 py-3 text-sm text-navy mb-6">
          <Clock size={18} className="shrink-0 mt-0.5 text-teal" />
          <div>
            این درخواست بعد از ارسال، برای بررسی و تایید ادمین فرستاده می‌شود و پس از تایید در داشبورد شما نمایش داده خواهد شد.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="card p-6 space-y-4">
            <h2 className="font-bold text-navy">اطلاعات فرستنده</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">نام ثبت‌کننده *</label>
                <input required className="input" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="label">یادداشت‌ها برای ادمین</label>
              <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-navy">گیرندگان و مرسوله‌ها</h2>
              <button type="button" onClick={addParcelRow} className="btn-accent">
                <PlusCircle size={16} /> افزودن گیرنده
              </button>
            </div>
            <p className="text-xs text-ink-soft mb-3">
              کرایه توسط ادمین موقع تایید فاکتور تعیین می‌شود.
            </p>

            <div className="space-y-4">
              {parcels.map((p, i) => {
                const parcelTotal = parcelGoodsValue(p);
                return (
                <div key={i} className="card p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-navy text-sm">گیرنده {i + 1}</h3>
                    {parcels.length > 1 && (
                      <button type="button" onClick={() => removeParcelRow(i)} className="text-ink-soft hover:text-danger">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="label">نام گیرنده *</label>
                      <input required className="input" value={p.receiverName} onChange={updateParcel(i, "receiverName")} />
                    </div>
                    <div>
                      <label className="label">شماره گیرنده *</label>
                      <input required pattern="09[0-9]{9}" title="موبایل ۱۱ رقمی با شروع ۰۹" className="input" value={p.receiverPhone} onChange={e=>updateParcel(i,"receiverPhone")({target:{value:e.target.value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15))}})} />
                    </div>
                    <div>
                      <label className="label">شهر مقصد *</label>
                      <input required className="input" placeholder="مثال: مشهد" value={p.receiverCity} onChange={updateParcel(i, "receiverCity")} />
                    </div>
                    <div>
                      <label className="label">نوع بیمه</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setParcels((list) => list.map((pp, ii) => (ii === i ? { ...pp, insuranceType: "NORMAL" } : pp)))}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition ${p.insuranceType === "NORMAL" ? "border-teal bg-teal-soft text-teal" : "border-line text-ink-soft"}`}
                        >
                          عادی
                        </button>
                        <button
                          type="button"
                          onClick={() => setParcels((list) => list.map((pp, ii) => (ii === i ? { ...pp, insuranceType: "GOLDEN" } : pp)))}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition ${p.insuranceType === "GOLDEN" ? "border-accent bg-accent-soft text-navy" : "border-line text-ink-soft"}`}
                        >
                          طلایی
                        </button>
                      </div>
                    </div>
                    <div className="col-span-full lg:col-span-2">
                      <label className="label">آدرس گیرنده *</label>
                      <textarea
                        required
                        rows={2}
                        className="input"
                        placeholder="مثال: خراسان رضوی، مشهد، بلوار وکیل‌آباد، وکیل‌آباد ۱۰، پلاک ۱۲"
                        value={p.receiverAddress}
                        onChange={updateParcel(i, "receiverAddress")}
                        onBlur={() => suggestHubForRow(i, p.receiverAddress)}
                      />
                      <p className="text-[11px] text-ink-soft mt-1 leading-5">
                        اول نام <b>استان</b> را بنویسید، بعد شهر، خیابان و پلاک. مثال: خراسان رضوی، مشهد، بلوار وکیل‌آباد، وکیل‌آباد ۱۰، پلاک ۱۲
                      </p>
                      <AddressMapPicker onPick={(point) => suggestHubForRow(i, p.receiverAddress, point)} />
                    </div>
                    <div>
                      <label className="label">
                        نزدیک‌ترین انبار تخلیه بار{" "}
                        <span className="text-ink-soft font-normal">(خودکار از روی آدرس - قابل ویرایش)</span>
                      </label>
                      <input className="input" value={p.destinationHub} onChange={updateParcel(i, "destinationHub")} />
                      {hubLoading[i] && <p className="text-xs text-ink-soft mt-1">در حال یافتن نزدیک‌ترین انبار...</p>}
                      {!hubLoading[i] && hubSuggestions[i] && (
                        <p className="text-xs text-teal mt-1">
                          پیشنهاد: {hubSuggestions[i].label} {hubSuggestions[i].distanceKm!=null && `(~${hubSuggestions[i].distanceKm} کیلومتر)`}
                        </p>
                      )}
                      {!hubLoading[i] && hubSuggestions[i] === null && p.receiverAddress && (
                        <p className="text-xs text-ink-soft mt-1">انباری برای این آدرس پیدا نشد - دستی وارد کنید.</p>
                      )}
                    </div>
                    <div>
                      <label className="label">شیوه پرداخت</label>
                      <select className="input" value={p.paymentMethod} onChange={updateParcel(i, "paymentMethod")}>
                        {paymentOptions.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">محل تحویل</label>
                      <select className="input" value={p.deliveryMethod} onChange={updateParcel(i, "deliveryMethod")}>
                        {DELIVERY_METHODS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                    <div className="col-span-full">
                      <ParcelItemsEditor items={p.items} onChange={(items) => updateParcelItems(i, items)} />
                    </div>
                    <div>
                      <label className="label">مجموع ارزش کالا <span className="text-ink-soft font-normal">(اختیاری - اگر خالی بماند، از جمع اقلام بالا محاسبه می‌شود)</span></label>
                      <MoneyInput className="input" value={p.goodsValue} onChange={updateParcel(i, "goodsValue")} />
                    </div>
                  </div>
                  <p className="text-xs text-ink-soft mt-3 text-left">
                    جمع ارزش کالای این گیرنده: <span className="font-bold text-navy">{parcelTotal.toLocaleString("en-US")} ریال</span>
                  </p>
                </div>
              );})}
            </div>

            <div className="card p-4 mt-4 flex items-center justify-between bg-teal-soft">
              <span className="font-bold text-navy">جمع کل ارزش کالا (همه‌ی گیرندگان)</span>
              <span className="font-extrabold text-teal text-lg">{grandTotal.toLocaleString("en-US")} ریال</span>
            </div>
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => navigate(-1)} className="btn-ghost border border-line">انصراف</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "در حال ارسال..." : "ارسال برای تایید ادمین"}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
