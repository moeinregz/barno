import { GoodsName, GoodsList } from "../components/GoodsDisplay";
import { returnLabel } from "../components/ReturnType";
import WarehouseImport from "../components/WarehouseImport";
import ShipmentFilters from "../components/ShipmentFilters";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PackageOpen, Search, Loader2, RefreshCw, Boxes, MapPin, Layers } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import { useAuth } from "../context/AuthContext";
import WarehouseDrawer from "../components/WarehouseDrawer";
import { useSort, SortTh } from "../components/SortHeader";
import { fixItem } from "../utils/items";

// انبار: همه‌ی گیرنده‌ها با کالاهایشان (چه در انبار، چه ارسال‌شده)؛ با کلیک روی هر گیرنده اطلاعات انبار را ثبت یا عوض می‌کنید.
const PAGE_SIZES = [50, 100, 150, 200];

export default function WarehouseStock() {
  const [params] = useSearchParams();
  const problems = params.get("tab") === "problems";
  const initialSearch = params.get("q") || "";
  return <StockList key={`${problems}:${initialSearch}`} initialSearch={initialSearch} problems={problems} />;
}

function StockList({ initialSearch, problems }) {
  const [data, setData] = useState({ parcels: [], summary: { receivers: 0, totalQty: 0, totalValue: 0, byCity: [] }, truncated: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(null);
  const [crmDraft, setCrmDraft] = useState({});
  const [crmFilters, setCrmFilters] = useState({});
  const [search, setSearch] = useState(initialSearch);
  const [q, setQ] = useState(initialSearch);
  const [partner, setPartner] = useState("");
  const [partners, setPartners] = useState([]);
  const [city, setCity] = useState("");
  const [smsResult,report]=useState("");
  const [resolved,setResolved]=useState("");
  const [status, setStatus] = useState(problems ? "" : "inWh"); // پیش‌فرض: فقط ارسال‌نشده‌ها | "" = همه | sent | arrived | delivered
  // گیرنده‌ای که همین الان ذخیره شده، چند ثانیه در لیست می‌ماند (تا کاربر نتیجه را ببیند) و بعد از «انبار» حذف می‌شود.
  const [lingering, setLingering] = useState(() => new Set());
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const keepAWhile = (id) => {
    setLingering((m) => new Set(m).add(id));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => {
      setLingering((m) => { const n = new Set(m); n.delete(id); return n; });
      setOpenKey((key) => key === `p${id}` || key?.startsWith(`p${id}-`) ? null : key);
    }, 6000);
  };
  const [view, setView] = useState(problems ? "receivers" : "items"); // items | receivers
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [openKey, setOpenKey] = useState(null); // ردیفی که کشوی اطلاعات انبارش باز است
  const [carriers, setCarriers] = useState([]);
  useEffect(() => { api.get("/invoices/meta/carriers").then(({ data: d }) => setCarriers(d.carriers || [])).catch(() => {}); }, []);

  useEffect(() => { api.get("/invoices/meta/lookups").then(({ data: d }) => setPartners(d.partners || [])).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async (opts) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError("");
    if (!opts?.silent) setLoading(true);
    try {
      const { data: d } = await api.get("/overview/warehouse-stock", {
        signal: controller.signal, params: { ...crmFilters, warehouseIssues: problems ? "1" : undefined, search: q || undefined, partnerCompanyId: partner || undefined },
      });
      if (!controller.signal.aborted) setData(d);
    } catch (error) {
      if (!controller.signal.aborted) setError(error.response?.data?.error || "فهرست انبار بارگذاری نشد.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [q, partner, crmFilters, problems]);
  useEffect(() => { load(); return () => request.current?.abort(); }, [load]);
  useLiveRefresh(["parcels", "invoices"], () => load({ silent: true }));

  const STATUS = { inWh: ["در انبار (ارسال‌نشده)", (p) => (p.isReturnLoad?!!p.returnWarehouseAt&&!p.returnSentAt&&!p.isTahvil:!p.isSend) || lingering.has(p.id)], sent: ["ارسال‌شده (در راه)", (p) => p.isSend && !p.arrivedAtDestination], arrived: ["رسیده به مقصد", (p) => p.arrivedAtDestination && !p.isTahvil], delivered: ["تحویل‌شده", (p) => p.isTahvil] };
  const parcels = useMemo(() => data.parcels.filter((p) => (!city || (p.receiverCity || "بدون شهر") === city) && (!status || STATUS[status][1](p))), [data.parcels, city, status, lingering]); // eslint-disable-line react-hooks/exhaustive-deps
  // نمای «کالا»: هر قلم کالا یک ردیف
  const rows = useMemo(() => {
    if (view === "receivers") return parcels.map((p) => ({ key: `p${p.id}`, p, it: null }));
    const out = [];
    for (const p of parcels) {
      if (p.items?.length) p.items.forEach((it, k) => out.push({ key: `p${p.id}-${k}`, p, category:p.goodsCategories?.[k], it: fixItem(it) }));
      else out.push({ key: `p${p.id}`, p, category:p.goodsCategories?.[0], it: fixItem({ title: p.content || "—", quantity: p.goodsQuantity, goodsValue: p.goodsValue }) });
    }
    return out;
  }, [parcels, view]);
  const itemsText = (p) => (p.items?.length ? p.items.map((x) => { const f = fixItem(x); return f.title; }).join("، ") : p.content || "—");
  const { sorted: sortedRows, sort, onSort } = useSort(rows, {
    name: (r) => r.it?.title, qty: (r) => Number(r.it?.quantity) || 0, value: (r) => Number(r.it?.goodsValue) || 0, items: (r) => itemsText(r.p),
    receiver: (r) => r.p.receiverName, city: (r) => r.p.receiverCity, hub: (r) => r.p.destinationHub, invoice: (r) => r.p.invoiceNumber,
    carrier: (r) => r.p.carrierName, havale: (r) => r.p.havaleNumber || r.p.trackingCode, since: (r) => r.p.since, stage: (r) => r.p.stage ?? r.p.stageLabel, days: (r) => (r.p.isSend ? null : r.p.daysInWarehouse), promised: (r) => r.p.promisedDeliveryDate,
  });
  const pages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const shown = sortedRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const sortColumn = (id) => { onSort(id); setPage(1); };
  const columns = view === "items" ? 13 : 11;
  const totalQty = parcels.reduce((s, p) => s + (Number(p.goodsQuantity) || 0), 0);
  const totalValue = parcels.reduce((s, p) => s + (Number(p.goodsValue) || 0), 0);

  const th = "px-1.5 py-1.5 text-right text-[11px] font-bold text-ink-soft whitespace-nowrap";
  const td = "px-1.5 py-1 text-xs";

  return (
    <Layout wide>
      <nav className="mb-3 flex flex-wrap gap-2" aria-label="بخش‌های انبار">
        <Link to="/warehouse-stock" className={problems ? "btn-ghost" : "btn-primary"} aria-current={problems ? undefined : "page"}>انبار</Link>
        <Link to="/warehouse-stock?tab=problems" className={problems ? "btn-primary" : "btn-ghost text-danger"} aria-current={problems ? "page" : undefined}>امور مشکل‌داران انبار</Link>
      </nav>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-navy"><PackageOpen size={18} /></div>
        <div>
          <h1 className="text-xl font-extrabold leading-tight text-navy">{problems ? "امور مشکل‌داران انبار" : "انبار"}</h1>
          <p className="text-[11px] text-ink-soft">{problems ? "فقط گیرنده‌های علامت‌خورده در انبار نمایش داده می‌شوند. برای رفع مشکل، ردیف گیرنده را باز کنید." : "گیرنده‌های ارسال‌نشده با کالاهایشان؛ با تیک «ارسال شده» کمی بعد از این لیست خارج می‌شوند (با فیلتر «همه‌ی وضعیت‌ها» همیشه دیده می‌شوند). روی هر گیرنده کلیک کنید تا اطلاعاتش را ثبت یا تغییر دهید."}</p>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-navy px-3 py-1.5 font-bold text-white"><Boxes size={13} className="me-1 inline" />{parcels.length} گیرنده</span>
          <span className="rounded-lg bg-teal-soft px-3 py-1.5 font-bold text-navy">{totalQty.toLocaleString("en-US")} عدد کالا</span>
          <span className="rounded-lg bg-gold-soft px-3 py-1.5 font-bold text-gold-dark">ارزش: {formatMoney(totalValue)}</span>
        </div>
      </div>

      {smsResult&&<button role="status" className="rounded-xl p-3 bg-blue-50 text-navy" onClick={()=>report("")}>{smsResult} ×</button>}
      {resolved&&<button role="status" className="rounded-xl p-3 bg-emerald-50 text-emerald-800" onClick={()=>setResolved("")}>{resolved} · مشکل حل شد ×</button>}
      {!problems && <WarehouseImport onSaved={() => load({ silent: true })} />}
      <div className="warehouse-filters card mb-3 flex flex-wrap items-center gap-2 p-2.5">
        <div className="relative min-w-0 flex-[1_1_16rem]">
          <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="input pr-8 text-sm" placeholder="جستجو: کالا، گیرنده، شهر، شماره فاکتور، حواله، بیجک..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input min-w-0 max-w-full flex-[1_1_10rem] text-sm" value={partner} onChange={(e) => { setPartner(e.target.value); setPage(1); }}>
          <option value="">همه‌ی شرکت‌ها</option>
          {partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select className="input min-w-0 max-w-full flex-[1_1_10rem] text-sm" value={city} onChange={(e) => { setCity(e.target.value); setPage(1); }}>
          <option value="">همه‌ی شهرها</option>
          {data.summary.byCity.map((c) => <option key={c.city} value={c.city}>{c.city} ({c.count})</option>)}
        </select>
        <select className="input min-w-0 max-w-full flex-[1_1_10rem] text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">همه‌ی وضعیت‌ها (با ارسال‌شده‌ها)</option>
          {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="flex overflow-hidden rounded-xl border border-line-strong text-xs font-bold">
          {[["items", "بر اساس کالا", Layers], ["receivers", "بر اساس گیرنده", MapPin]].map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => { setView(k); setPage(1); }} className={`inline-flex items-center gap-1 px-3 py-2 ${view === k ? "bg-navy text-white" : "bg-white text-ink-soft hover:bg-accent-soft"}`}><I size={13} /> {l}</button>
          ))}
        </div>
        <button type="button" onClick={() => load()} className="rounded-xl border border-line-strong p-2 text-navy hover:bg-accent-soft" title="به‌روزرسانی"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /></button>
      </div>

      <details className="card mb-3 p-2">
        <summary className="cursor-pointer text-sm font-bold text-navy">فیلترهای CRM</summary>
        <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); setCrmFilters(crmDraft); setPage(1); }}>
          <ShipmentFilters value={crmDraft} onChange={(key, value) => setCrmDraft((current) => ({ ...current, [key]: value }))} />
          <button className="btn-primary" type="submit">اعمال فیلترها</button>
          <button className="btn-ghost" type="button" onClick={() => { setCrmDraft({}); setCrmFilters({}); setPage(1); }}>پاک کردن فیلترها</button>
        </form>
      </details>
      {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px]">
            <thead className="bg-bg/70">
              <tr>
                {view === "items" ? <><SortTh id="name" sort={sort} onSort={sortColumn} className={th}>نام کالا</SortTh><SortTh id="qty" sort={sort} onSort={sortColumn} className={th}>تعداد</SortTh><SortTh id="value" sort={sort} onSort={sortColumn} className={th}>ارزش</SortTh></> : <SortTh id="items" sort={sort} onSort={sortColumn} className={th}>اقلام</SortTh>}
                <SortTh id="receiver" sort={sort} onSort={sortColumn} className={th}>گیرنده</SortTh><SortTh id="city" sort={sort} onSort={sortColumn} className={th}>شهر مقصد</SortTh><SortTh id="hub" sort={sort} onSort={sortColumn} className={th}>انبار تخلیه</SortTh>
                <SortTh id="carrier" sort={sort} onSort={sortColumn} className={th}>نام باربری</SortTh><SortTh id="invoice" sort={sort} onSort={sortColumn} className={th}>فاکتور / فرستنده</SortTh><SortTh id="havale" sort={sort} onSort={sortColumn} className={th}>حواله / رهگیری</SortTh>
                <SortTh id="since" sort={sort} onSort={sortColumn} className={th}>تاریخ ثبت</SortTh><SortTh id="stage" sort={sort} onSort={sortColumn} className={th}>مرحله</SortTh><SortTh id="days" sort={sort} onSort={sortColumn} className={th}>مدت در انبار</SortTh><SortTh id="promised" sort={sort} onSort={sortColumn} className={th}>موعود تحویل</SortTh>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={columns} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" /></td></tr>}
              {!loading && shown.length === 0 && <tr><td colSpan={columns} className="p-8 text-center text-sm text-ink-soft">گیرنده‌ای پیدا نشد.</td></tr>}
              {!loading && shown.map(({ key, p, it, category }) => [
                <tr data-post={p.paymentMethod==="POSTPAID"} data-unloader={!!p.settleByUnloader} key={key} onClick={() => setOpenKey((cur) => (cur === key ? null : key))} title="کلیک: اطلاعات انبار (باربری، رسید، تاریخ ارسال، بدهی‌ها)"
                  className={`cursor-pointer border-t border-line-strong ${openKey === key ? "bg-gold-soft" : "hover:bg-accent-soft/50"} ${p.isSend && lingering.has(p.id) ? "opacity-60 transition-opacity" : ""}`}>
                  {view === "items" ? (
                    <>
                      <td className={`${td} font-bold text-navy`}><GoodsName item={it} category={category}/>{it?.productCode ? <span className="ms-1 text-[11px] font-normal text-ink-soft" dir="ltr">({it.productCode})</span> : null}</td>
                      <td className={`${td} tabular-nums`}>{it?.quantity ?? "—"}</td>
                      <td className={`${td} tabular-nums`}>{it?.goodsValue != null ? formatMoney(it.goodsValue) : "—"}</td>
                    </>
                  ) : (
                    <td className={td}><GoodsList parcel={p}/></td>
                  )}
                  <td className={td}>{p.receiverName}<span className="block">{p.paymentMethod==="POSTPAID"&&<small className="me-1 rounded bg-orange-100 px-1 text-orange-900">پس‌کرایه</small>}{p.settleByUnloader&&<small className="me-1 rounded bg-cyan-100 px-1 text-cyan-900">تسویه تخلیه</small>}</span>{p.warehouseIssue && <span className="ms-1 rounded bg-danger-soft px-1 text-[10px] font-bold text-danger">مشکل‌دار</span>}{p.isReturnLoad && <span className="ms-1 rounded bg-gold-soft px-1 text-[10px] font-bold text-gold-dark">{returnLabel(p)}</span>}</td>
                  <td className={td}>{p.receiverCity || "—"}</td>
                  <td className={td}>{p.destinationHub || "—"}</td>
                  <td className={td}>{p.carrierName || "—"}{p.warehouseExitMode === "DIRECT" && p.carrierName !== "دربستی" && <div className="text-xs font-bold text-teal">دربستی</div>}</td>
                  <td className={td}><Link to={`/invoices/${p.invoiceId}`} onClick={(e) => e.stopPropagation()} className="font-bold text-teal hover:underline" dir="ltr">{p.invoiceNumber}</Link><span className="block text-ink-soft">{p.senderName || p.companyName}</span></td>
                  <td className={td}><bdi className="block whitespace-nowrap">حواله {p.havaleNumber || "—"}</bdi><bdi className="block whitespace-nowrap text-ink-soft">رهگیری {p.trackingCode || "—"}</bdi></td>
                  <td className={`${td} tabular-nums`}>{formatDate(p.since)}</td>
                  <td className={td}><span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-navy">{p.stageLabel}</span></td>
                  <td className={td}>{p.isSend ? "—" : <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${p.daysInWarehouse >= 7 ? "bg-danger-soft text-danger" : p.daysInWarehouse >= 3 ? "bg-gold-soft text-gold-dark" : "bg-teal-soft text-teal"}`}>{p.daysInWarehouse} روز</span>}</td>
                  <td className={`${td} tabular-nums`}>{p.promisedDeliveryDate ? formatDate(p.promisedDeliveryDate) : "—"}</td>
                </tr>,
                openKey === key && (
                  <tr key={`${key}-d`} className="border-t border-gold bg-gold-soft/40">
                    <td colSpan={columns} className="p-0">
                      <WarehouseDrawer parcel={p} isAdmin={isAdmin} carriers={carriers} onSaved={async ({ dispatched,resolved,sms } = {}) => {
                        if(sms)report(p.receiverName+" · مرحله ثبت شد · "+(sms.sent?"پیامک به پنل ارسال شد":"پیامک ارسال نشد · "+({INVALID_PHONE:"شماره نامعتبر",SAME_AS_SENDER:"شماره مشترک با فرستنده",NO_TEMPLATE:"قالب فعال نیست",GATE:"ارسال غیرفعال است",PANEL_DISABLED:"پنل خاموش است",NO_API_KEY:"کلید پیامک تنظیم نشده",ENV_DISABLED:"ارسال سرور غیرفعال است"}[sms.reason]||"خطای پنل")));
                         if(resolved)setResolved(p.receiverName||p.trackingCode); if (dispatched) keepAWhile(p.id); await load({ silent: true }); }} />
                    </td>
                  </tr>
                ),
              ])}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line-strong p-2 text-xs">
            <label className="flex items-center gap-2">ردیف در هر صفحه
              <select className="input !w-auto" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-line-strong px-3 py-1 font-bold disabled:opacity-40">قبلی</button>
            <span>{currentPage} / {pages}</span>
            <button type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-line-strong px-3 py-1 font-bold disabled:opacity-40">بعدی</button>
        </div>
      </div>
      {data.truncated && <p className="mt-2 text-xs text-danger">فقط ۳۰۰۰ مورد اول نمایش داده شد؛ برای دیدن بقیه جستجو یا فیلتر کنید.</p>}
    </Layout>
  );
}
