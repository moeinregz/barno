import { fileUrl } from "../constants";
import { GoodsList } from "../components/GoodsDisplay";
import ExitReport from "../components/ExitReport";
import { useEffect, useRef, useState, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Printer, ArrowRight, Save, ChevronRight, ChevronLeft, Wand2 } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../stages";
import { PRINT_FIELD_LABELS } from "../printFields";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import { useSort, SortTh } from "../components/SortHeader";

const PAGE_SIZE_OPTIONS = [50, 100, 200];

function checkFares(event, rows) {
  const missing = rows.find(p => !p.canPrintExit);
  if (!missing) return true;
  event.preventDefault();
  alert("کرایه هر قلم برای رهگیری " + missing.trackingCode + " مشخص نیست. پس از ثبت خروج، کرایه را در گزارش وارد کنید.");
  return false;
}
const labelsUrl = (ids) => `/warehouse-exit/print-labels?ids=${ids.join(",")}`;


export default function WarehouseExit() {
  const [params, setParams] = useSearchParams();
  const showRegistered = params.get("tab") === "report";
  const [registeredCount, setRegisteredCount] = useState(null);
  const initialSearch = params.get("q") || "";
  return <WarehouseExitTab key={`${showRegistered}:${initialSearch}`} initialSearch={initialSearch} showRegistered={showRegistered}
    registeredCount={showRegistered ? registeredCount : null}
    onRegistered={(count,returns) => { setRegisteredCount(count); setParams({ tab: "report",...(returns?{leg:"returns"}:{}) }); }} />;
}

