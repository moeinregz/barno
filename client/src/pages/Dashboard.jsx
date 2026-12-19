import ShipmentFilters from "../components/ShipmentFilters";
import { useEffect, useState, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, Download, PlusCircle, ChevronRight, ChevronLeft, AlertTriangle, Wallet, CheckCircle2, Receipt, TrendingUp, Users, FileText } from "lucide-react";
import Layout from "../components/Layout";
import StageBadge from "../components/StageBadge";
import ExportColumnsModal from "../components/ExportColumnsModal";
import ParcelsTable from "../components/ParcelsTable";
import ParcelFormModal from "../components/ParcelFormModal";
import StaffOverview from "../components/StaffOverview";
import NewTicketModal from "../components/NewTicketModal";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import api from "../api/axios";
import InvoicePrintButtons from "../components/InvoicePrintButtons";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../stages";
import { paymentMethodLabel } from "../constants";

const RECEIPT_BADGE = {
  PENDING: "bg-line text-ink-soft",
  ISSUED: "bg-success/10 text-success",
};

const ORDER_STATUS_BADGE = {
  NONE: "bg-line text-ink-soft",
  REGISTERED: "bg-teal-soft text-teal",
  IN_PROGRESS: "bg-accent-soft text-navy",
  DELIVERED: "bg-success/10 text-success",
  ISSUE: "bg-danger/10 text-danger",
};

const PAYMENT_BADGE = {
  UNPAID: "bg-danger/10 text-danger",
  PAID: "bg-success/10 text-success",
};

