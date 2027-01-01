import WarehouseAssignments from "../components/WarehouseAssignments";
import {DeliveryOptions} from "../components/DeliveryProof";
import FreightIncreases from "../components/FreightIncreases";
import CustomerRoutes from "../components/CustomerRoutes";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Database, Plus, Search, X, Pencil, Trash2, ChevronLeft, ArrowRight, MapPin, Package, Truck, Users, Warehouse,
  BadgeDollarSign, Eye, Inbox, Loader2, Phone, FileSpreadsheet, Upload, Download, CheckCircle2,
} from "lucide-react";
import Layout from "../components/Layout";
import JalaliDateInput from "../components/JalaliDateInput";
import MoneyInput from "../components/MoneyInput";
import api from "../api/axios";
import { formatIsoDate } from "../stages";

// «اطلاعات پایه»: کارت جدول‌ها ← لیست ردیف‌ها ← کلیک روی ردیف = اطلاعات کامل (+ویرایش/حذف).
// ساختار جدول‌ها از سرور می‌آید (server/src/data/baseTables.js).

const ICONS = { Phone, MapPin, Package, Truck, Users, Warehouse, BadgeDollarSign };
const TONES = {
  cities: "from-[#2C5490] to-[#4F7DB8]",
  pakshomaProducts: "from-[#0B7A8C] to-[#35A9BA]",
  persons: "from-[#5B5BD6] to-[#8A8AE8]",
  goods: "from-[#128A56] to-[#3DB383]",
  carriers: "from-[#0E2138] to-[#1D3A61]",
  customers: "from-[#7A4FB8] to-[#9C78D4]",
  unloadings: "from-[#C27A1E] to-[#E3A04B]",
  unloadingWarehouses: "from-[#C27A1E] to-[#E3A04B]",
  rates: "from-[#A9853F] to-[#D8B876]",
  carrierContracts: "from-[#0F766E] to-[#2DA89E]",
  cityContracts: "from-[#B8436B] to-[#D6728F]",
  provinceContracts: "from-[#4B5BB8] to-[#7684D6]",
  callReports: "from-[#0F766E] to-[#2DA89E]",
};
const KIND_STYLE = {
  MAIN: "bg-success-soft text-success",
  TRANSIT: "bg-gold-soft text-gold-dark",
  CLOSED: "bg-danger-soft text-danger",
  PREPAID: "bg-teal-soft text-teal",
  POSTPAID: "bg-gold-soft text-gold-dark",
  AT_TERMINAL: "bg-teal-soft text-teal",
  AT_ADDRESS: "bg-success-soft text-success",
  NORMAL: "bg-accent-soft text-accent-dark",
  GOLD: "bg-gold-soft text-gold-dark",
};

const fmtNum = (n) => Number(n).toLocaleString("en-US");
const isNum = (f) => f.type === "int" || f.type === "float";
const empty = (v) => v === null || v === undefined || v === "";

