import { useState, useEffect } from "react";
import MoneyInput from "../components/MoneyInput";
import { useNavigate, Link } from "react-router-dom";
import { FileText, PlusCircle, Trash2, AlertTriangle } from "lucide-react";
import Layout from "../components/Layout";
import ParcelItemsEditor from "../components/ParcelItemsEditor";
import api from "../api/axios";
import { PAYMENT_METHODS, DELIVERY_METHODS } from "../constants";
import { emptyItem, applyItemsSummary, cleanItems } from "../parcelItems";
import { suggestNearestWarehouse } from "../nearestWarehouse";
import AddressMapPicker from "../components/AddressMapPicker";

const emptyParcel = () => ({
  receiverName: "", receiverPhone: "", receiverCity: "", receiverAddress: "",
  destinationHub: "",
  items: [emptyItem()], goodsValue: "",
  paymentMethod: "PREPAID", deliveryMethod: "AT_TERMINAL", freightCost: "", insuranceCost: "",
});

export default function InvoiceForm() {
  const navigate = useNavigate();
  const [partners, setPartners] = useState([]);
  const [loadingPartners, setLoadingPartners] = useState(true);
  const [partnerCompanyId, setPartnerCompanyId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [senderCity, setSenderCity] = useState("");
  const [senderAddress, setSenderAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [parcels, setParcels] = useState([emptyParcel()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // پیشنهاد نزدیک‌ترین انبار تخلیه بار برای هر گیرنده - کلید = ایندکس ردیف
  const [hubSuggestions, setHubSuggestions] = useState({});
  const [hubLoading, setHubLoading] = useState({});

  useEffect(() => {
    api.get("/admin/partners")
      .then(({ data }) => setPartners(data.partners))
      .finally(() => setLoadingPartners(false));
  }, []);

  function handlePartnerChange(e) {
    const id = e.target.value;
    setPartnerCompanyId(id);
    const partner = partners.find((p) => String(p.id) === id);
    if (partner) {
      setCompanyName(partner.name);
      // Convenience only - staff can still edit these before submitting.
      if (!senderName) setSenderName(partner.name);
      if (!senderPhone && partner.contactPhone) setSenderPhone(partner.contactPhone);
    }
  }

  function updateParcel(index, field) {
    return (e) => {
      const value = e.target.value;
      setParcels((list) => list.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
    };
  }

  function updateParcelItems(index, items) {
    setParcels((list) => list.map((p, i) => (i === index ? { ...p, items } : p)));
  }

  // موقع خروج از فیلد «آدرس گیرنده»، آدرس geocode می‌شود و نزدیک‌ترین انبار
  // تخلیه بار پیشنهاد می‌شود - فقط اگر کاربر خودش چیزی توی «مقصد» ننوشته باشد
  // مقدار پیشنهادی جایگزین می‌شود؛ در غیر این صورت فقط به‌عنوان راهنما نشان
  // داده می‌شود و کاربر خودش تصمیم می‌گیرد جایگزین کند یا نه.
  async function suggestHubForRow(index, address, point) {
    if (!point && !address) return;
    setHubLoading((m) => ({ ...m, [index]: true }));
    const result = await suggestNearestWarehouse(address, parcels[index]?.receiverCity, point);
    setHubLoading((m) => ({ ...m, [index]: false }));
    setHubSuggestions((m) => ({ ...m, [index]: result }));
    if (result) {
      setParcels((list) =>
        list.map((p, i) => (i === index && !p.destinationHub ? { ...p, destinationHub: result.label } : p))
      );
    }
  }

  function addParcelRow() {
    // New receivers are added above the existing ones, not below - the most
    // recently added receiver should always be the top row.
    setParcels((list) => [emptyParcel(), ...list]);
  }

  function removeParcelRow(index) {
    setParcels((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : list));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!partnerCompanyId) {
      setError("لطفاً شرکت مربوط به این فاکتور را انتخاب کنید تا برای آن شرکت هم قابل مشاهده باشد.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const parcelsPayload = parcels.map((p) => applyItemsSummary(p, cleanItems(p.items)));
      const { data } = await api.post("/invoices", {
        invoiceNumber, companyName, partnerCompanyId, senderName, senderPhone, senderCity, senderAddress, notes,
        parcels: parcelsPayload,
      });
      navigate(`/invoices/${data.invoice.id}`);
    } catch (err) {
      setError(err.response?.data?.error || "ثبت فاکتور با خطا مواجه شد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout wide>
      <div className="max-w-6xl">
        <div className="flex items-center gap-2 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <FileText size={20} />
          </div>
          <h1 className="text-2xl font-extrabold text-navy">ثبت فاکتور جدید</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="card p-6 space-y-4">
            <h2 className="font-bold text-navy">اطلاعات فاکتور و فرستنده</h2>

            {!loadingPartners && partners.length === 0 && (
              <div className="flex items-start gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm text-navy">
                <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                <div>
                  هنوز هیچ شرکتی ثبت نشده. اول باید شرکت را از بخش{" "}
                  <Link to="/partners" className="font-bold underline">شرکت‌های طرف قرارداد</Link> اضافه کنید،
                  بعد بتوانید برایش فاکتور بزنید.
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="label">شرکت *</label>
                <select
                  required
                  className="input"
                  value={partnerCompanyId}
                  onChange={handlePartnerChange}
                  disabled={loadingPartners || partners.length === 0}
                >
                  <option value="">{loadingPartners ? "در حال بارگذاری..." : "انتخاب کنید..."}</option>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <p className="text-xs text-ink-soft mt-1">
                  انتخاب شرکت الزامی است تا این فاکتور برای همان شرکت (در صورت داشتن حساب کاربری) هم قابل مشاهده باشد.
                </p>
              </div>
              <div>
                <label className="label">شماره فاکتور <span className="text-ink-soft font-normal">(خالی بگذارید تا خودکار صادر شود)</span></label>
                <input className="input" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
              </div>
              <div>
                <label className="label">نام ثبت‌کننده *</label>
                <input required className="input" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
              </div>
              <div>
                <label className="label">شماره فرستنده</label>
                <input className="input" value={senderPhone} onChange={(e) => setSenderPhone(e.target.value)} />
              </div>
              <div>
                <label className="label">شهر مبدا</label>
                <input className="input" value={senderCity} onChange={(e) => setSenderCity(e.target.value)} />
              </div>
              <div>
                <label className="label">آدرس فرستنده</label>
                <input className="input" value={senderAddress} onChange={(e) => setSenderAddress(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="label">یادداشت‌های فاکتور</label>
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

            <div className="space-y-4">
              {parcels.map((p, i) => (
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
                      <label className="label">شماره گیرنده</label>
                      <input required pattern="09[0-9]{9}" title="موبایل ۱۱ رقمی با شروع ۰۹" className="input" value={p.receiverPhone} onChange={e=>updateParcel(i,"receiverPhone")({target:{value:e.target.value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15))}})} />
                    </div>
                    <div>
                      <label className="label">شهر مقصد</label>
                      <input className="input" placeholder="مثال: مشهد" value={p.receiverCity} onChange={updateParcel(i, "receiverCity")} />
                    </div>
                    <div>
                      <label className="label">آدرس گیرنده</label>
                      <input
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
                          پیشنهاد: {hubSuggestions[i].label} (~{hubSuggestions[i].distanceKm} کیلومتر)
                        </p>
                      )}
                      {!hubLoading[i] && hubSuggestions[i] === null && p.receiverAddress && (
                        <p className="text-xs text-ink-soft mt-1">انباری برای این آدرس پیدا نشد - دستی وارد کنید.</p>
                      )}
                    </div>
                    <div className="col-span-full">
                      <ParcelItemsEditor items={p.items} onChange={(items) => updateParcelItems(i, items)} />
                    </div>
                    <div>
                      <label className="label">مجموع ارزش مرسوله</label>
                      <MoneyInput className="input" value={p.goodsValue} onChange={updateParcel(i, "goodsValue")} />
                    </div>
                    <div>
                      <label className="label">شیوه پرداخت</label>
                      <select className="input" value={p.paymentMethod} onChange={updateParcel(i, "paymentMethod")}>
                        {PAYMENT_METHODS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">محل تحویل</label>
                      <select className="input" value={p.deliveryMethod} onChange={updateParcel(i, "deliveryMethod")}>
                        {DELIVERY_METHODS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">کرایه</label>
                      <MoneyInput className="input" value={p.freightCost} onChange={updateParcel(i, "freightCost")} />
                    </div>
                    <div>
                      <label className="label">بیمه</label>
                      <MoneyInput className="input" value={p.insuranceCost} onChange={updateParcel(i, "insuranceCost")} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-soft mt-2">
              بعد از ثبت، از صفحه فاکتور می‌توانید برای هر گیرنده اطلاعات بیشتر (باربری، بیجک، فایل‌ها، کسری کالا و...) اضافه کنید.
            </p>
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => navigate(-1)} className="btn-ghost border border-line">انصراف</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "در حال ثبت..." : "ثبت فاکتور"}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
