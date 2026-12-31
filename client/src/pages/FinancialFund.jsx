import { Schedule, Settlement } from "../components/Settlement";
import { useEffect, useState, useCallback, useMemo } from "react";
import MoneyInput from "../components/MoneyInput";
import { Link, useSearchParams } from "react-router-dom";
import { Wallet, PiggyBank, ArrowDownCircle, ArrowUpCircle, RefreshCw, Building2, ArrowRight, ListChecks, Search, ChevronRight, ChevronLeft } from "lucide-react";
import PlainLayout from "../components/Layout";
import {AccountLayout} from "../components/Accounts";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const TX_TYPE_LABEL = { DEPOSIT: "واریزی", SETTLEMENT: "پرداخت فاکتور از صندوق", DAMAGE: "خسارت مرسوله" };
const COMPANIES_PAGE_SIZE = 15;
const TX_PAGE_SIZE = 20;

export default function FinancialFund() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const Layout = isAdmin ? AccountLayout : PlainLayout;
  const [searchParams, setSearchParams] = useSearchParams();

  // ادمین اول یک جدول خلاصه از همه‌ی شرکت‌ها می‌بیند. با زدن دکمه‌ی هر
  // ردیف، همین صفحه با پارامتر company در آدرس، وارد حالت «صفحه‌ی اصلی
  // صندوقِ همان شرکت» می‌شود (فرم واریزی + تراکنش‌ها).
  const selectedId = searchParams.get("company") || "";
  const openCompany = (id) => setSearchParams(id ? { company: String(id) } : {});
  const closeCompany = () => setSearchParams({});

  const [companies, setCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companySearch, setCompanySearch] = useState("");
  const [companySort, setCompanySort] = useState(""); // "" | "debt" | "invoices" | "deposited"
  const [companyPage, setCompanyPage] = useState(1);

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState("");

  const [transactions, setTransactions] = useState([]);
  const [txMeta, setTxMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [txLoading, setTxLoading] = useState(true);
  const [txSearch, setTxSearch] = useState("");
  const [txSearchDebounced, setTxSearchDebounced] = useState("");
  const [txPage, setTxPage] = useState(1);

  const [depositAmount, setDepositAmount] = useState("");
  const [depositNote, setDepositNote] = useState("");
  const [saving, setSaving] = useState(false);

  // فقط برای شرکت همکار: درخواست‌های واریزِ در انتظار تایید ادمین.
  const [myPendingDeposits, setMyPendingDeposits] = useState([]);

  const loadMyPendingDeposits = useCallback(async () => {
    if (isAdmin) return;
    try {
      const { data } = await api.get("/fund/deposit-requests/mine");
      setMyPendingDeposits(data.items || []);
    } catch {
      /* نمایش این لیست حیاتی نیست */
    }
  }, [isAdmin]);

  const loadAdminCompanies = useCallback(async ({ silent } = {}) => {
    if (!silent) setCompaniesLoading(true);
    try {
      const { data } = await api.get("/fund/companies");
      setCompanies(data.items);
    } finally {
      setCompaniesLoading(false);
    }
  }, []);

  const loadSummary = useCallback(async ({ silent } = {}) => {
    if (!silent) setSummaryLoading(true);
    setError("");
    try {
      if (isAdmin) {
        if (!selectedId) return;
        const { data } = await api.get(`/fund/companies/${selectedId}`);
        setSummary(data);
      } else {
        const { data } = await api.get("/fund/mine");
        setSummary(data);
      }
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت اطلاعات صندوق مالی.");
    } finally {
      setSummaryLoading(false);
    }
  }, [isAdmin, selectedId]);

  const loadTransactions = useCallback(async ({ silent } = {}) => {
    if (isAdmin && !selectedId) return;
    if (!silent) setTxLoading(true);
    try {
      const { data } = await api.get("/fund/transactions", {
        params: {
          ...(isAdmin ? { partnerCompanyId: selectedId } : {}),
          page: txPage,
          pageSize: TX_PAGE_SIZE,
          search: txSearchDebounced || undefined,
        },
      });
      setTransactions(data.items);
      setTxMeta({ total: data.total, page: data.page, totalPages: data.totalPages });
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت تراکنش‌ها.");
    } finally {
      setTxLoading(false);
    }
  }, [isAdmin, selectedId, txPage, txSearchDebounced]);

  useEffect(() => {
    if (isAdmin) loadAdminCompanies();
  }, [isAdmin, loadAdminCompanies]);

  useEffect(() => {
    loadMyPendingDeposits();
  }, [loadMyPendingDeposits]);

  useEffect(() => {
    if (isAdmin && !selectedId) return;
    loadSummary();
  }, [loadSummary, isAdmin, selectedId]);

  useEffect(() => {
    if (isAdmin && !selectedId) return;
    loadTransactions();
  }, [loadTransactions, isAdmin, selectedId]);

  // بلادرنگ: واریزی/تایید پرداخت/تسویه‌ی جدید بدون رفرش در صندوق دیده می‌شود.
  useLiveRefresh(["fund", "invoices"], () => {
    if (isAdmin) loadAdminCompanies({ silent: true });
    loadMyPendingDeposits();
    loadSummary({ silent: true });
    loadTransactions({ silent: true });
  });

  // جستجوی تراکنش‌ها با کمی تاخیر (debounce) - تا با هر حرف کیبورد یک
  // درخواست جدا به سرور نره.
  useEffect(() => {
    const t = setTimeout(() => setTxSearchDebounced(txSearch.trim()), 400);
    return () => clearTimeout(t);
  }, [txSearch]);

  // هر وقت جستجو یا شرکت انتخاب‌شده عوض شد، برگرد به صفحه‌ی اول تراکنش‌ها.
  useEffect(() => {
    setTxPage(1);
  }, [txSearchDebounced, selectedId]);

  const selectedCompanyName = useMemo(() => {
    const found = companies.find((c) => String(c.partner.id) === String(selectedId));
    return found?.partner.name || "";
  }, [companies, selectedId]);

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    let list = companies;
    if (q) list = list.filter((c) => c.partner.name.toLowerCase().includes(q));

    // مرتب‌سازی بر اساس فیلتر انتخاب‌شده - روی همون آرایه‌ی فیلترشده، بدون
    // نیاز به درخواست جدید از سرور چون داده‌ها همین الان کامل لود شده‌اند.
    if (companySort) {
      list = [...list].sort((a, b) => {
        if (companySort === "debt") return b.debtTotal - a.debtTotal;
        if (companySort === "invoices") return b.unpaidInvoiceCount - a.unpaidInvoiceCount;
        if (companySort === "deposited") return b.totalDeposited - a.totalDeposited;
        return 0;
      });
    }
    return list;
  }, [companies, companySearch, companySort]);

  useEffect(() => {
    setCompanyPage(1);
  }, [companySearch, companySort]);

  const companyTotalPages = Math.max(1, Math.ceil(filteredCompanies.length / COMPANIES_PAGE_SIZE));
  const companyPageSafe = Math.min(companyPage, companyTotalPages);
  const pagedCompanies = useMemo(
    () => filteredCompanies.slice((companyPageSafe - 1) * COMPANIES_PAGE_SIZE, companyPageSafe * COMPANIES_PAGE_SIZE),
    [filteredCompanies, companyPageSafe]
  );

  async function handleDeposit(e) {
    e.preventDefault();
    if (!selectedId || !depositAmount) return;
    setSaving(true);
    try {
      const { data } = await api.post("/fund/deposit", { partnerCompanyId: Number(selectedId), amount: Number(depositAmount), note: depositNote });
      setDepositAmount("");
      setDepositNote("");
      await loadAdminCompanies();
      await loadSummary();
      await loadTransactions();
      if (data.settledCount > 0) {
        alert(`واریزی ثبت شد و به‌طور خودکار ${data.settledCount} فاکتور از محل صندوق پرداخت شد.`);
      }
    } catch (err) {
      alert(err.response?.data?.error || "ثبت واریزی ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  // شرکت همکار: ثبت درخواست واریز - تا تایید ادمین در انتظار می‌ماند و
  // بعد از تایید به مانده‌ی صندوق اضافه می‌شود.
  async function handleRequestDeposit(e) {
    e.preventDefault();
    const amountNum = Number(depositAmount);
    if (!amountNum || amountNum <= 0) return;
    setSaving(true);
    try {
      await api.post("/fund/deposit-request", { amount: amountNum, note: depositNote || undefined });
      setDepositAmount("");
      setDepositNote("");
      await loadMyPendingDeposits();
      alert("درخواست واریز ثبت شد و بعد از تایید ادمین به صندوق شما اضافه می‌شود.");
    } catch (err) {
      alert(err.response?.data?.error || "ثبت درخواست واریز ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  async function handleManualSettle() {
    if (!selectedId) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/fund/companies/${selectedId}/settle`);
      await loadAdminCompanies();
      await loadSummary();
      await loadTransactions();
      if (data.settledCount > 0) {
        alert(`${data.settledCount} فاکتور از محل صندوق پرداخت شد.`);
      } else {
        alert("مانده‌ی صندوق برای پرداخت کامل هیچ فاکتوری کافی نبود.");
      }
    } catch (err) {
      alert(err.response?.data?.error || "تخصیص مانده ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  // ادمین: هنوز شرکتی از جدول انتخاب نکرده -> جدول خلاصه‌ی همه‌ی شرکت‌ها.
  if (isAdmin && !selectedId) {
    return (
      <Layout>
        <div className="flex items-center gap-2 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <PiggyBank size={20} />
          </div>
          <h1 className="text-2xl font-extrabold text-navy">صندوق مالی مشتریان</h1>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative max-w-sm flex-1 min-w-[220px]">
              <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input
                className="input pr-9"
                placeholder="جستجوی نام شرکت..."
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
              />
            </div>
            <select className="input w-auto" value={companySort} onChange={(e) => setCompanySort(e.target.value)}>
              <option value="">مرتب‌سازی: پیش‌فرض</option>
              <option value="debt">بیشترین بدهی</option>
              <option value="invoices">بیشترین تعداد فاکتور پرداخت‌نشده</option>
              <option value="deposited">بیشترین مقدار واریزشده</option>
            </select>
          </div>
          <Link to="/partners" className="btn-ghost border border-line">
            <Building2 size={16} /> مدیریت شرکت‌ها
          </Link>
        </div>

        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-line flex items-center justify-between">
            <h2 className="font-bold text-navy text-sm">خلاصه‌ی صندوق همه‌ی شرکت‌ها</h2>
            <span className="text-xs text-ink-soft">
              {filteredCompanies.length} شرکت{companySearch ? " (فیلترشده)" : ""} از {companies.length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <Schedule kind="customers"><table className="w-full text-sm table-modern">
              <thead>
                <tr>
                  <th className="text-right px-4 py-3">شرکت</th>
                  <th className="text-right px-4 py-3">مجموع واریزی</th>
                  <th className="text-right px-4 py-3">مجموع مصرف‌شده</th>
                  <th className="text-right px-4 py-3">مانده‌ی صندوق</th>
                  <th className="text-right px-4 py-3">بدهی جاری</th>
                  <th>موعد تسویه</th><th className="text-right px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {pagedCompanies.map(({ partner, totalDeposited, totalUsed, balance, debtTotal, unpaidInvoiceCount }) => (
                  <tr key={partner.id}>
                    <td className="px-4 py-3 font-semibold text-navy whitespace-nowrap">{partner.name}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-success money-amount">{formatMoney(totalDeposited)}</td>
                    <td className="px-4 py-3 whitespace-nowrap money-amount">{formatMoney(totalUsed)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-teal money-amount">{formatMoney(balance)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-danger money-amount">
                      {formatMoney(debtTotal)}
                      {unpaidInvoiceCount > 0 && <span className="text-ink-soft font-normal"> ({unpaidInvoiceCount} فاکتور)</span>}
                    </td>
                    <Settlement id={partner.id} name={partner.name}/>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button onClick={() => openCompany(partner.id)} className="btn-primary !py-1.5 !px-3 text-xs">
                        <ListChecks size={14} /> واریزی و تراکنش‌ها
                      </button>
                    </td>
                  </tr>
                ))}
                {!companiesLoading && pagedCompanies.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-ink-soft">
                      {companySearch ? "شرکتی با این نام پیدا نشد." : "هنوز شرکتی ثبت نشده است."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table></Schedule>
          </div>
          {companiesLoading && <p className="text-ink-soft text-sm px-5 py-4">در حال بارگذاری...</p>}

          {!companiesLoading && filteredCompanies.length > 0 && companyTotalPages > 1 && (
            <div className="flex items-center justify-center gap-2 py-4 border-t border-line">
              <button className="btn-ghost border border-line" disabled={companyPageSafe <= 1} onClick={() => setCompanyPage((p) => p - 1)}>
                <ChevronRight size={16} /> قبلی
              </button>
              <span className="text-sm text-ink-soft px-2">صفحه {companyPageSafe} از {companyTotalPages}</span>
              <button className="btn-ghost border border-line" disabled={companyPageSafe >= companyTotalPages} onClick={() => setCompanyPage((p) => p + 1)}>
                بعدی <ChevronLeft size={16} />
              </button>
            </div>
          )}
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <PiggyBank size={20} />
        </div>
        <h1 className="text-2xl font-extrabold text-navy">
          صندوق مالی مشتریان{isAdmin && selectedCompanyName ? ` - ${selectedCompanyName}` : ""}
        </h1>
      </div>

      {!isAdmin && (
        <p className="text-sm text-ink-soft mb-4">
          مبلغ واریزی خود را از فرم زیر ثبت کنید. بعد از تایید ادمین به مانده‌ی صندوق اضافه می‌شود و سپس ادمین با زدن دکمه‌ی «تخصیص مانده به فاکتورها» تعیین می‌کند چه فاکتورهایی از این محل پرداخت شوند.
        </p>
      )}

      {isAdmin && (
        <div className="mb-4">
          <button onClick={closeCompany} className="btn-ghost border border-line">
            <ArrowRight size={16} /> بازگشت به فهرست شرکت‌ها
          </button>
        </div>
      )}

      {error && <p className="text-danger text-sm mb-4">{error}</p>}
      {summaryLoading && <p className="text-ink-soft text-sm">در حال بارگذاری...</p>}

      {!summaryLoading && summary && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <SummaryCard icon={<Wallet size={16} className="text-teal" />} label="مانده‌ی فعلی صندوق" value={formatMoney(summary.balance)} highlight="text-teal" />
            <SummaryCard icon={<ArrowDownCircle size={16} className="text-success" />} label="مجموع واریزی" value={formatMoney(summary.totalDeposited)} />
            <SummaryCard icon={<ArrowUpCircle size={16} className="text-navy" />} label="مجموع مصرف‌شده بابت فاکتورها" value={formatMoney(summary.totalUsed)} />
            <SummaryCard icon={<ArrowUpCircle size={16} className="text-danger" />} label="مجموع خسارت" value={formatMoney(summary.totalDamage || 0)} />
            <SummaryCard icon={<Wallet size={16} className="text-danger" />} label={`بدهی جاری (${summary.unpaidInvoiceCount} فاکتور)`} value={formatMoney(summary.debtTotal)} highlight="text-danger" />
          </div>

          {!!summary.extraCharges?.length&&<details className="card mb-4 p-4"><summary className="cursor-pointer font-bold">ریز هزینه‌های فرستنده · {summary.extraCharges.length} گیرنده</summary>
            <div className="overflow-auto"><table className="w-full text-sm"><thead><tr>{["فاکتور","گیرنده","رهگیری","خارج شهر","معطلی","نیسان","جمع (ریال)","توضیح هزینه"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
            {summary.extraCharges.map(x=><tr key={x.id} className="border-t"><td>{x.invoice.invoiceNumber}</td><td>{x.receiverName}</td><td>{x.trackingCode}</td>
              {[x.outOfCityExtraFreightCost,x.waitingCost,x.unloadCarryToTrip,(x.outOfCityExtraFreightCost||0)+(x.waitingCost||0)+(x.unloadCarryToTrip||0)].map((v,i)=><td key={i}>{formatMoney(v||0)}</td>)}<td>{x.waitingNote}</td></tr>)}
            </tbody></table></div></details>}
          {!isAdmin && (
            <div className="grid md:grid-cols-2 gap-4 mb-6 items-start">
              <form onSubmit={handleRequestDeposit} className="card p-5 space-y-3">
                <h2 className="font-bold text-navy text-sm">ثبت درخواست واریز</h2>
                <div>
                  <label className="label">مبلغ (ریال)</label>
                  <MoneyInput
                    required
                    className="input"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="مثلاً ۵۰۰۰۰۰۰"
                  />
                </div>
                <div>
                  <label className="label">توضیحات (اختیاری)</label>
                  <input className="input" value={depositNote} onChange={(e) => setDepositNote(e.target.value)} />
                </div>
                <button type="submit" disabled={saving} className="btn-primary w-full justify-center">
                  <Wallet size={14} /> {saving ? "در حال ثبت..." : "ثبت درخواست واریز"}
                </button>
              </form>

              <div className="card p-5">
                <h2 className="font-bold text-navy text-sm mb-3">درخواست‌های واریز در انتظار تایید</h2>
                {myPendingDeposits.length === 0 ? (
                  <p className="text-sm text-ink-soft">درخواست واریز در انتظاری ندارید.</p>
                ) : (
                  <div className="space-y-2">
                    {myPendingDeposits.map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between gap-3 rounded-xl bg-bg px-3 py-2">
                        <div>
                          <p className="text-xs text-ink-soft">
                            {tx.note ? `${tx.note} · ` : ""}ثبت‌شده در {formatDate(tx.createdAt)}
                          </p>
                        </div>
                        <span className="font-bold text-navy text-sm">{formatMoney(tx.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="grid md:grid-cols-2 gap-4 mb-6">
              <form onSubmit={handleDeposit} className="card p-5 space-y-3">
                <h2 className="font-bold text-navy text-sm">ثبت واریزی جدید</h2>
                <div>
                  <label className="label">مبلغ (ریال)</label>
                  <MoneyInput required className="input" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} />
                </div>
                <div>
                  <label className="label">توضیحات</label>
                  <input className="input" value={depositNote} onChange={(e) => setDepositNote(e.target.value)} />
                </div>
                <button type="submit" disabled={saving} className="btn-primary w-full justify-center">
                  {saving ? "در حال ثبت..." : "ثبت واریزی"}
                </button>
              </form>

              <div className="card p-5 flex flex-col justify-center items-center text-center gap-3 border-2 border-teal">
                <p className="text-sm text-ink-soft">
                  تسویه خودکار نیست. هر وقت خواستید مانده‌ی صندوق صرف پرداخت فاکتورهای پرداخت‌نشده‌ی این شرکت شود (از قدیمی‌ترین شروع می‌شود، تا جایی که مانده کفاف بدهد)، این دکمه را بزنید.
                </p>
                <button onClick={handleManualSettle} disabled={saving} className="btn-primary">
                  <RefreshCw size={16} /> تخصیص مانده به فاکتورها
                </button>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-navy text-sm">تاریخچه‌ی تراکنش‌ها</h2>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
                  <input
                    className="input pr-8 !py-1.5 text-xs w-56"
                    placeholder="جستجو در توضیحات یا شماره فاکتور..."
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                  />
                </div>
                <span className="text-xs text-ink-soft whitespace-nowrap">{txMeta.total} تراکنش</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm table-modern">
                <thead>
                  <tr>
                    <th className="text-right px-4 py-3">تاریخ</th>
                    <th className="text-right px-4 py-3">نوع</th>
                    <th className="text-right px-4 py-3">مبلغ</th>
                    <th className="text-right px-4 py-3">فاکتور مرتبط</th>
                    <th className="text-right px-4 py-3">توضیحات</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-soft">{formatDate(tx.createdAt)}</td>
                      <td className="px-4 py-3">
                        <span className={`badge ${tx.type === "DEPOSIT" ? "bg-success/10 text-success" : "bg-accent-soft text-navy"}`}>
                          {TX_TYPE_LABEL[tx.type] || tx.type}
                        </span>
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap money-amount ${tx.amount >= 0 ? "text-success" : "text-danger"}`}>
                        {tx.amount >= 0 ? "+" : ""}{formatMoney(tx.amount)}
                      </td>
                      <td className="px-4 py-3">
                        {tx.invoice ? (
                          <Link to={`/invoices/${tx.invoiceId}`} className="text-teal font-semibold tracking-code">
                            {tx.invoice.invoiceNumber}
                          </Link>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3 text-ink-soft">
                        {tx.note || "—"}
                        {tx.damageDetail?.goods && <div>کالا · {tx.damageDetail.goods}</div>}
                        {tx.damageDetail?.issueText && <div className="whitespace-pre-wrap">مشکل · {tx.damageDetail.issueText}</div>}
                      </td>
                    </tr>
                  ))}
                  {!txLoading && transactions.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-ink-soft">
                        {txSearchDebounced ? "تراکنشی با این مشخصات پیدا نشد." : "هنوز تراکنشی ثبت نشده است."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {txLoading && <p className="text-ink-soft text-sm px-5 py-4">در حال بارگذاری...</p>}

            {!txLoading && txMeta.totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 py-4 border-t border-line">
                <button className="btn-ghost border border-line" disabled={txPage <= 1} onClick={() => setTxPage((p) => p - 1)}>
                  <ChevronRight size={16} /> قبلی
                </button>
                <span className="text-sm text-ink-soft px-2">صفحه {txMeta.page} از {txMeta.totalPages}</span>
                <button className="btn-ghost border border-line" disabled={txPage >= txMeta.totalPages} onClick={() => setTxPage((p) => p + 1)}>
                  بعدی <ChevronLeft size={16} />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </Layout>
  );
}

function SummaryCard({ icon, label, value, highlight }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-ink-soft mb-1 flex items-center gap-1">{icon} {label}</p>
      <p className={`text-lg font-extrabold ${highlight || "text-navy"}`}>{value}</p>
    </div>
  );
}