function Cell({ field, row, people = [] }) {
  if(field.key==="deliveryProofMethods")return <DeliveryOptions value={row[field.key]}/>;
  if (field.personRef && row.cityOperators?.length) {
    return <span className="whitespace-nowrap">{row.cityOperators.length} شهر دارای متصدی</span>;
  }
  const v = row[field.key];
  if (empty(v)) return <span className="text-ink-soft/50">—</span>;
  if (field.personRef) return people.find((p) => p.id === v)?.name || "—";
  if (field.type === "bool") return v ? "بله" : "خیر";
  if (field.type === "enum") {
    const o = field.options.find((x) => x.value === v);
    return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${KIND_STYLE[v] || "bg-accent-soft text-navy"}`}>{o?.label || v}</span>;
  }
  if (field.type === "date") return <span className="tabular-nums">{formatIsoDate(v)}</span>;
  if (field.money && row.effective?.[field.key]!=null) return <span className="inline-flex flex-col items-start gap-0.5 whitespace-nowrap">
    <strong className="money-amount text-teal" dir="ltr">{fmtNum(row.effective[field.key])}</strong>
    <small className="text-ink-soft">پایه {fmtNum(v)} · افزایش {row.effective.percent}٪</small>
  </span>;
  if (field.money) return <span className="money-amount text-navy tabular-nums" dir="ltr">{fmtNum(v)}</span>;
  if (isNum(field)) return <span className="tabular-nums" dir="ltr">{fmtNum(v)}</span>;
  return <span className="block max-w-[260px] truncate" title={String(v)}>{String(v)}</span>;
}

function groupFields(fields) {
  const out = [];
  for (const f of fields) {
    const g = f.group || "اطلاعات";
    let sec = out.find((s) => s.title === g);
    if (!sec) { sec = { title: g, fields: [] }; out.push(sec); }
    sec.fields.push(f);
  }
  return out;
}

import CatalogInput,{Ambassadors} from "../components/CatalogInput";
function RowModal({ options, table, row, mode: initialMode, cities, senders, people, onClose, onSaved }) {
  const [mode, setMode] = useState(initialMode); // view | edit | new
  const [form, setForm] = useState(() => Object.fromEntries(table.fields.filter((f) => !f.readOnly).map((f) => [f.key, row?.[f.key] ?? (f.key==="active"?true:!row&&table.key==="rates"&&f.key==="fromDate"?new Date(Date.now()+12600000).toISOString().slice(0,10):"")])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setForm((x) => ({ ...x, [k]: v }));
  const sections = useMemo(() => groupFields(table.fields), [table]);
  const Icon = ICONS[table.icon] || Database;

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      if (mode === "new") await api.post(`/admin/base-tables/${table.key}`, Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== "" || table.fields.find((field) => field.key === key)?.type !== "bool")));
      else await api.put(`/admin/base-tables/${table.key}/${row.id}`, form);
      onSaved();
    } catch (ex) {
      setErr(ex.response?.data?.error || "ذخیره ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function del() {
    if (!window.confirm("این ردیف حذف شود؟")) return;
    setBusy(true);
    try { await api.delete(`/admin/base-tables/${table.key}/${row.id}`); onSaved(); }
    catch (ex) { setErr(ex.response?.data?.error || "حذف ناموفق بود."); setBusy(false); }
  }

  async function unlinkPerson() {
    if (!window.confirm("اتصال شخص به این انبار قطع شود؟")) return;
    setBusy(true); setErr("");
    try {
      await api.put(`/admin/base-tables/${table.key}/${row.id}`, { personId: null });
      onSaved();
    } catch (ex) {
      setErr(ex.response?.data?.error || "قطع اتصال شخص انجام نشد.");
    } finally { setBusy(false); }
  }

  const title = mode === "new" ? `افزودن به ${table.title}` : mode === "edit" ? "ویرایش اطلاعات" : "اطلاعات کامل";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-darker/50 backdrop-blur-sm p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-3xl my-4 overflow-hidden rounded-xl2 bg-white shadow-bold-lg">
        <div className={`flex items-center gap-3 bg-gradient-to-l ${TONES[table.key] || TONES.cities} px-5 py-4 text-white`}>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20"><Icon size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs opacity-80">{table.title}</div>
            <h2 className="text-lg font-extrabold truncate">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-white/20" aria-label="بستن"><X size={18} /></button>
        </div>

        <div className="p-4 sm:p-6 bg-bg/40">
          {mode === "view" ? (
            <div className="space-y-4">
              {table.key === "unloadingWarehouses" && !row.readOnly && <WarehouseAssignments warehouseId={row.id} onSaved={onSaved} />}
              {sections.map((sec) => (
                <section key={sec.title} className="rounded-2xl border border-line bg-white p-4">
                  <h3 className="mb-3 text-sm font-extrabold text-navy flex items-center gap-2">
                    <span className="h-4 w-1 rounded-full bg-accent-dark" />{sec.title}
                  </h3>
                  <dl className="grid sm:grid-cols-2 gap-3">
                    {sec.fields.map((f) => (
                      <div key={f.key} className={`rounded-xl bg-bg/70 px-3 py-2 ${f.type === "longtext" ? "sm:col-span-2" : ""}`}>
                        <dt className="text-[11px] font-bold text-ink-soft">{f.label}</dt>
                        <dd className="mt-0.5 text-sm font-bold text-navy whitespace-pre-wrap break-words">
                          {empty(row[f.key]) ? <span className="text-ink-soft/50">—</span> : f.key==="ambassadorsJson"?<Ambassadors readOnly value={row[f.key]}/>: f.key==="routingRules"?<CustomerRoutes readOnly value={row[f.key]}/>:f.type === "longtext" ? row[f.key] : <Cell field={f} row={{ ...row, cityOperators: undefined }} people={people} />}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
              {row.cityOperators?.length > 0 && (
                <section className="rounded-2xl border border-line bg-white p-4">
                  <h3 className="mb-2 text-sm font-extrabold text-navy">متصدیان به تفکیک شهر</h3>
                  <dl className="divide-y divide-line text-sm">
                    {row.cityOperators.map((entry) => (
                      <div key={entry.code} className="grid grid-cols-2 gap-3 py-2">
                        <dt>{entry.cityName}</dt>
                        <dd className="font-bold text-navy">{people.find((person) => person.id === entry.personId)?.name || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              {err && <p className="text-sm text-danger">{err}</p>}
              {row?.readOnly ? <p className="text-xs text-ink-soft">این تماس از صفحه‌ی CRM / ERM ثبت شده و فقط از همان‌جا قابل ویرایش است.</p> : (
              <div className={`flex gap-2 pt-1 ${table.existingRowsOnly ? "justify-end" : "justify-between"}`}>
                {!table.existingRowsOnly && <button type="button" className="inline-flex items-center gap-1.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2 text-sm font-bold text-danger hover:bg-danger hover:text-white transition" onClick={del} disabled={busy}>
                  <Trash2 size={16} /> حذف
                </button>}
                {table.key === "unloadingWarehouses" && row.personId != null && (
                  <button type="button" className="btn-ghost text-danger" onClick={unlinkPerson} disabled={busy}>قطع اتصال شخص</button>
                )}
                <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={() => setMode("edit")}><Pencil size={16} /> ویرایش</button>
              </div>
              )}
            </div>
          ) : (
            <form onSubmit={save} className="space-y-4">
              {sections.map((sec) => (
                <section key={sec.title} className="rounded-2xl border border-line bg-white p-4">
                  <h3 className="mb-3 text-sm font-extrabold text-navy flex items-center gap-2">
                    <span className="h-4 w-1 rounded-full bg-accent-dark" />{sec.title}
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {sec.fields.map((f) => (
                      <div key={f.key} className={f.type === "longtext" ? "sm:col-span-2" : ""}>
                        <label className="label">{f.label}{f.required && <span className="text-danger"> *</span>}</label>
                        <CatalogInput options={{...options,cities,senders}} table={table} field={f} form={form} setForm={setForm} row={row}>
                        {f.readOnly ? (
                          <div className="input"><Cell field={f} row={row} people={people} /></div>
                        ) : f.personRef ? (
                          <select aria-label={f.label} className="input" value={form[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                            <option value="">— انتخاب شخص —</option>
                            {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.mobile ? ` · ${p.mobile}` : ""}</option>)}
                          </select>
                        ) : f.type === "bool" ? (
                          <select aria-label={f.label} className="input" value={form[f.key] === "" ? "" : form[f.key] ? "1" : "0"}
                            onChange={(e) => set(f.key, e.target.value === "" ? "" : e.target.value === "1")}>
                            {mode === "new" && <option value="">پیش‌فرض</option>}
                            <option value="1">بله</option><option value="0">خیر</option>
                          </select>
                        ) : f.type === "enum" ? (
                          <select aria-label={f.label} className="input" value={form[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                            <option value="">{f.carrierRef ? "بدون باربری پیش‌فرض" : "— انتخاب —"}</option>
                            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        ) : f.type === "date" ? (
                          <JalaliDateInput value={form[f.key]} onChange={(v) => set(f.key, v)} />
                        ) : f.key==="deliveryProofMethods"?<DeliveryOptions value={form[f.key]} onChange={v=>set(f.key,v)}/>: f.key==="routingRules"?<CustomerRoutes value={form[f.key]} onChange={v=>set(f.key,v)}/>:f.type === "longtext" ? (
                          <textarea className="input" rows={3} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} />
                        ) : f.money ? (
                          <MoneyInput className="input" value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} />
                        ) : (
                          <input
                            className="input"
                            list={f.cityRef ? "base-cities" : f.senderRef ? "base-senders" : undefined}
                            inputMode={isNum(f) ? "decimal" : undefined}
                            dir={isNum(f) ? "ltr" : undefined}
                            value={form[f.key]}
                            onChange={(e) => set(f.key, e.target.value)}
                          />
                        )}
                        </CatalogInput>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <datalist id="base-cities">{table.key==="rates"&&<option value="همه شهرها"/>}{cities.map((c) => <option key={c} value={c} />)}</datalist>
              <datalist id="base-senders">{senders.map((c) => <option key={c} value={c} />)}</datalist>
              {err && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
              <div className="flex justify-end gap-2">
                {table.key === "unloadingWarehouses" && form.personId && (
                  <button type="button" className="btn-ghost me-auto text-danger" onClick={() => set("personId", "")}>قطع اتصال شخص</button>
                )}
                <button type="button" className="rounded-xl border border-line bg-white px-5 py-2 text-sm font-bold text-navy hover:bg-accent-soft" onClick={mode === "new" ? onClose : () => setMode("view")}>انصراف</button>
                <button type="submit" className="btn-primary min-w-[110px]" disabled={busy}>{busy ? "در حال ذخیره..." : "ذخیره"}</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function PersonRise({people,loadRows}){
  const [dates,set]=useState({}),[msg,status]=useState("");
  return <details className="p-4 text-sm"><summary className="cursor-pointer font-bold text-teal">افزایش گروهی شهرهای یک شخص</summary>
    <p className="my-2">از روی قراردادهای پایهٔ بدون تاریخ این شخص، برای تمام شهرها و کالاها نرخ مدت‌دار بسازید. مبلغ اولیه دست‌نخورده می‌ماند.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={async e=>{
      e.preventDefault();const data=new FormData(e.target);
      if(!confirm("نرخ جدید برای همه شهرهای این شخص ثبت شود؟"))return;
      try{const r=await api.post("/accounting/raise",{...dates,rise:Number(data.get("rise")),personId:Number(data.get("person"))});status(r.data.count+" نرخ ثبت شد");loadRows()}catch(e){status(e.response?.data?.error||"ثبت انجام نشد")}
    }}>
    <select required name="person" className="input !w-auto"><option value="">شخص</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <label>از<JalaliDateInput value={dates.starts||""} onChange={starts=>set({...dates,starts})}/></label>
    <label>تا<JalaliDateInput value={dates.ends||""} onChange={ends=>set({...dates,ends})}/></label>
    <input className="input !w-32" required min="0" max="1000" step=".01" type="number" name="rise" placeholder="درصد افزایش"/>
    <button className="btn-primary" disabled={!dates.starts||!dates.ends}>ثبت نرخ‌ها</button>{msg}</form></details>
}
export default function BaseData({ fixedTable = null }) {
  const params = useParams();
  const tableKey = fixedTable || params.table;
  const [allTables, setAllTables] = useState(null);
  const tables = useMemo(() => (allTables ? (fixedTable ? allTables : allTables.filter((t) => !t.hidden)) : null), [allTables, fixedTable]);
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState({});
  const [modal, setModal] = useState(null); // {mode,row}
  const [cities, setCities] = useState([]);
  const [senders, setSenders] = useState([]);
  const [people, setPeople] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null); // { created, updated, skipped, errors }

  const [options,setOptions]=useState({});
  const refreshOptions=()=>api.get("/admin/base-tables/options").then(r=>setOptions(r.data)).catch(()=>setError("دریافت کدها و شهرها ناموفق بود"));
  useEffect(()=>{refreshOptions()},[tableKey,modal?.mode]);
  const loadMeta = () =>
    api.get("/admin/base-tables/meta").then(({ data }) => setAllTables(data.tables)).catch(() => setError("خواندن اطلاعات ناموفق بود."));
  useEffect(() => { loadMeta(); }, []);

  const table = useMemo(() => tables?.find((t) => t.key === tableKey) || null, [tables, tableKey]);

  const loadRows = async () => {
    if (!table) return;
    setLoading(true); setError("");
    try {
      const { data } = await api.get(`/admin/base-tables/${table.key}`, { params: { q, ...filters } });
      setRows(data.rows);
    } catch (ex) { setError(ex.response?.data?.error || "خواندن لیست ناموفق بود."); }
    finally { setLoading(false); }
  };
  useEffect(() => { setQ(""); setFilters({}); setRows([]); }, [tableKey]);
  useEffect(() => {
    if (!table) return;
    const t = setTimeout(loadRows, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table?.key, q, filters]);

  useEffect(() => {
    if (!table) return;
    api.get("/admin/base-tables/cities").then(({ data }) => setCities([...new Set(data.rows.map((r) => r.name))])).catch(() => {});
    api.get("/admin/base-tables/customers").then(({ data }) => setSenders([...new Set(data.rows.map((r) => r.name))])).catch(() => {});
    if (table.fields.some((f) => f.personRef)) {
      api.get("/admin/base-tables/person-options").then(({ data }) => setPeople(data.rows))
        .catch(() => setError("خواندن فهرست اشخاص ناموفق بود."));
    }
  }, [table?.key]);

  // دانلود قالب / خروجی اکسل (با توکن ورود، پس از طریق axios و blob)
  async function downloadXlsx(kind) {
    try {
      const { data } = await api.get(`/admin/base-tables/${table.key}/${kind}`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url; a.download = `${kind === "template" ? "قالب" : "خروجی"}-${table.title}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch { setError("دانلود فایل ناموفق بود."); }
  }
  async function uploadXlsx(e, assignCarriers = false) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError("حجم فایل اکسل نباید بیشتر از ۵ مگابایت باشد."); return; }
    setImporting(true); setError(""); setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post(assignCarriers ? `/admin/base-tables/persons/import?${table.existingRowsOnly ? "assignWarehouses" : "assignCarriers"}=1` : `/admin/base-tables/${table.key}/import`, fd);
      if (assignCarriers) {
        const { data: options } = await api.get("/admin/base-tables/person-options");
        setPeople(options.rows);
      }
      setImportResult(data);
      loadRows(); loadMeta();
    } catch (ex) { setError(ex.response?.data?.error || "بارگذاری اکسل ناموفق بود."); }
    finally { setImporting(false); }
  }

  const colFields = table ? table.list.map((k) => table.fields.find((f) => f.key === k)) : [];
  const Icon = table ? ICONS[table.icon] || Database : Database;

  return (
    <Layout wide>
      {/* سربرگ */}
      <div className={`relative overflow-hidden rounded-xl2 bg-gradient-to-l ${table ? TONES[table.key] : "from-navy-darker via-navy to-navy-light"} p-5 sm:p-6 text-white shadow-bold-sm mb-5`}>
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="absolute left-24 -bottom-12 h-32 w-32 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><Icon size={24} /></div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold">{table ? table.title : "اطلاعات پایه"}</h1>
            <p className="text-sm opacity-85">
              {table ? `${table.count ?? 0} ردیف ثبت شده` : "شهرها، کالاها، باربری‌ها، مشتریان، تخلیه بارها و کرایه‌ها"}
            </p>
          </div>
          {table?.key==="unloadingWarehouses"&&options.routingEnabled!=null&&<label className="flex gap-2 items-center">
            <input type="checkbox" checked={options.routingEnabled} onChange={async e=>{
              try{const r=await api.put("/admin/base-tables/routing/enabled",{enabled:e.target.checked});setOptions(o=>({...o,...r.data}))}
              catch{setError("تنظیم مسیریاب ثبت نشد")}
            }}/>مسیریاب {options.routingEnabled?"فعال":"غیرفعال"}</label>}
          {table && !fixedTable && (
            <Link to="/base-data" className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25 transition">
              <ArrowRight size={16} /> همه‌ی جدول‌ها
            </Link>
          )}
        </div>
      </div>

      {error && <div className="rounded-xl bg-danger-soft px-4 py-3 mb-4 text-sm text-danger">{error}</div>}

      {/* نوار جدول‌ها */}
      <div className={`flex flex-wrap gap-2 mb-5 ${fixedTable ? "hidden" : ""}`}>
        {(tables || []).map((t) => {
          const I = ICONS[t.icon] || Database;
          const active = t.key === tableKey;
          return (
            <Link key={t.key} to={`/base-data/${t.key}`}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition ${active ? "border-navy bg-navy text-white shadow-bold-navy" : "border-line bg-white text-navy hover:bg-accent-soft"}`}>
              <I size={16} /> {t.title}
              {t.count !== null && <span className={`rounded-full px-2 text-[11px] ${active ? "bg-white/20" : "bg-accent-soft text-accent-dark"}`}>{t.count}</span>}
            </Link>
          );
        })}
      </div>

      {/* صفحه‌ی اصلی: کارت جدول‌ها */}
      {!tableKey && tables && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {tables.map((t) => {
            const I = ICONS[t.icon] || Database;
            return (
              <Link key={t.key} to={`/base-data/${t.key}`} className="group overflow-hidden rounded-xl2 border border-line bg-white shadow-card hover:shadow-bold-sm hover:-translate-y-0.5 transition">
                <div className={`flex items-center gap-3 bg-gradient-to-l ${TONES[t.key]} p-4 text-white`}>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20"><I size={22} /></div>
                  <div className="flex-1">
                    <div className="text-lg font-extrabold">{t.title}</div>
                    <div className="text-xs opacity-85">{t.count === null ? "جدول هنوز ساخته نشده" : `${t.count} ردیف`}</div>
                  </div>
                  <ChevronLeft className="opacity-70 group-hover:-translate-x-1 transition" size={20} />
                </div>
                <div className="flex flex-wrap gap-1.5 p-4">
                  {t.list.map((k) => (
                    <span key={k} className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-navy">{t.fields.find((f) => f.key === k)?.label}</span>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {tableKey && tables && !table && <div className="card p-4 text-sm">جدول پیدا نشد.</div>}

      {/* لیست ردیف‌ها */}
      {table && (
        <div className="overflow-hidden rounded-xl2 border border-line bg-white shadow-card">
          {table.key==="rates"&&<FreightIncreases key={table.count} reload={loadRows}/>}
          {table.key==="carrierContracts"&&<PersonRise people={people} loadRows={loadRows}/>}
          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-bg/60 p-3 sm:p-4">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={16} className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 text-ink-soft" />
              <input className="input ps-9" placeholder="جستجو..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {(table.filters || []).map((flt) => flt.options ? (
              <select key={flt.key} className="input max-w-[220px]" value={filters[flt.key] || ""} onChange={(e) => setFilters((x) => ({ ...x, [flt.key]: e.target.value }))}>
                <option value="">{flt.label}: همه</option>
                {flt.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <input key={flt.key} className="input max-w-[220px]" placeholder={flt.label} value={filters[flt.key] || ""}
                onChange={(e) => setFilters((x) => ({ ...x, [flt.key]: e.target.value }))} />
            ))}
            <div className="ms-auto flex items-center gap-3">
              <span className="hidden sm:inline text-xs font-bold text-ink-soft">
                {loading ? <Loader2 size={14} className="inline animate-spin" /> : `${rows.length} مورد`}
              </span>
              {!table.existingRowsOnly && <button type="button" title="دانلود فایل اکسل خالی با ستون‌های همین جدول" onClick={() => downloadXlsx("template")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold text-navy hover:bg-accent-soft"><FileSpreadsheet size={16} /> قالب اکسل</button>}
              <button type="button" title="خروجی اکسل از ردیف‌های فعلی" onClick={() => downloadXlsx("export")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold text-navy hover:bg-accent-soft"><Download size={16} /> خروجی</button>
              {!table.existingRowsOnly && <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-navy bg-white px-3 py-2 text-sm font-bold text-navy hover:bg-accent-soft ${importing ? "opacity-60 pointer-events-none" : ""}`}>
                {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} بارگذاری اکسل
                <input type="file" accept=".xlsx" className="hidden" onChange={(event) => uploadXlsx(event)} />
              </label>}
              {["carriers", "persons", "unloadingWarehouses"].includes(table.key) && <label className="btn-secondary cursor-pointer">
                <Upload size={16} /> {table.existingRowsOnly ? "تطبیق اشخاص انبار از اکسل" : "تطبیق متصدیان تهران از اکسل"}
                <input type="file" accept=".xlsx" className="sr-only" disabled={importing} onChange={(event) => uploadXlsx(event, true)} />
              </label>}
              {(!table.existingRowsOnly||table.key==="unloadingWarehouses") && <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={() => setModal({ mode: "new", row: null })}>
                <Plus size={16} /> افزودن
              </button>}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th className="w-12">#</th>
                  {colFields.map((f) => <th key={f.key}>{f.label}</th>)}
                  <th className="w-28 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => setModal({ mode: "view", row: r })}>
                    <td className="text-xs font-bold text-ink-soft tabular-nums">{i + 1}</td>
                    {colFields.map((f, ci) => (
                      <td key={f.key} className={ci === 0 ? "font-extrabold text-navy" : "text-ink"}><Cell field={f} row={r} people={people} /></td>
                    ))}
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" title="اطلاعات کامل" className="rounded-lg p-1.5 text-teal hover:bg-teal-soft" onClick={() => setModal({ mode: "view", row: r })}><Eye size={16} /></button>
                        {!r.readOnly && <button type="button" title="ویرایش" className="rounded-lg p-1.5 text-gold-dark hover:bg-gold-soft" onClick={() => setModal({ mode: "edit", row: r })}><Pencil size={16} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && rows.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-14 text-ink-soft">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-dark"><Inbox size={26} /></div>
                <p className="text-sm font-bold">{q || Object.values(filters).some(Boolean) ? "نتیجه‌ای پیدا نشد." : "هنوز ردیفی ثبت نشده است."}</p>
                {(!table.existingRowsOnly||table.key==="unloadingWarehouses") && <button type="button" className="btn-primary mt-1 inline-flex items-center gap-1.5" onClick={() => setModal({ mode: "new", row: null })}><Plus size={16} /> افزودن اولین مورد</button>}
              </div>
            )}
          </div>
          <p className="border-t border-line bg-bg/40 px-4 py-2 text-[11px] text-ink-soft">برای دیدن اطلاعات کامل، روی هر ردیف بزنید.</p>
        </div>
      )}

      {importResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setImportResult(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" dir="rtl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 flex items-center gap-2 font-extrabold text-navy"><CheckCircle2 className="text-success" size={20} /> نتیجه‌ی بارگذاری اکسل</h3>
            <div className={`grid gap-2 text-center text-sm ${importResult.unchanged == null ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
              <div className="rounded-xl bg-success/10 p-3"><div className="text-xl font-black text-success">{importResult.created}</div>اضافه شد</div>
              <div className="rounded-xl bg-accent-soft p-3"><div className="text-xl font-black text-navy">{importResult.updated}</div>به‌روز شد</div>
              {importResult.unchanged != null && <div className="rounded-xl bg-bg p-3"><div className="text-xl font-black text-navy">{importResult.unchanged}</div>از قبل ثبت بود</div>}
              <div className="rounded-xl bg-danger/10 p-3"><div className="text-xl font-black text-danger">{importResult.skipped}</div>{importResult.unchanged == null ? "رد شد" : "نیازمند بررسی"}</div>
            </div>
            {table?.key === "persons" && importResult.unchanged != null && !importResult.carriers && <p className="mt-3 text-sm text-navy">
              برای اتصال اشخاص به باربری‌ها، از دکمهٔ «تطبیق متصدیان تهران از اکسل» استفاده کنید.
            </p>}
            {importResult.warehouses && <p className="mt-3 text-sm text-navy">
              {importResult.warehouses.assigned} انبار متصل شد، {importResult.warehouses.alreadyAssigned} انبار از قبل شخص داشت،
              {" "}{importResult.warehouses.ambiguous} نیازمند بررسی و {importResult.warehouses.unmatched} بدون تطبیق
            </p>}
            {importResult.carriers && <p className="mt-3 text-sm text-navy">
              {importResult.carriers.assigned} اتصال باربری و شهر ثبت شد، {importResult.carriers.alreadyAssigned} مورد از قبل متصل،
              {" "}{importResult.carriers.ambiguous} ردیف نیازمند بررسی و {importResult.carriers.unmatched} ردیف بدون تطبیق
            </p>}
            {importResult.errors?.length > 0 && (
              <ul aria-label="هشدارها و موارد نیازمند بررسی" className="mt-3 max-h-48 space-y-1 overflow-auto rounded-xl bg-gold-soft p-3 text-xs text-gold-dark">
                {importResult.errors.map((x, i) => <li key={i}>ردیف {x.row}: {x.message}</li>)}
              </ul>
            )}
            <button type="button" className="btn-primary mt-4 w-full" onClick={() => setImportResult(null)}>بستن</button>
          </div>
        </div>
      )}

      {modal && table && (
        <RowModal options={options}
          key={modal.row?.id ?? "new"} table={table} row={modal.row} mode={modal.mode}
          cities={cities} senders={senders} people={people}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); loadRows(); loadMeta(); }}
        />
      )}
    </Layout>
  );
}
