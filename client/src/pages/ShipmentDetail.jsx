import { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { Copy, Check, ArrowRight } from "lucide-react";
import Layout from "../components/Layout";
import RouteStepper from "../components/RouteStepper";
import api from "../api/axios";
import { formatDate, formatMoney, stageLabel } from "../stages";

export default function ShipmentDetail() {
  const { id } = useParams();
  const [shipment, setShipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/shipments/${id}`);
      setShipment(data.shipment);
    } catch (err) {
      setError(err.response?.data?.error || "محموله پیدا نشد.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSelectStage(stage) {
    if (!window.confirm(`مرحله محموله به «${stage}» تغییر کند؟`)) return;
    setUpdating(true);
    try {
      await api.patch(`/shipments/${id}/status`, { stage, note: note || undefined });
      setNote("");
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "بروزرسانی وضعیت ناموفق بود.");
    } finally {
      setUpdating(false);
    }
  }

  function copyCode() {
    navigator.clipboard.writeText(shipment.trackingCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (loading) {
    return (
      <Layout>
        <p className="text-ink-soft">در حال بارگذاری...</p>
      </Layout>
    );
  }

  if (error || !shipment) {
    return (
      <Layout>
        <p className="text-danger">{error}</p>
        <Link to="/dashboard" className="text-teal font-semibold text-sm mt-2 inline-block">
          بازگشت به داشبورد
        </Link>
      </Layout>
    );
  }

  const timestamps = {};
  shipment.history.forEach((h) => {
    timestamps[h.stage] = formatDate(h.changedAt);
  });

  return (
    <Layout>
      <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-navy mb-4">
        <ArrowRight size={16} /> بازگشت به داشبورد
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <p className="text-xs text-ink-soft mb-1">کد رهگیری</p>
          <button onClick={copyCode} className="flex items-center gap-2 text-xl font-extrabold text-navy tracking-code">
            {shipment.trackingCode}
            {copied ? <Check size={18} className="text-success" /> : <Copy size={16} className="text-ink-soft" />}
          </button>
        </div>
        {shipment.partnerCompany && (
          <span className="badge bg-teal-soft text-teal">ثبت‌شده توسط: {shipment.partnerCompany.name}</span>
        )}
      </div>

      <div className="card p-6 mb-6">
        <RouteStepper currentStage={shipment.stage} onSelectStage={handleSelectStage} timestamps={timestamps} />
        <div className="mt-6 flex flex-wrap items-end gap-3 border-t border-line pt-5">
          <div className="flex-1 min-w-[200px]">
            <label className="label">یادداشت برای تغییر بعدی وضعیت (اختیاری)</label>
            <input
              className="input"
              placeholder="مثلاً: تحویل به راننده شماره ۲"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={updating}
            />
          </div>
          <p className="text-xs text-ink-soft pb-2.5">برای تغییر مرحله، روی یکی از دایره‌های بالا کلیک کنید.</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">اطلاعات فرستنده</h2>
          <dl className="space-y-2.5 text-sm">
            <Row label="نام" value={shipment.senderName} />
            <Row label="تلفن" value={shipment.senderPhone} />
            <Row label="شهر" value={shipment.senderCity} />
            <Row label="آدرس" value={shipment.senderAddress} />
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">اطلاعات گیرنده</h2>
          <dl className="space-y-2.5 text-sm">
            <Row label="نام" value={shipment.receiverName} />
            <Row label="تلفن" value={shipment.receiverPhone} />
            <Row label="شهر" value={shipment.receiverCity} />
            <Row label="آدرس" value={shipment.receiverAddress} />
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">جزئیات مالی و زمانی</h2>
          <dl className="space-y-2.5 text-sm">
            <Row label="هزینه" value={formatMoney(shipment.cost, shipment.currency)} />
            <Row label="تاریخ ثبت" value={formatDate(shipment.registeredAt)} />
            <Row label="تاریخ تخمینی تحویل" value={formatDate(shipment.estimatedDeliveryDate)} />
            <Row label="تاریخ تحویل واقعی" value={formatDate(shipment.actualDeliveryDate)} />
            {shipment.notes && <Row label="توضیحات" value={shipment.notes} />}
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">تاریخچه وضعیت</h2>
          <ul className="space-y-3 text-sm">
            {shipment.history.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-3 border-b border-line pb-2.5 last:border-0">
                <div>
                  <p className="font-semibold text-navy">{stageLabel(h.stage)}</p>
                  {h.note && <p className="text-ink-soft text-xs mt-0.5">{h.note}</p>}
                </div>
                <span className="text-ink-soft text-xs whitespace-nowrap">{formatDate(h.changedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Layout>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="font-medium text-ink text-left">{value || "—"}</dd>
    </div>
  );
}
