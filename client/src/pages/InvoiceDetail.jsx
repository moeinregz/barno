import { useEffect, useState, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Pencil, Trash2, PlusCircle, Copy, Check, Printer, Files,
} from "lucide-react";
import Layout from "../components/Layout";
import ParcelFormModal from "../components/ParcelFormModal";
import NewTicketModal from "../components/NewTicketModal";
import ParcelsTable from "../components/ParcelsTable";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../stages";
import { receiptStatusLabel } from "../constants";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const isEmployee = user?.role === "EMPLOYEE";
  const isCompany = user?.role === "COMPANY";

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState("");

  const [editingParcel, setEditingParcel] = useState(null); // null = closed, {} = new, {...} = edit
  const [editingInvoiceInfo, setEditingInvoiceInfo] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState(null);
  const [ticketParcel, setTicketParcel] = useState(null); // parcel to pre-fill a new ticket with

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get(`/invoices/${id}`);
      setInvoice(data.invoice);
    } catch (err) {
      setError(err.response?.data?.error || "فاکتور پیدا نشد.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["invoices", "parcels"], () => load({ silent: true }));

  function copyInvoiceNumber() {
    navigator.clipboard.writeText(invoice.invoiceNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleDeleteParcel(parcelId) {
    if (!window.confirm("این مرسوله حذف شود؟")) return;
    try {
      await api.delete(`/parcels/${parcelId}`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "حذف مرسوله ناموفق بود.");
    }
  }

  async function handleToggleReceiptStatus() {
    const next = invoice.receiptStatus === "ISSUED" ? "PENDING" : "ISSUED";
    try {
      await api.put(`/invoices/${id}`, { receiptStatus: next });
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تغییر وضعیت رسید ناموفق بود.");
    }
  }

  function openInvoiceInfoEdit() {
    setInvoiceForm({
      invoiceNumber: invoice.invoiceNumber,
      companyName: invoice.companyName || "",
      senderName: invoice.senderName,
      senderPhone: invoice.senderPhone || "",
      senderCity: invoice.senderCity || "",
      senderAddress: invoice.senderAddress || "",
      notes: invoice.notes || "",
    });
    setEditingInvoiceInfo(true);
  }

  async function saveInvoiceInfo(e) {
    e.preventDefault();
    try {
      await api.put(`/invoices/${id}`, invoiceForm);
      setEditingInvoiceInfo(false);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره اطلاعات فاکتور ناموفق بود.");
    }
  }

  async function handleDeleteInvoice() {
    if (!window.confirm(`فاکتور «${invoice.invoiceNumber}» به‌طور کامل حذف شود؟ همه‌ی مرسوله‌های آن هم حذف می‌شوند و این عمل قابل بازگشت نیست.`)) return;
    try {
      await api.delete(`/invoices/${id}`);
      navigate("/dashboard");
    } catch (err) {
      alert(err.response?.data?.error || "حذف فاکتور ناموفق بود.");
    }
  }

  if (loading) {
    return (
      <Layout wide>
        <p className="text-ink-soft">در حال بارگذاری...</p>
      </Layout>
    );
  }

  if (error || !invoice) {
    return (
      <Layout wide>
        <p className="text-danger">{error}</p>
        <Link to="/dashboard" className="text-teal font-semibold text-sm mt-2 inline-block">
          بازگشت به داشبورد
        </Link>
      </Layout>
    );
  }

  return (
    <Layout wide>
      <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-navy mb-4">
        <ArrowRight size={16} /> بازگشت به داشبورد
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <p className="text-xs text-ink-soft mb-1">فاکتور</p>
          <button onClick={copyInvoiceNumber} className="flex items-center gap-2 text-xl font-extrabold text-navy tracking-code">
            {invoice.invoiceNumber}
            {copied ? <Check size={18} className="text-success" /> : <Copy size={16} className="text-ink-soft" />}
          </button>
          <p className="text-sm text-ink-soft mt-1">
            {invoice.companyName || "ثبت دستی"} · ثبت‌کننده: {invoice.senderName} · ثبت‌شده در {formatDate(invoice.registeredAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin ? (
            <button
              onClick={handleToggleReceiptStatus}
              className={`badge cursor-pointer ${invoice.receiptStatus === "ISSUED" ? "bg-success/10 text-success" : "bg-line text-ink-soft"}`}
            >
              رسید: {receiptStatusLabel(invoice.receiptStatus)}
            </button>
          ) : (
            <span className={`badge ${invoice.receiptStatus === "ISSUED" ? "bg-success/10 text-success" : "bg-line text-ink-soft"}`}>
              رسید: {receiptStatusLabel(invoice.receiptStatus)}
            </span>
          )}
          {isAdmin && (
            <button onClick={openInvoiceInfoEdit} className="btn-ghost border border-line">
              <Pencil size={15} /> ویرایش اطلاعات فاکتور
            </button>
          )}
          {(isAdmin || isCompany || isEmployee) && invoice.approvalStatus === "APPROVED" && (
            <Link to={`/invoices/${invoice.id}/print-labels`} className="btn-ghost border border-line">
              <Printer size={15} /> چاپ برچسب‌ها
            </Link>
          )}
          {(isAdmin || isEmployee) && (
            <Link to={`/invoices/${invoice.id}/receipts`} className="btn-ghost border border-line">
              <Files size={15} /> مشاهده همه رسید‌ها
            </Link>
          )}
          {isAdmin && (
            <button onClick={handleDeleteInvoice} className="btn-ghost border border-danger/30 text-danger">
              <Trash2 size={15} /> حذف فاکتور
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <SummaryCard label="تعداد گیرندگان" value={invoice.receiverCount} />
        <SummaryCard label="تعداد مرسوله‌ها" value={invoice.parcelCount} />
        {!isEmployee && (
          <SummaryCard label="جمع کل صورت‌حساب" value={formatMoney(invoice.totalAmount, invoice.parcels?.[0]?.currency)} />
        )}
      </div>

      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-navy">مرسوله‌های این فاکتور</h2>
        {isAdmin && (
          <button onClick={() => setEditingParcel({})} className="btn-accent">
            <PlusCircle size={16} /> افزودن گیرنده/مرسوله
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 mb-3">
        <input
          className="input max-w-xs"
          placeholder="جستجو بین گیرندگان (نام، تلفن، شهر، کد رهگیری)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button onClick={() => setSearch("")} className="text-xs text-ink-soft hover:text-danger">
            پاک کردن
          </button>
        )}
      </div>

      <ParcelsTable
        parcels={invoice.parcels.filter((p) => {
          if (!search.trim()) return true;
          const q = search.trim().toLowerCase();
          return [p.receiverName, p.receiverPhone, p.receiverCity, p.receiverAddress, p.trackingCode].some(
            (v) => v && String(v).toLowerCase().includes(q)
          );
        })}
        isAdmin={isAdmin}
        isEmployee={isEmployee}
        onReload={() => load({ silent: true })}
        onEdit={(p) => setEditingParcel(p)}
        onDelete={(p) => handleDeleteParcel(p.id)}
        onTicket={(p) => setTicketParcel(p)}
      />
      <div className="mb-8" />

      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">اطلاعات فرستنده (مشترک این فاکتور)</h2>
          <dl className="space-y-2.5 text-sm">
            <Row label="نام شرکت" value={invoice.companyName} />
            {invoice.pickupDriver && <Row label="راننده ورودی" value={[invoice.pickupDriver,invoice.pickupPlate,invoice.pickupSite].filter(Boolean).join(" · ")}/>}
            <Row label="نام ثبت‌کننده" value={invoice.senderName} />
            <Row label="تلفن" value={invoice.senderPhone} />
            <Row label="شهر مبدا" value={invoice.senderCity} />
            <Row label="آدرس" value={invoice.senderAddress} />
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="font-bold text-navy mb-4">یادداشت‌های فاکتور</h2>
          <p className="text-sm text-ink-soft">{invoice.notes || "یادداشتی ثبت نشده است."}</p>
        </div>
      </div>

      {isAdmin && editingParcel !== null && (
        <ParcelFormModal
          invoiceId={invoice.id}
          payerLabels={invoice.payerLabels}
          pakshomaCodes={invoice.pakshomaCodes}
          parcel={editingParcel.id ? editingParcel : null}
          onClose={() => setEditingParcel(null)}
          onSaved={() => {
            setEditingParcel(null);
            load();
          }}
        />
      )}

      {isAdmin && editingInvoiceInfo && invoiceForm && (
        <div className="fixed inset-0 bg-navy/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form onSubmit={saveInvoiceInfo} className="card w-full max-w-lg p-6 space-y-4">
            <h2 className="font-extrabold text-navy text-lg">ویرایش اطلاعات فاکتور</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">شماره فاکتور</label>
                <input className="input" value={invoiceForm.invoiceNumber} onChange={(e) => setInvoiceForm((f) => ({ ...f, invoiceNumber: e.target.value }))} />
              </div>
              <div>
                <label className="label">نام شرکت</label>
                <input className="input" value={invoiceForm.companyName} onChange={(e) => setInvoiceForm((f) => ({ ...f, companyName: e.target.value }))} />
              </div>
              <div>
                <label className="label">نام ثبت‌کننده</label>
                <input className="input" value={invoiceForm.senderName} onChange={(e) => setInvoiceForm((f) => ({ ...f, senderName: e.target.value }))} />
              </div>
              <div>
                <label className="label">شماره فرستنده</label>
                <input className="input" value={invoiceForm.senderPhone} onChange={(e) => setInvoiceForm((f) => ({ ...f, senderPhone: e.target.value }))} />
              </div>
              <div>
                <label className="label">شهر مبدا</label>
                <input className="input" value={invoiceForm.senderCity} onChange={(e) => setInvoiceForm((f) => ({ ...f, senderCity: e.target.value }))} />
              </div>
              <div>
                <label className="label">آدرس فرستنده</label>
                <input className="input" value={invoiceForm.senderAddress} onChange={(e) => setInvoiceForm((f) => ({ ...f, senderAddress: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">یادداشت‌ها</label>
              <textarea className="input" rows={3} value={invoiceForm.notes} onChange={(e) => setInvoiceForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingInvoiceInfo(false)} className="btn-ghost border border-line">انصراف</button>
              <button type="submit" className="btn-primary">ذخیره</button>
            </div>
          </form>
        </div>
      )}

      {ticketParcel && (
        <NewTicketModal
          initialParcel={{ ...ticketParcel, invoiceNumber: invoice.invoiceNumber, partnerCompanyId: invoice.partnerCompanyId }}
          onClose={() => setTicketParcel(null)}
          onCreated={() => setTicketParcel(null)}
        />
      )}
    </Layout>
  );
}

function SummaryCard({ label, value }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-ink-soft mb-1">{label}</p>
      <p className="text-lg font-extrabold text-navy">{value}</p>
    </div>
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