export default function Dashboard() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const isCompany = user?.role === "COMPANY";
  const isEmployee = user?.role === "EMPLOYEE"; // کارمند خلاصه‌ی مالی (بدهی/پرداخت‌شده/جمع کل) را نمی‌بیند
  const [searchParams] = useSearchParams();
  const justSubmitted = searchParams.get("submitted") === "1";

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [crmDraft, setCrmDraft] = useState({});
  const [crmFilters, setCrmFilters] = useState({});
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => {
    const timeout = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
      setReceiverPage(1);
    }, 140);
    return () => clearTimeout(timeout);
  }, [search]);
  const invoiceRequest = useRef(null);
  const summaryRequest = useRef(null);
  const receiverRequest = useRef(null);
  const [receiptStatus, setReceiptStatus] = useState("");
  const [showExportModal, setShowExportModal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [paying, setPaying] = useState(false);
  const [summary, setSummary] = useState(null);
  const [fundSummary, setFundSummary] = useState(null); // COMPANY: خلاصه صندوق خودش
  const [companyFunds, setCompanyFunds] = useState([]); // ADMIN: خلاصه صندوق همه‌ی شرکت‌ها

  // نمای دوم داشبورد: به‌جای فاکتورها، همه‌ی گیرنده‌ها (مرسوله‌ها) را تخت
  // (نه گروه‌بندی‌شده زیر فاکتور) نشان می‌دهد. state و loader جدا از
  // فاکتورها دارد چون endpoint و صفحه‌بندی‌اش کاملاً جداست.
  const [viewMode, setViewMode] = useState("invoices"); // "invoices" | "receivers"
  const [returnOnly, setReturnOnly] = useState(false); // فقط بارهای برگشتی (نمای گیرنده‌ها)
  const [havaleFilter, setHavaleFilter] = useState(""); // فیلتر شماره حواله (نمای گیرنده‌ها)
  const [paymentFilter, setPaymentFilter] = useState(""); // "" | PREPAID | POSTPAID
  const [deliveryFilter, setDeliveryFilter] = useState(""); // "" | AT_TERMINAL | AT_ADDRESS
  const [receiverItems, setReceiverItems] = useState([]);
  const [receiverTotal, setReceiverTotal] = useState(0);
  const [receiverPage, setReceiverPage] = useState(1);
  const [receiverTotalPages, setReceiverTotalPages] = useState(1);
  const [receiverLoading, setReceiverLoading] = useState(false);
  const [editingParcel, setEditingParcel] = useState(null); // ویرایش گیرنده (فقط ادمین) - همان فرم صفحه‌ی فاکتور
  const [ticketParcel, setTicketParcel] = useState(null); // ثبت تیکت برای یک گیرنده

  const load = useCallback(async ({ silent } = {}) => {
    invoiceRequest.current?.abort();
    const request = new AbortController();
    invoiceRequest.current = request;
    if (!silent) setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/invoices", {
        params: { ...crmFilters, search: appliedSearch || undefined, receiptStatus: receiptStatus || undefined, page, pageSize, compact: "1" },
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      if (!request.signal.aborted) setError(err.response?.data?.error || "خطا در دریافت اطلاعات.");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [appliedSearch, receiptStatus, page, pageSize, crmFilters]);

  const loadSummary = useCallback(async () => {
    if (isEmployee) return;
    summaryRequest.current?.abort();
    const request = new AbortController();
    summaryRequest.current = request;
    try {
      const { data } = await api.get("/invoices/summary", {
        params: { ...crmFilters, search: appliedSearch || undefined, receiptStatus: receiptStatus || undefined },
        signal: request.signal,
      });
      if (!request.signal.aborted) setSummary(data);
    } catch (err) {
      // اطلاعات خلاصه صرفاً جنبه‌ی نمایشی دارد؛ خطا در دریافتش نباید جدول اصلی را مختل کند.
    }
  }, [appliedSearch, receiptStatus, isEmployee, crmFilters]);

  useEffect(() => {
    if (viewMode === "invoices") load();
    return () => invoiceRequest.current?.abort();
  }, [load, viewMode]);

  useEffect(() => {
    if (viewMode !== "invoices") return;
    const timeout = setTimeout(loadSummary, appliedSearch ? 400 : 0);
    return () => {
      clearTimeout(timeout);
      summaryRequest.current?.abort();
    };
  }, [loadSummary, viewMode, appliedSearch]);

  const loadReceivers = useCallback(async ({ silent } = {}) => {
    receiverRequest.current?.abort();
    const request = new AbortController();
    receiverRequest.current = request;
    if (!silent) setReceiverLoading(true);
    try {
      const { data } = await api.get("/parcels", {
        signal: request.signal,
        params: {
          ...crmFilters, search: appliedSearch || undefined, page: receiverPage, pageSize: 15,
          returnLoad: returnOnly ? "true" : crmFilters.returnLoad,
          havale: havaleFilter.trim() || crmFilters.havale,
          paymentMethod: paymentFilter || crmFilters.payment,
          deliveryMethod: deliveryFilter || undefined,
        },
      });
      if (request.signal.aborted) return;
      setReceiverItems(data.items);
      setReceiverTotal(data.total);
      setReceiverTotalPages(data.totalPages);
    } catch (err) {
      // خطای این نما نباید کل داشبورد را مختل کند.
    } finally {
      if (!request.signal.aborted) setReceiverLoading(false);
    }
  }, [appliedSearch, receiverPage, returnOnly, havaleFilter, paymentFilter, deliveryFilter, crmFilters]);

  useEffect(() => {
    if (viewMode === "receivers") loadReceivers();
    return () => receiverRequest.current?.abort();
  }, [viewMode, loadReceivers]);

  // خلاصه‌ی مانده/واریزی/مصرف‌شده‌ی صندوق - برای شرکت همکار فقط خودش، برای
  // ادمین همه‌ی شرکت‌ها (خیلی فشرده، فقط برای نمای کلی همین‌جا توی داشبورد).
  const loadFunds = useCallback(() => {
    if (isCompany) {
      api.get("/fund/mine").then(({ data }) => setFundSummary(data)).catch(() => {});
    } else if (isAdmin) {
      api.get("/fund/companies").then(({ data }) => setCompanyFunds(data.items || [])).catch(() => {});
    }
  }, [isCompany, isAdmin]);

  useEffect(() => {
    loadFunds();
  }, [loadFunds]);

  // بلادرنگ: فاکتور/گیرنده/پرداخت جدید بدون رفرش و بدون چشمک‌زدن نمایش داده می‌شود.
  useLiveRefresh(["invoices", "parcels", "fund"], () => {
    if (viewMode === "invoices") { load({ silent: true }); loadSummary(); }
    loadFunds();
    if (viewMode === "receivers") loadReceivers({ silent: true });
  });

  async function handleDeleteReceiver(parcel) {
    if (!window.confirm("این مرسوله حذف شود؟")) return;
    try {
      await api.delete(`/parcels/${parcel.id}`);
      await loadReceivers({ silent: true });
    } catch (err) {
      alert(err.response?.data?.error || "حذف مرسوله ناموفق بود.");
    }
  }

  const [exportAll, setExportAll] = useState(false);

  async function handleExport(columnKeys) {
    setExporting(true);
    try {
      const res = await api.get("/invoices/export", {
        params: {
          ...crmFilters, search: search || undefined,
          receiptStatus: receiptStatus || undefined,
          columns: columnKeys.join(","),
          ids: !exportAll && selectedIds.size ? Array.from(selectedIds).join(",") : undefined,
        },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `invoices-${Date.now()}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setShowExportModal(false);
    } catch (err) {
      alert("دریافت خروجی اکسل با خطا مواجه شد.");
    } finally {
      setExporting(false);
    }
  }

  async function handlePay() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`آیا از پرداخت‌شده بودن ${selectedIds.size} فاکتور انتخاب‌شده مطمئن هستید؟`)) return;

    setPaying(true);
    try {
      await api.post("/invoices/pay", { ids: Array.from(selectedIds) });
      setSelectedIds(new Set());
      await load();
      await loadSummary();
    } catch (err) {
      alert(err.response?.data?.error || "ثبت پرداخت با خطا مواجه شد.");
    } finally {
      setPaying(false);
    }
  }

  async function handleRequestPayment() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`آیا می‌خواهید برای ${selectedIds.size} فاکتور انتخاب‌شده درخواست پرداخت ثبت کنید؟`)) return;

    setPaying(true);
    try {
      await Promise.all(
        Array.from(selectedIds).map((id) => api.post(`/invoices/${id}/request-payment`).catch(() => null))
      );
      setSelectedIds(new Set());
      await load();
      await loadSummary();
    } catch (err) {
      alert(err.response?.data?.error || "ثبت درخواست پرداخت با خطا مواجه شد.");
    } finally {
      setPaying(false);
    }
  }

  function toggleRow(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAllRows() {
    // انتخاب همه فقط برای ردیف‌های همین صفحه است و به انتخاب صفحه‌های دیگر اضافه می‌شود
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allOnPage = items.length > 0 && items.every((inv) => next.has(inv.id));
      items.forEach((inv) => (allOnPage ? next.delete(inv.id) : next.add(inv.id)));
      return next;
    });
  }

  function resetPage(setter) {
    return (value) => {
      setPage(1);
      setReceiverPage(1);
      setter(value);
    };
  }

  return (
    <Layout wide={viewMode === "receivers"}>
      {(isAdmin || isEmployee) && <StaffOverview role={user.role} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h1 className="page-title">داشبورد محموله‌ها</h1>
          <p className="text-sm text-ink-soft mt-1 font-medium">
            <span className="tracking-code font-bold text-navy">{total}</span> فاکتور ثبت‌شده
          </p>
          {selectedIds.size > 0 && (
            <p className="text-sm text-teal mt-1 font-bold">
              جمع {selectedIds.size} فاکتور انتخاب‌شده:{" "}
              {formatMoney(
                items.filter((inv) => selectedIds.has(inv.id)).reduce((sum, inv) => sum + (inv.totalAmount || 0), 0)
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => { setExportAll(true); setShowExportModal(true); }} className="btn-ghost">
            <Download size={16} /> اکسل همه فاکتورها{total ? ` (${total})` : ""}
          </button>
          <button onClick={() => { setExportAll(false); setShowExportModal(true); }} className="btn-ghost">
            <Download size={16} /> خروجی اکسل{selectedIds.size ? ` (${selectedIds.size} مورد انتخاب‌شده)` : ""}
          </button>
          {isAdmin && selectedIds.size > 0 && (
            <button onClick={handlePay} disabled={paying} className="btn-ghost">
              <Wallet size={16} /> {paying ? "در حال ثبت..." : `پرداخت (${selectedIds.size} مورد)`}
            </button>
          )}
          {isCompany && selectedIds.size > 0 && (
            <button onClick={handleRequestPayment} disabled={paying} className="btn-ghost">
              <Wallet size={16} /> {paying ? "در حال ثبت..." : `درخواست پرداخت (${selectedIds.size} مورد)`}
            </button>
          )}
          {isAdmin && (
            <Link to="/invoices/new" className="btn-accent">
              <PlusCircle size={16} /> ثبت فاکتور جدید
            </Link>
          )}
          {isCompany && (
            <Link to="/invoices/new" className="btn-accent">
              <PlusCircle size={16} /> ثبت درخواست بار جدید
            </Link>
          )}
        </div>
      </div>

      {summary && !isEmployee && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          <div className="stat-card text-navy">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-ink-soft">تعداد فاکتور</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy/10 text-navy"><Receipt size={15} /></span>
            </div>
            <p className="text-xl font-black text-navy-darker tracking-code">{summary.invoiceCount}</p>
          </div>
          <div className="stat-card text-danger">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-ink-soft">مجموع بدهی ({summary.unpaidCount} فاکتور)</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-danger/10 text-danger"><Wallet size={15} /></span>
            </div>
            <p className="text-xl money-amount text-danger">{formatMoney(summary.unpaidTotal)}</p>
          </div>
          <div className="stat-card text-success">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-ink-soft">مجموع پرداخت‌شده ({summary.paidCount} فاکتور)</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-success/10 text-success"><CheckCircle2 size={15} /></span>
            </div>
            <p className="text-xl money-amount text-success">{formatMoney(summary.paidTotal)}</p>
          </div>
          <div className="stat-card text-accent-dark">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-ink-soft">جمع کل صورت‌حساب‌ها</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/20 text-accent-dark"><TrendingUp size={15} /></span>
            </div>
            <p className="text-xl money-amount text-navy-darker">{formatMoney(summary.grandTotal)}</p>
          </div>
        </div>
      )}

      {isCompany && fundSummary && (
        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مانده فعلی صندوق</p>
            <p className="text-lg money-amount text-navy">{formatMoney(fundSummary.balance)}</p>
          </div>
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مجموع واریزی</p>
            <p className="text-lg money-amount text-success">{formatMoney(fundSummary.totalDeposited)}</p>
          </div>
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مجموع مصرف‌شده</p>
            <p className="text-lg money-amount text-danger">{formatMoney(fundSummary.totalUsed)}</p>
          </div>
        </div>
      )}

      {isAdmin && companyFunds.length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مانده فعلی صندوق (همه‌ی شرکت‌ها)</p>
            <p className="text-lg money-amount text-navy">
              {formatMoney(companyFunds.reduce((sum, f) => sum + (f.balance || 0), 0))}
            </p>
          </div>
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مجموع واریزی (همه‌ی شرکت‌ها)</p>
            <p className="text-lg money-amount text-success">
              {formatMoney(companyFunds.reduce((sum, f) => sum + (f.totalDeposited || 0), 0))}
            </p>
          </div>
          <div className="stat-card">
            <p className="text-xs font-bold text-ink-soft mb-1">مجموع مصرف‌شده (همه‌ی شرکت‌ها)</p>
            <p className="text-lg money-amount text-danger">
              {formatMoney(companyFunds.reduce((sum, f) => sum + (f.totalUsed || 0), 0))}
            </p>
          </div>
        </div>
      )}

      {justSubmitted && (
        <div className="rounded-xl2 border-2 border-navy/15 bg-teal-soft text-navy text-sm font-bold px-4 py-3 mb-4 shadow-bold-sm">
          درخواست شما با موفقیت ثبت شد و برای بررسی ادمین ارسال شد. به محض تایید، اینجا نمایش داده می‌شود.
        </div>
      )}

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 right-3 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder={
              viewMode === "invoices"
                ? "جستجو: شماره فاکتور، نام شرکت، گیرنده، رهگیری یا تلفن..."
                : "جستجو: نام گیرنده، شماره حواله، شماره فاکتور، کد رهگیری..."
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {viewMode === "invoices" && (
          <select className="input w-auto" value={receiptStatus} onChange={(e) => resetPage(setReceiptStatus)(e.target.value)}>
            <option value="">همه وضعیت‌های رسید</option>
            <option value="PENDING">در انتظار صدور</option>
            <option value="ISSUED">صادر شده</option>
          </select>
        )}
        <details className="w-full rounded-lg border border-line p-2">
        <summary className="cursor-pointer text-sm font-bold text-navy">فیلترهای CRM</summary>
        <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); setCrmFilters(crmDraft); setPage(1); setReceiverPage(1); }}>
          <ShipmentFilters value={crmDraft} onChange={(key, value) => setCrmDraft((current) => ({ ...current, [key]: value }))} />
          <button className="btn-primary" type="submit">اعمال فیلترها</button>
          <button className="btn-ghost" type="button" onClick={() => { setCrmDraft({}); setCrmFilters({}); setPage(1); setReceiverPage(1); }}>پاک کردن فیلترها</button>
        </form>
      </details>
      {viewMode === "receivers" && (
          <>
            <input
              className="input w-auto min-w-[150px]"
              dir="ltr"
              placeholder="شماره حواله"
              value={havaleFilter}
              onChange={(e) => { setHavaleFilter(e.target.value); setReceiverPage(1); }}
            />
            <select className="input w-auto" value={paymentFilter} onChange={(e) => { setPaymentFilter(e.target.value); setReceiverPage(1); }}>
              <option value="">{user?.payerLabels ? "شرکت و مشتری" : "پیش‌کرایه و پس‌کرایه"}</option>
              <option value="PREPAID">فقط {paymentMethodLabel("PREPAID", user?.payerLabels)}</option>
              <option value="POSTPAID">فقط {paymentMethodLabel("POSTPAID", user?.payerLabels)}</option>
            </select>
            <select className="input w-auto" value={deliveryFilter} onChange={(e) => { setDeliveryFilter(e.target.value); setReceiverPage(1); }}>
              <option value="">هر نحوه‌ی تحویل</option>
              <option value="AT_TERMINAL">تحویل در باربری</option>
              <option value="AT_ADDRESS">تحویل در محل</option>
            </select>
          </>
        )}
        {viewMode === "receivers" && (
          <label className="flex items-center gap-1.5 text-xs font-bold text-navy cursor-pointer shrink-0">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={returnOnly}
              onChange={(e) => { setReturnOnly(e.target.checked); setReceiverPage(1); }}
            />
            فقط بار برگشتی
          </label>
        )}
        <div className="flex rounded-lg border border-line overflow-hidden shrink-0">
          <button
            onClick={() => setViewMode("invoices")}
            className={`px-3 py-2 text-xs font-bold flex items-center gap-1.5 ${
              viewMode === "invoices" ? "bg-navy text-white" : "bg-white text-ink-soft"
            }`}
          >
            <FileText size={14} /> فاکتورها
          </button>
          <button
            onClick={() => setViewMode("receivers")}
            className={`px-3 py-2 text-xs font-bold flex items-center gap-1.5 ${
              viewMode === "receivers" ? "bg-navy text-white" : "bg-white text-ink-soft"
            }`}
          >
            <Users size={14} /> گیرنده‌ها
          </button>
        </div>
      </div>

      {viewMode === "invoices" && (
        <>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm table-modern">
                <thead>
                  <tr>
                    <th className="text-right px-4 py-3.5 w-8">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-accent rounded"
                        checked={items.length > 0 && items.every((inv) => selectedIds.has(inv.id))}
                        onChange={toggleAllRows}
                        title="انتخاب همه"
                      />
                    </th>
                    <th className="text-right px-4 py-3.5">ردیف</th>
                    <th className="text-right px-4 py-3.5">شماره فاکتور</th>
                    <th className="text-right px-4 py-3.5">تاریخ ثبت / تحویل</th>
                    <th className="text-right px-4 py-3.5">وضعیت رسید</th>
                    <th className="text-right px-4 py-3.5">وضعیت پرداخت</th>
                    <th className="text-right px-4 py-3.5">نام شرکت</th>
                    <th className="text-right px-4 py-3.5">جمع کل صورت‌حساب</th>
                    <th className="text-right px-4 py-3.5">وضعیت سفارش</th>
                    <th className="text-right px-4 py-3.5">چاپ‌ها</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((inv, i) => (
                    <tr key={inv.id} className={inv.orderStatusCode === "ISSUE" ? "row-alert" : ""}>
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-navy rounded"
                          checked={selectedIds.has(inv.id)}
                          onChange={() => toggleRow(inv.id)}
                        />
                      </td>
                      <td className="px-4 py-3 text-ink-soft font-medium">{(page - 1) * pageSize + i + 1}</td>
                      <td className="px-4 py-3">
                        <Link to={`/invoices/${inv.id}`} className="font-bold text-navy hover:text-navy-light tracking-code">
                          {inv.invoiceNumber}
                        </Link>
                        <p className="text-[11px] text-ink-soft mt-0.5">
                          {inv.receiverCount} گیرنده · {inv.parcelCount} مرسوله
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-soft font-medium">
                        <p>
                          <span className="text-[11px] text-ink-soft/70">ثبت: </span>
                          {formatDate(inv.registeredAt)}
                        </p>
                        <p className="mt-0.5">
                          <span className="text-[11px] text-ink-soft/70">تحویل: </span>
                          {inv.deliveryTime ? formatDate(inv.deliveryTime) : "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge ${RECEIPT_BADGE[inv.receiptStatus] || RECEIPT_BADGE.PENDING}`}>
                          {inv.receiptStatusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`badge ${PAYMENT_BADGE[inv.paymentStatus] || PAYMENT_BADGE.UNPAID}`}>
                          {inv.paymentStatusLabel}
                        </span>
                        {inv.paymentStatus === "UNPAID" && inv.paymentRequestedAt && (
                          <span className="block text-[10px] text-navy font-semibold mt-0.5">درخواست پرداخت ارسال شد</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium">{inv.companyName || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-bold money-amount">
                        {formatMoney(inv.totalAmount, inv.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1.5 items-start">
                          {inv.orderStage > 0 && <StageBadge stage={inv.orderStage} />}
                          <span className={`badge ${ORDER_STATUS_BADGE[inv.orderStatusCode] || ORDER_STATUS_BADGE.NONE}`}>
                            {inv.orderStatusCode === "ISSUE" && <AlertTriangle size={12} />}
                            {inv.orderStatusLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3"><InvoicePrintButtons invoice={inv} role={user?.role} /></td>
                    </tr>
                  ))}

                  {!loading && items.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-ink-soft font-medium">
                        فاکتوری با این مشخصات پیدا نشد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {loading && <p className="text-center text-ink-soft py-6 text-sm font-medium">در حال بارگذاری...</p>}
            {error && <p className="text-center text-danger py-6 text-sm font-bold">{error}</p>}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <label className="flex items-center gap-2 text-sm text-navy">
              تعداد فاکتور در هر صفحه
              <select className="input !w-auto !py-1.5" value={pageSize} onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}>
                {[20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            {totalPages > 1 && <>
              <button className="btn-ghost" disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronRight size={16} /> قبلی
              </button>
              <span className="text-sm text-ink-soft font-bold px-2 tracking-code">صفحه {page} از {totalPages}</span>
              <button className="btn-ghost" disabled={loading || page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                بعدی <ChevronLeft size={16} />
              </button>
            </>}
          </div>
        </>
      )}

      {viewMode === "receivers" && (
        <>
          {/* همان جدول کامل صفحه‌ی فاکتور: محتوا، هزینه‌ها، آدرس، تاریخ تحویل، وضعیت، بیجک و عملیات */}
          <ParcelsTable
            parcels={receiverItems}
            isAdmin={isAdmin}
            isEmployee={isEmployee}
            showInvoice
            onReload={() => loadReceivers({ silent: true })}
            onEdit={(p) => setEditingParcel(p)}
            onDelete={handleDeleteReceiver}
            onTicket={(p) => setTicketParcel(p)}
          />
          {receiverLoading && <p className="text-center text-ink-soft py-6 text-sm font-medium">در حال بارگذاری...</p>}

          {receiverTotalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <button className="btn-ghost" disabled={receiverPage <= 1} onClick={() => setReceiverPage((p) => p - 1)}>
                <ChevronRight size={16} /> قبلی
              </button>
              <span className="text-sm text-ink-soft font-bold px-2 tracking-code">
                صفحه {receiverPage} از {receiverTotalPages} ({receiverTotal} گیرنده)
              </span>
              <button className="btn-ghost" disabled={receiverPage >= receiverTotalPages} onClick={() => setReceiverPage((p) => p + 1)}>
                بعدی <ChevronLeft size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {isAdmin && editingParcel && (
        <ParcelFormModal
          invoiceId={editingParcel.invoice?.id}
          parcel={editingParcel}
          onClose={() => setEditingParcel(null)}
          onSaved={() => {
            setEditingParcel(null);
            loadReceivers({ silent: true });
          }}
        />
      )}

      {ticketParcel && (
        <NewTicketModal
          initialParcel={{ ...ticketParcel, invoiceNumber: ticketParcel.invoice?.invoiceNumber }}
          onClose={() => setTicketParcel(null)}
          onCreated={() => setTicketParcel(null)}
        />
      )}

      {showExportModal && (
        <ExportColumnsModal
          exporting={exporting}
          onClose={() => setShowExportModal(false)}
          onExport={handleExport}
        />
      )}
    </Layout>
  );
}
