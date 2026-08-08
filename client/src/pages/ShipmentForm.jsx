import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PackagePlus } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";

const empty = {
  senderName: "", senderPhone: "", senderCity: "", senderAddress: "",
  receiverName: "", receiverPhone: "", receiverCity: "", receiverAddress: "",
  cost: "", currency: "تومان", estimatedDeliveryDate: "", notes: "",
};

export default function ShipmentForm() {
  const navigate = useNavigate();
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function update(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data } = await api.post("/shipments", form);
      navigate(`/shipments/${data.shipment.id}`);
    } catch (err) {
      setError(err.response?.data?.error || "ثبت محموله با خطا مواجه شد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout>
      <div className="max-w-3xl">
        <div className="flex items-center gap-2 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <PackagePlus size={20} />
          </div>
          <h1 className="text-2xl font-extrabold text-navy">ثبت محموله جدید</h1>
        </div>

        <form onSubmit={handleSubmit} className="card p-6 space-y-6">
          <section>
            <h2 className="font-bold text-navy mb-3">اطلاعات فرستنده</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">نام فرستنده *</label>
                <input required className="input" value={form.senderName} onChange={update("senderName")} />
              </div>
              <div>
                <label className="label">شماره تماس</label>
                <input className="input" value={form.senderPhone} onChange={update("senderPhone")} />
              </div>
              <div>
                <label className="label">شهر مبدا</label>
                <input className="input" value={form.senderCity} onChange={update("senderCity")} />
              </div>
              <div>
                <label className="label">آدرس</label>
                <input className="input" value={form.senderAddress} onChange={update("senderAddress")} />
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-bold text-navy mb-3">اطلاعات گیرنده</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">نام گیرنده *</label>
                <input required className="input" value={form.receiverName} onChange={update("receiverName")} />
              </div>
              <div>
                <label className="label">شماره تماس</label>
                <input className="input" value={form.receiverPhone} onChange={update("receiverPhone")} />
              </div>
              <div>
                <label className="label">شهر مقصد</label>
                <input className="input" value={form.receiverCity} onChange={update("receiverCity")} />
              </div>
              <div>
                <label className="label">آدرس</label>
                <input className="input" value={form.receiverAddress} onChange={update("receiverAddress")} />
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-bold text-navy mb-3">جزئیات بار</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="label">هزینه</label>
                <input type="number" min="0" className="input" value={form.cost} onChange={update("cost")} />
              </div>
              <div>
                <label className="label">واحد پول</label>
                <input className="input" value={form.currency} onChange={update("currency")} />
              </div>
              <div>
                <label className="label">تاریخ تخمینی تحویل</label>
                <input type="date" className="input" value={form.estimatedDeliveryDate} onChange={update("estimatedDeliveryDate")} />
              </div>
            </div>
            <div className="mt-4">
              <label className="label">توضیحات</label>
              <textarea className="input" rows={3} value={form.notes} onChange={update("notes")} />
            </div>
          </section>

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => navigate(-1)} className="btn-ghost border border-line">
              انصراف
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "در حال ثبت..." : "ثبت محموله و صدور کد رهگیری"}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
