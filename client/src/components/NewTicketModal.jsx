import { useState, useEffect } from "react";
import { X } from "lucide-react";
import api from "../api/axios";
import FileUploadField from "./FileUploadField";
import { TICKET_TITLES, TICKET_PRIORITIES } from "../ticketConstants";
import { useAuth } from "../context/AuthContext";

/**
 * @param {object} [initialParcel] - when opened from a parcel row, pre-fills
 * and locks the connected parcel/receiver info (with an invoiceNumber field
 * added on top for display).
 */
export default function NewTicketModal({ initialParcel, onClose, onCreated }) {
  const { user } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "EMPLOYEE";
  const [title, setTitle] = useState(TICKET_TITLES[0]);
  const [priority, setPriority] = useState("MEDIUM");
  const [message, setMessage] = useState("");
  const [invoiceQuery, setInvoiceQuery] = useState(
    initialParcel ? `${initialParcel.invoiceNumber} - ${initialParcel.receiverName}` : ""
  );
  const [invoiceResults, setInvoiceResults] = useState([]);
  const [selectedParcel, setSelectedParcel] = useState(initialParcel || null);
  const [receiverName, setReceiverName] = useState(initialParcel?.receiverName || "");
  const [receiverPhone, setReceiverPhone] = useState(initialParcel?.receiverPhone || "");
  const [destinationCity, setDestinationCity] = useState(initialParcel?.receiverCity || "");
  const [attachmentUrl, setAttachmentUrl] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialParcel) return; // parcel is locked, no need to search
    if (invoiceQuery.trim().length < 2) {
      setInvoiceResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      try {
        const { data } = await api.get("/invoices", { params: { search: invoiceQuery, pageSize: 5 } });
        const parcels = data.items.flatMap((inv) =>
          (inv.parcels || []).map((p) => ({ ...p, invoiceNumber: inv.invoiceNumber, partnerCompanyId: inv.partnerCompanyId }))
        );
        setInvoiceResults(parcels.slice(0, 8));
      } catch {
        setInvoiceResults([]);
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [invoiceQuery, initialParcel]);

  function pickParcel(p) {
    setSelectedParcel(p);
    setReceiverName(p.receiverName || "");
    setReceiverPhone(p.receiverPhone || "");
    setDestinationCity(p.receiverCity || "");
    setInvoiceQuery(`${p.invoiceNumber} - ${p.receiverName}`);
    setInvoiceResults([]);
  }

  function clearParcel() {
    setSelectedParcel(null);
    setInvoiceQuery("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (isStaff && !selectedParcel) {
      setError("برای ثبت تیکت، ابتدا فاکتور/گیرنده را از فهرست جستجو انتخاب کنید تا شرکت مشخص شود.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/tickets", {
        title, priority, message,
        parcelId: selectedParcel?.id,
        partnerCompanyId: isStaff ? selectedParcel?.partnerCompanyId : undefined,
        receiverName, receiverPhone, destinationCity,
        attachmentUrl,
      });
      onCreated();
    } catch (err) {
      setError(err.response?.data?.error || "ثبت تیکت ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-extrabold text-navy text-lg">ثبت تیکت جدید</h2>
          <button onClick={onClose} className="text-ink-soft hover:text-danger"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">عنوان *</label>
            <select required className="input" value={title} onChange={(e) => setTitle(e.target.value)}>
              {TICKET_TITLES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">اولویت</label>
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              {TICKET_PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>

          <div className="relative">
            <label className="label">
              {initialParcel ? "متصل به مرسوله" : isStaff ? "اتصال به فاکتور * (جستجو با شماره فاکتور یا نام گیرنده)" : "اتصال به فاکتور (اختیاری - جستجو با شماره فاکتور یا نام گیرنده)"}
            </label>
            <div className="relative">
              <input
                className="input"
                value={invoiceQuery}
                readOnly={Boolean(initialParcel)}
                onChange={(e) => {
                  setInvoiceQuery(e.target.value);
                  if (selectedParcel) setSelectedParcel(null);
                }}
                placeholder="مثلاً INV-1050"
              />
              {selectedParcel && !initialParcel && (
                <button type="button" onClick={clearParcel} className="absolute top-1/2 -translate-y-1/2 left-3 text-ink-soft hover:text-danger">
                  <X size={15} />
                </button>
              )}
            </div>
            {invoiceResults.length > 0 && (
              <ul className="absolute z-20 mt-1 w-full card max-h-44 overflow-y-auto divide-y divide-line">
                {invoiceResults.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => pickParcel(p)} className="w-full text-right px-4 py-2.5 text-sm hover:bg-bg">
                      <p className="font-semibold text-navy">{p.invoiceNumber} — {p.receiverName}</p>
                      <p className="text-xs text-ink-soft">{p.receiverCity || ""}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">نام گیرنده</label>
              <input className="input" value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
            </div>
            <div>
              <label className="label">شماره گیرنده</label>
              <input className="input" value={receiverPhone} onChange={(e) => setReceiverPhone(e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">شهر مقصد</label>
              <input className="input" value={destinationCity} onChange={(e) => setDestinationCity(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="label">توضیحات مشکل *</label>
            <textarea required rows={4} className="input" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>

          <FileUploadField label="پیوست (اختیاری - عکس یا PDF)" value={attachmentUrl} onChange={setAttachmentUrl} />

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-ghost border border-line">انصراف</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? "در حال ثبت..." : "ثبت تیکت"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