function WarehouseExitTab({ initialSearch, showRegistered, registeredCount, onRegistered }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [items, setItems] = useState([]);
  const [stats,setStats]=useState(null),[byDriver,setByDriver]=useState(""),[byMode,setByMode]=useState("");
  const [receipts, setReceipts] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState("createdAt"); // createdAt | dispatchDate | senderName (مرتب‌سازی سمت سرور)
  const [search, setSearch] = useState(initialSearch);
  const [city, setCity] = useState("");
  const [carrierName, setCarrierName] = useState("");
  const [onlyNoHub, setOnlyNoHub] = useState(false);
  const [carriers, setCarriers] = useState([]);
  const [savingCarrierId, setSavingCarrierId] = useState(null);
  const [correction, setCorrection] = useState(null);
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillMsg, setAutoFillMsg] = useState("");
  const [defaultCarrierName, setDefaultCarrierName] = useState("");
  const [savingDefault, setSavingDefault] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [leg,setLeg]=useState(showRegistered&&new URLSearchParams(window.location.search).get("leg")==="returns"?"returns":"");
  const [driver, setDriver] = useState("");
  const [mode, setMode] = useState("CARRIER");
  const [savingExit, setSavingExit] = useState(false);
  const [exitMessage, setExitMessage] = useState("");

  useEffect(() => {
    api
      .get("/warehouses/default-carrier-name")
      .then(({ data }) => setDefaultCarrierName(data.defaultCarrierName || ""))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .get("/operations/warehouse-carriers")
      .then(({ data }) => setCarriers(data.carriers || []))
      .catch(() => {});
  }, []);

  async function saveDefaultCarrierName() {
    setSavingDefault(true);
    try {
      await api.put("/warehouses/default-carrier-name", { defaultCarrierName });
    } catch (err) {
      alert(err.response?.data?.error || "ذخیره ناموفق بود.");
    } finally {
      setSavingDefault(false);
    }
  }

  const loadSequence = useRef(0);
  const [loadError, setLoadError] = useState("");
  const load = useCallback(
    async ({ silent } = {}) => {
      const sequence = ++loadSequence.current;
      if (!silent) setLoading(true);
      setLoadError("");
      try {
        const { data } = await api.get(`/parcels/warehouse-exit/${showRegistered ? "registered" : "pending"}`, {
          params: {
            page,
            pageSize,
            sort: showRegistered ? "warehouseExitAt" : sortBy,
            leg,driver:byDriver||undefined,mode:byMode||undefined,grouped: showRegistered ? "1" : undefined,
            search: search || undefined,
            city: city || undefined,
            carrierName: carrierName || undefined,
            noHub: onlyNoHub ? "true" : undefined,
          },
        });
        if (sequence !== loadSequence.current) return;
        if (showRegistered) {setStats(data.stats);setReceipts(data.receipts||[]);setItems(data.items||[]);}
        else setItems(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages || 1);
      } catch (error) {
        if (sequence === loadSequence.current) setLoadError(error.response?.data?.error || "بارگذاری فهرست خروج ناموفق بود.");
      } finally {
        if (sequence === loadSequence.current) setLoading(false);
      }
    },
    [page, pageSize, sortBy, search, city, carrierName, onlyNoHub, showRegistered,byMode,byDriver,leg]
  );

  // با عوض‌شدن فیلترها به صفحه‌ی اول برگرد.
  useEffect(() => {
    setPage(1);
  }, [pageSize, sortBy, search, city, carrierName, onlyNoHub, showRegistered,byMode,byDriver,leg]);

  useEffect(() => {
    load();
    return () => { loadSequence.current += 1; };
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["parcels", "invoices"], () => load({ silent: true }));

  // پیدا کردن خودکار نزدیک‌ترین انبار برای ردیف‌هایی که هنوز خالی‌اند (هر بار تا ۱۰۰ تا).
  async function autoFillEmpty() {
    setAutoFilling(true);
    setAutoFillMsg("");
    try {
      const { data } = await api.post("/parcels/auto-hub", { limit: 100 });
      setAutoFillMsg(
        data.checked === 0
          ? "مرسوله‌ی خالی‌ای که شهر یا آدرس داشته باشد باقی نمانده."
          : `${data.filled.toLocaleString("en-US")} مرسوله پر شد` +
              (data.failed ? `، ${data.failed.toLocaleString("en-US")} مورد پیدا نشد` : "") +
              (data.remaining ? `؛ ${data.remaining.toLocaleString("en-US")} مورد خالی دیگر مانده (دوباره بزنید).` : ".")
      );
      await load({ silent: true });
    } catch (err) {
      setAutoFillMsg(err.response?.data?.error || "پر کردن خودکار ناموفق بود.");
    } finally {
      setAutoFilling(false);
    }
  }

  // انبار تخلیه بار خودکار تعیین می‌شود: هر وقت لیست ردیفِ خالی (با شهر یا آدرس) داشته باشد، یک‌بار خودکار پر می‌شود.
  const autoTried = useRef(false);
  useEffect(() => {
    if (user?.role === "WAREHOUSE" || showRegistered || loading || autoFilling) return;
    const needs = items.some((p) => !p.destinationHub && (p.receiverCity || p.receiverAddress));
    if (!needs) { autoTried.current = false; return; }
    if (autoTried.current) return;
    autoTried.current = true;
    autoFillEmpty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, loading]);

  async function changeCarrier(parcel, name) {
    if (!name) return;
    setSavingCarrierId(parcel.id);
    try {
      const { data } = await api.put(`/operations/warehouse-exits/${parcel.id}/carrier`, { carrier: name });
      setItems((list) => list.map((p) => p.id === parcel.id ? { ...p, carrierName: data.carrierName } : p));
    } catch (error) { setExitMessage(error.response?.data?.error || "ذخیرهٔ باربری انجام نشد."); }
    finally { setSavingCarrierId(null); }
  }

  async function requestCorrection(event) {
    event.preventDefault();
    if (!correction?.description.trim() || correctionBusy) return;
    setCorrectionBusy(true);
    try {
      await api.post(`/operations/warehouse-exits/${correction.id}/item-correction`, { description: correction.description });
      setCorrection(null);
      setExitMessage("درخواست اصلاح کالا در کارتابل تیم ثبت قرار گرفت.");
    } catch (error) {
      setCorrection((current) => ({ ...current, error: error.response?.data?.error || "ثبت درخواست انجام نشد." }));
    } finally { setCorrectionBusy(false); }
  }

  async function receive(p){
    if(!driver.trim()){setExitMessage("ابتدا نام راننده و مسیر را در بالای جدول وارد کنید.");return;}
    if(!window.confirm("تحویل از باربری به انبار توسط "+driver+" ثبت شود؟"))return;
    setSavingExit(true);
    try{await api.put("/operations/warehouse-exits/"+p.id+"/receive",{driver,mode});setExitMessage("تحویل به انبار ثبت شد.");await load();}
    catch(e){setExitMessage(e.response?.data?.error||"تحویل انجام نشد.");}finally{setSavingExit(false)}
  }
  async function saveExit(e) {
    e.preventDefault();
    setSavingExit(true);
    setExitMessage("");
    try {
      const { data } = await api.post("/operations/warehouse-exits", { ids: selectedIds, driver, mode });
      setSelectedIds([]);
      setDriver("");
      onRegistered(data.count,items.some(p=>p.isReturnLoad&&selectedIds.includes(p.id)));
    } catch (err) {
      setExitMessage(err.response?.data?.error || "ثبت خروج انجام نشد.");
    } finally { setSavingExit(false); }
  }

  // مرتب‌سازی با کلیک روی سرستون (روی ردیف‌های همین صفحه)؛ انتخاب «مرتب‌سازی» بالا همچنان سمت سرور است.
  const { sorted, sort, onSort } = useSort(items, {
    sender: (p) => p.invoice?.senderName, date: (p) => p.invoice?.registeredAt || p.createdAt, invoice: (p) => p.invoice?.invoiceNumber, track: (p) => p.trackingCode,
    name: (p) => p.receiverName, city: (p) => p.receiverCity, carrier: (p) => p.carrierName, address: (p) => p.receiverAddress, hub: (p) => p.destinationHub,
  });

  return (
    <Layout>
      <div className="flex items-center justify-between mb-6 print:hidden">
        <div>
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-navy mb-2">
            <ArrowRight size={16} /> بازگشت به داشبورد
          </Link>
          <h1 className="text-2xl font-extrabold text-navy">رسید خروج از انبار</h1>
        </div>
        {!showRegistered && items.length > 0 && <Link className="btn-ghost"
          onClick={e => checkFares(e,selectedIds.length ? items.filter(p=>selectedIds.includes(p.id)) : items)} to={labelsUrl(selectedIds.length ? selectedIds : items.map((item) => item.id))} target="_blank" rel="noopener">
          {selectedIds.length ? "چاپ بیجک انتخاب‌شده‌ها" : "چاپ بیجک‌های این صفحه"}
        </Link>}
        {!showRegistered && <button onClick={e => checkFares(e,items) && window.print()} className="btn-primary">
          <Printer size={16} /> چاپ رسید
        </button>}
      </div>

      <nav className="mb-3 flex gap-2 print:hidden" aria-label="بخش‌های رسید خروج">
        <Link to="/warehouse-exit" className={showRegistered ? "btn-ghost" : "btn-primary"} aria-current={!showRegistered ? "page" : undefined}>ثبت خروج</Link>
        <Link to="/warehouse-exit?tab=report" onClick={() => setSelectedIds([])} className={showRegistered ? "btn-primary" : "btn-ghost"} aria-current={showRegistered ? "page" : undefined}>گزارش خروج‌های ثبت‌شده</Link>
      </nav>
      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center print:hidden">
        <input className="input w-auto min-w-[220px]" placeholder={showRegistered ? "جستجو: راننده یا گیرنده" : "جستجو: کد رهگیری، نام یا شماره گیرنده"} value={search} onChange={(e) => setSearch(e.target.value)} />
        {showRegistered&&<select className="input !w-auto" aria-label="نوع گزارش" value={leg} onChange={e=>{setLeg(e.target.value);setPage(1);setByDriver("");setByMode("")}}><option value="">خروج‌های عادی</option><option value="returns">ورود و خروج برگشتی و مرجوعی</option></select>}
        {showRegistered&&leg!=="returns"&&<>
        <select className="input !w-auto" aria-label="راننده" value={byDriver} onChange={e=>setByDriver(e.target.value)}><option value="">همه راننده‌ها</option>{stats?.drivers.map(d=><option key={d}>{d}</option>)}</select>
        <select className="input !w-auto" aria-label="سرویس" value={byMode} onChange={e=>setByMode(e.target.value)}><option value="">همه سرویس‌ها</option><option value="DIRECT">دربستی</option><option value="CARRIER">تا باربری</option></select></>}
        {!showRegistered && <select className="input w-auto" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="createdAt">مرتب‌سازی: جدیدترین ثبت</option>
          <option value="dispatchDate">مرتب‌سازی: تاریخ ارسال</option>
          <option value="senderName">مرتب‌سازی: فرستنده</option>
        </select>}
        <input className="input w-auto min-w-[160px]" placeholder="فیلتر بر اساس شهر مقصد" value={city} onChange={(e) => setCity(e.target.value)} />
        <input className="input w-auto min-w-[160px]" placeholder="فیلتر بر اساس باربری" value={carrierName} onChange={(e) => setCarrierName(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-navy cursor-pointer">
          <input type="checkbox" className="h-4 w-4 accent-brand" checked={onlyNoHub} onChange={(e) => setOnlyNoHub(e.target.checked)} />
          فقط بدون انبار تخلیه بار
        </label>
        {isAdmin && (
          <button type="button" onClick={autoFillEmpty} disabled={autoFilling} className="btn-ghost border border-line disabled:opacity-50" title="برای ردیف‌های خالی، نزدیک‌ترین انبار را از روی شهر و آدرس گیرنده پیدا و پر می‌کند">
            <Wand2 size={15} /> {autoFilling ? "در حال پیدا کردن..." : "پیدا کردن خودکار انبار برای خالی‌ها"}
          </button>
        )}
        {autoFillMsg && <span className="text-xs text-navy font-bold">{autoFillMsg}</span>}
        <p className="text-xs text-ink-soft w-full">
          این رسید خروج فیزیکی کالا از انبار خودمان را ثبت می‌کند. کالاهایی که به باربری منتقل می‌شوند تا زمان ارسال باربری در صفحهٔ «انبار» می‌مانند.
        </p>
      </div>

      {isAdmin && (
        <div className="card p-4 mb-4 flex flex-wrap gap-2 items-center print:hidden">
          <label className="label !mb-0 shrink-0">نام باربری پیش‌فرض</label>
          <input
            className="input w-auto min-w-[200px]"
            placeholder="مثلاً باربری ایران‌پیک"
            value={defaultCarrierName}
            onChange={(e) => setDefaultCarrierName(e.target.value)}
          />
          <button onClick={saveDefaultCarrierName} disabled={savingDefault} className="btn-secondary text-xs">
            <Save size={14} /> ذخیره
          </button>
          <p className="text-[11px] text-ink-soft w-full">
            وقتی مرسوله‌ای بدون نام باربری ثبت می‌شود، همین مقدار جایش پر می‌شود؛ برای یک مرسوله‌ی خاص همیشه می‌توانید از فرم ویرایش مرسوله مقدار متفاوتی برایش بگذارید.
          </p>
        </div>
      )}

      <div className="card mb-4 space-y-3 p-4 print:hidden">
        {!showRegistered && <form className="flex flex-wrap items-end gap-3" onSubmit={saveExit}>
          <label><span className="label">مسیر بار</span><select className="input" value={leg} onChange={e=>{setLeg(e.target.value);setPage(1);setSelectedIds([])}}><option value="">همه</option><option value="normal">عادی</option><option value="incoming">برگشتی • در باربری</option><option value="stored">برگشتی • در انبار</option></select></label>
          <label className="min-w-[220px] flex-1"><span className="label">{mode === "DIRECT" ? "نام راننده (ثبت در اشخاص)" : "نام راننده یا ماشین"}</span><input className="input" required maxLength={191} value={driver} onChange={(event) => setDriver(event.target.value)} placeholder={mode === "DIRECT" ? "نام و نام خانوادگی راننده" : "مثلاً وانت احمدی"} /></label>
          <label className="min-w-[210px] flex-1"><span className="label">مسیر خروج</span><select className="input" value={mode} onChange={(event) => setMode(event.target.value)}><option value="CARRIER">حمل با ماشین</option><option value="DIRECT">دربستی</option></select></label>
          <button type="submit" className="btn-primary" disabled={savingExit || !selectedIds.length}>ثبت خروج ({selectedIds.length})</button>
        </form>}
        {registeredCount !== null && <p className="text-sm" role="status">خروج {registeredCount} گیرنده ثبت شد.</p>}
        {exitMessage && <p className="text-sm" role="status">{exitMessage}</p>}
      </div>

      {showRegistered&&stats&&<section className="card mb-4 p-4">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">{[["سرویس",total],["شهر مقصد",stats.cities],["کالا",stats.qty],["باربری",stats.carriers.length],["دربستی",stats.direct]].map(([title,n])=><div className="rounded-xl bg-accent-soft p-3 text-sm" key={title}>{title}<strong className="ms-2 text-lg">{n.toLocaleString("fa-IR")}</strong></div>)}</div>
        <div className="mt-2 flex flex-wrap gap-2">{stats.carriers.map(c=><button className="btn-ghost text-xs" key={c.name} onClick={()=>setCarrierName(carrierName===c.name?"":c.name)}>{c.name} · {c.arrived} از {c.count} گیرنده به مقصد رسیده</button>)}</div>
      </section>}
      {loadError && <p className="mb-3 text-danger" role="alert">{loadError}</p>}
      <div className="card p-6 overflow-x-auto print:shadow-none print:border-0">
        <h2 className="font-bold text-navy mb-1 hidden print:block">رسید خروج از انبار</h2>
        <p className="text-xs text-ink-soft mb-4 hidden print:block">تاریخ چاپ: {formatDate(new Date())}</p>

        {loading ? (
          <p className="text-ink-soft text-sm">در حال بارگذاری...</p>
        ) : showRegistered&&leg==="returns" ? <table className="w-full text-sm text-right">
          <thead><tr>{["رهگیری","گیرنده","ورود از باربری","خروج به فرستنده","فرستنده","تحویل نهایی"].map(v=><th className="p-2" key={v}>{v}</th>)}</tr></thead>
          <tbody>{items.map(p=><tr className="border-t border-line" key={p.id}><td className="p-2">{p.trackingCode}</td><td>{p.receiverName}</td>
          <td>{p.returnDriver} · {p.returnMode==="DIRECT"?"دربستی":"ماشین"} · {formatDate(p.returnWarehouseAt)}</td>
          <td>{p.returnSentAt?[p.returnSenderDriver,p.returnSenderMode==="DIRECT"?"دربستی":"ماشین",formatDate(p.returnSentAt)].join(" · "):"—"}</td>
          <td>{p.pickupSender||p.invoice?.senderName}</td><td>{p.isTahvil?"تحویل شد":"در انتظار"}</td></tr>)}
          {!items.length&&<tr><td colSpan={6}>موردی پیدا نشد.</td></tr>}</tbody></table> : showRegistered ? <ExitReceiptGroups admin={user?.role === "ADMIN"} reload={() => load({silent:true})} receipts={receipts} onCorrection={(row) => setCorrection({ id: row.id, name: row.receiver, description: "" })} /> : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b-2 border-navy text-right">
                <th scope="col" className="py-2 px-2 print:hidden">انتخاب</th>
                <SortTh id="sender" sort={sort} onSort={onSort} className="py-2 px-2">فرستنده</SortTh>
                <SortTh id="date" sort={sort} onSort={onSort} className="py-2 px-2">تاریخ ثبت</SortTh>
                <th className="py-2 px-2">کالا</th><th>اسکن ثبت فاکتور</th><th>دریافت برگشتی</th>
                <SortTh id="track" sort={sort} onSort={onSort} className="py-2 px-2">{PRINT_FIELD_LABELS.trackingCode}</SortTh>
                <SortTh id="name" sort={sort} onSort={onSort} className="py-2 px-2">{PRINT_FIELD_LABELS.receiverName}</SortTh>
                <SortTh id="city" sort={sort} onSort={onSort} className="py-2 px-2">مقصد</SortTh>
                <SortTh id="carrier" sort={sort} onSort={onSort} className="py-2 px-2">{PRINT_FIELD_LABELS.carrierName}</SortTh>
                <SortTh id="address" sort={sort} onSort={onSort} className="py-2 px-2">آدرس کامل گیرنده</SortTh>
                <SortTh id="hub" sort={sort} onSort={onSort} className="py-2 px-2">انبار تخلیه بار</SortTh>
                <th scope="col" className="py-2 px-2">ماشین / راننده</th>
                <th scope="col" className="py-2 px-2">وضعیت خروج</th>
                <th className="py-2 px-2 print:hidden"></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => {
                return [
                  <tr key={p.id} className="border-b border-line align-top hover:bg-accent-soft/60">
                    <td className="py-2 px-2 print:hidden">
                      {(!p.isReturnLoad||p.returnWarehouseAt) && <input type="checkbox" aria-label={`انتخاب ${p.receiverName}`} checked={selectedIds.includes(p.id)} disabled={savingExit || (selectedIds.length >= 200 && !selectedIds.includes(p.id))} onChange={(event) => setSelectedIds((ids) => event.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))} />}
                    </td>
                    <td className="py-2 px-2">{p.invoice?.senderName || "—"}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{formatDate(p.invoice?.registeredAt || p.createdAt) || "—"}</td>
                    <td className="min-w-36 py-2 px-2 whitespace-normal"><GoodsList parcel={p}/></td>
                    <td>{p.carrierReceiptUrl?<a className="text-blue-700 underline" href={fileUrl(p.carrierReceiptUrl)} target="_blank" rel="noreferrer">{/\.(png|jpg|jpeg|webp)$/i.test(p.carrierReceiptUrl)?<img className="h-12 w-16 object-contain" src={fileUrl(p.carrierReceiptUrl)} alt="اسکن رسید"/>:"مشاهده سند"}</a>:"—"}</td>
                    <td>{p.isReturnLoad?<label className="block min-w-32 text-amber-800"><input type="checkbox" disabled={savingExit||!!p.returnWarehouseAt} checked={!!p.returnWarehouseAt} onChange={()=>receive(p)}/> {p.returnWarehouseAt?"در انبار · "+p.returnDriver:"تحویل از باربری به انبار"}</label>:"—"}</td>
                    <td className="py-2 px-2 whitespace-nowrap tracking-code">{p.trackingCode || "—"}</td>
                    <td className="py-2 px-2">{p.receiverName || "—"}</td>
                    <td className="py-2 px-2">{p.receiverCity || "—"}</td>
                    <td className="py-2 px-2">
                      <select className="input !min-w-[12rem] !py-1.5 print:hidden" aria-label={`باربری ${p.receiverName}`} value={p.carrierName || ""}
                        disabled={p.isReturnLoad||savingCarrierId === p.id} onChange={(e) => changeCarrier(p, e.target.value)}>
                        <option value="" disabled>انتخاب باربری</option>
                        {p.carrierName && !carriers.includes(p.carrierName) && <option value={p.carrierName}>{p.carrierName}</option>}
                        {carriers.map((name) => <option key={name}>{name}</option>)}
                      </select>
                      <span className="hidden print:inline">{p.carrierName || "—"}</span>
                    </td>
                    <td className="py-2 px-2 min-w-[240px] max-w-[360px] leading-6">{p.receiverAddress || "—"}</td>
                    <td className="py-2 px-2 font-bold text-navy">{p.destinationHub || (autoFilling ? "در حال تعیین..." : "—")}</td>
                    <td className="py-2 px-2">{p.warehouseExitDriver || "—"}</td>
                    <td className="py-2 px-2 whitespace-nowrap">{p.isReturnLoad?(p.returnWarehouseAt?"آماده ارسال به فرستنده":"در باربری"):showRegistered ? [p.warehouseExitMode === "DIRECT" ? "مستقیم به مقصد" : p.warehouseExitMode === "CARRIER" ? "ارسال به باربری" : "خروج ثبت‌شده", p.warehouseExitAt && formatDate(p.warehouseExitAt)].filter(Boolean).join(" · ") : "در انبار"}</td>
                    <td className="py-2 px-2 print:hidden whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn-ghost" onClick={() => setCorrection({ id: p.id, name: p.receiverName, description: "" })}>درخواست اصلاح کالا</button>
                      <Link className="btn-ghost" onClick={e=>checkFares(e,[p])} to={labelsUrl([p.id])} target="_blank" rel="noopener">چاپ بیجک</Link>
                    </td>
                  </tr>,
                ];
              })}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={15} className="py-8 text-center text-ink-soft">
                    مرسوله‌ای با این فیلتر پیدا نشد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}

        {!loading && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm print:hidden">
            <p className="text-ink-soft">
              {total.toLocaleString("en-US")} {showRegistered ? "رسید" : "مرسوله"} · صفحه {page.toLocaleString("en-US")} از {totalPages.toLocaleString("en-US")}
            </p>
            <div className="flex items-center gap-2">
              <select className="input !w-auto !py-1.5 text-xs" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <option key={n} value={n}>{n.toLocaleString("en-US")} در صفحه</option>
                ))}
              </select>
              <button className="btn-ghost border border-line !py-1.5" disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>
                <ChevronRight size={16} /> قبلی
              </button>
              <button className="btn-ghost border border-line !py-1.5" disabled={page >= totalPages} onClick={() => setPage((x) => x + 1)}>
                بعدی <ChevronLeft size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {correction && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 print:hidden">
        <form className="card w-full max-w-md space-y-3 p-4" onSubmit={requestCorrection}>
          <h2 className="font-bold">درخواست اصلاح کالای {correction.name}</h2>
          <textarea className="input" aria-label="شرح اصلاح کالا" required maxLength={2000} value={correction.description} onChange={(e) => setCorrection((current) => ({ ...current, description: e.target.value }))} />
          {correction.error && <p role="alert" className="text-danger">{correction.error}</p>}
          <button type="submit" className="btn-primary" disabled={correctionBusy}>ارسال درخواست</button>
          <button type="button" className="btn-ghost" disabled={correctionBusy} onClick={() => setCorrection(null)}>انصراف</button>
        </form>
      </div>}
    </Layout>
  );
}

function ExitReceiptGroups({ receipts, onCorrection, admin, reload }) {
  if (!receipts.length) return <p className="py-6 text-center text-sm text-ink-soft">رسید ثبت‌شده‌ای با این فیلتر پیدا نشد.</p>;
  return <div className="space-y-2">{receipts.map(receipt =>
    <ExitReport key={receipt.id} {...{receipt,onCorrection,admin,reload}} />
  )}</div>;
}
