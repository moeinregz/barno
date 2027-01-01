
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FilePlus2, Plus, Trash2, Copy, Save, User, Truck, Package, Wallet, MapPin, Loader2, CheckCircle2, Printer, Tag, FileText,
  Receipt, RotateCcw, ListChecks, AlertTriangle, Pencil, X, Undo2,
} from "lucide-react";
import Layout from "../components/Layout";
import FileUploadField from "../components/FileUploadField";
import MoneyInput from "../components/MoneyInput";
import JalaliDateInput from "../components/JalaliDateInput";
import AddressMapPicker from "../components/AddressMapPicker";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatIsoDate } from "../stages";
import { todayIso } from "../utils/jalali";
import { suggestNearestWarehouse } from "../nearestWarehouse";
import { loadDraft, saveDraft, clearDraft } from "../utils/draft";
import { invoiceQuantity } from "../utils/invoiceQuantity";

// فرم کامل ثبت فاکتور (ادمین و کارمند) - معادل فرم قدیمی فاکس‌پرو، با ظاهر امروزی.
// شرکت همکار همچنان از CompanyInvoiceForm استفاده می‌کند.
const num = (v) => (v === "" || v === null || v === undefined ? 0 : Number(v) || 0);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const toEn = (v) => String(v ?? "").replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

const digitsOnly = (value) => toEn(value).replace(/[^0-9]/g, "");

const emptyItem = () => ({ productCode: "", trackingNo: "", title: "", receiptNumber: "", quantity: "1", goodsValue: "" });
let keySeq = 0;
const newKey = () => `k${Date.now()}-${keySeq++}`;
const emptyParcel = (defaults = {}) => ({
  _k: newKey(),
  customerCode: "", receiverName: "", receiverPhone: "", receiverTel: "", receiverCity: "", receiverAddress: "", destinationHub: "",
  paymentMethod: defaults.paymentMethod || "PREPAID", deliveryMethod: defaults.deliveryMethod || "AT_TERMINAL", insuranceType: defaults.insuranceType || "NORMAL",
  isReturnLoad: false, receivedFromReceiver: false, outOfCity: false, promisedDeliveryDate: todayIso(), notes: "", carrierReceiptUrl: null, _hubAuto: false,
  freightCost: "", extraFreightCost: "", discount: "", vatCost: "", insuranceCost: "", outOfCityExtraFreightCost: "", loadingCost: "", declaredCityCost: "",
  goodsValue: "", items: [emptyItem()],
  carrierName: "", bijakNumber: "", vehicleType: defaults.vehicleType || "", vehiclePlate: defaults.vehiclePlate || "", checkinTime: defaults.checkinTime || "", checkoutTime: defaults.checkoutTime || "",
});

// هزینه‌های هر رسید (همان فیلدها و فرمول «مالی ← هزینه‌های فاکتور»)
const COST_LABELS = {
  freightCost: "کرایه", extraFreightCost: "اضافه کرایه", discount: "تخفیف (کسر می‌شود)",
  vatCost: "ارزش افزوده", insuranceCost: "بیمه", outOfCityExtraFreightCost: "اضافه خارج از شهر",
  loadingCost: "بارگیری", declaredCityCost: "کرایه شهری",
};
const COST_KEYS = Object.keys(COST_LABELS);
const INS_RATE = { NORMAL: 1000, GOLDEN: 1500 };
const autoInsurance = (goods, type) => Math.round((num(goods) / 1e6) * (INS_RATE[type] || 0));
const insuranceOfP = (p) => (p.insuranceCost !== "" ? num(p.insuranceCost) : autoInsurance(goodsValueOf(p), p.insuranceType));
const costOf = (p,key) => key==="insuranceCost" ? insuranceOfP(p) : key==="freightCost" ? num(p.agreedFreightCost??p.freightCost) : key==="declaredCityCost" ? num(p.agreedCityCost??p.declaredCityCost) : num(p[key]);
const totalDueOf = p => COST_KEYS.reduce((sum,key)=>sum+(key==="discount"?-1:1)*costOf(p,key),0)+num(p.otherCosts);
const itemsValueOf = (p) => p.items.filter(it=>it.title.trim()).reduce((s, it) => s + num(it.goodsValue), 0);
const goodsValueOf = (p) => (p.goodsValue !== "" ? num(p.goodsValue) : itemsValueOf(p));
const str = (v) => (v === null || v === undefined ? "" : String(v));
// تبدیل مرسوله‌ی ذخیره‌شده در سرور به مدل فرم (برای ویرایش فاکتور موجود)
const fromServerParcel = (x) => {
  const items = (Array.isArray(x.items) && x.items.length ? x.items : [{}]).map((it) => ({
    pickupCategory:it.pickupCategory, productCode: str(it.productCode), trackingNo: str(it.trackingNo), title: str(it.title), receiptNumber: str(it.receiptNumber),
    quantity: invoiceQuantity(it.quantity), goodsValue: str(it.goodsValue),
  }));
  const sum = items.reduce((a, it) => a + num(it.goodsValue), 0);
  return {
    ...emptyParcel(),postCollector:x.postCollector, pickupSender:x.pickupSender, id: x.id,
    customerCode: str(x.customerCode), receiverName: str(x.receiverName), receiverPhone: str(x.receiverPhone), receiverTel: str(x.receiverTel),
    receiverCity: str(x.receiverCity), receiverAddress: str(x.receiverAddress), destinationHub: str(x.destinationHub),
    paymentMethod: x.paymentMethod || "PREPAID", deliveryMethod: x.deliveryMethod || "AT_TERMINAL", insuranceType: x.insuranceType || "NORMAL",
    isReturnLoad: Boolean(x.isReturnLoad), returnKind: x.returnKind, returnDetail: x.returnDetail, receivedFromReceiver: Boolean(x.receivedFromReceiver), outOfCity: Boolean(x.outOfCity),
    promisedDeliveryDate: x.promisedDeliveryDate ? String(x.promisedDeliveryDate).slice(0, 10) : "", promisedDeliveryNote: str(x.promisedDeliveryNote), _savedPromise: str(x.promisedDeliveryNote), notes: str(x.notes), carrierReceiptUrl: x.carrierReceiptUrl || null, _savedNotes: str(x.notes).trim(),
    goodsValue: x.goodsValue != null && num(x.goodsValue) !== sum ? str(x.goodsValue) : "", items,
    carrierName: str(x.carrierName), bijakNumber: str(x.bijakNumber), vehicleType: str(x.vehicleType), vehiclePlate: str(x.vehiclePlate), checkinTime: str(x.checkinTime), checkoutTime: str(x.checkoutTime),
    agreedFreightCost:x.agreedFreightCost??null, agreedCityCost:x.agreedCityCost??null, otherCosts:x.otherCosts??0, freightCost: str(x.freightCost), extraFreightCost: str(x.extraFreightCost), discount: str(x.discount), vatCost: str(x.vatCost),
    outOfCityExtraFreightCost: str(x.outOfCityExtraFreightCost), loadingCost: str(x.loadingCost), declaredCityCost: str(x.declaredCityCost),
    // بیمه‌ی خودکار (طبق فرمول) خالی نشان داده می‌شود تا با تغییر ارزش کالا دوباره حساب شود؛ فقط مقدار دستی نگه داشته می‌شود.
    insuranceCost: x.insuranceCost != null && num(x.insuranceCost) !== autoInsurance(x.goodsValue ?? sum, x.insuranceType) ? str(x.insuranceCost) : "",
  };
};
const itemCount = (p) => p.items.filter((it) => it.title.trim()).length;

function Field({ label, children, className = "", hint }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-ink-soft">{hint}</p>}
    </div>
  );
}
function Seg({ value, onChange, options, name }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={name}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} role="radio" aria-checked={value === v}
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${value === v ? "border-navy bg-navy text-white shadow-bold-navy" : "border-line-strong bg-white text-navy hover:bg-accent-soft"}`}>{l}</button>
      ))}
    </div>
  );
}
function Toggle({ checked, onChange, children }) {
  return (
    <label className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold transition ${checked ? "border-teal bg-teal-soft text-teal" : "border-line-strong bg-white text-ink-soft hover:bg-accent-soft"}`}>
      <input type="checkbox" className="accent-[#2C5490]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}
    </label>
  );
}
function Panel({ icon: Icon, title, children, tone = "text-navy" }) {
  return (
    <section className="rounded-2xl border border-line-strong bg-white p-4 shadow-card">
      <h3 className={`mb-3 flex items-center gap-2 text-sm font-extrabold ${tone}`}><Icon size={16} /> {title}</h3>
      {children}
    </section>
  );
}

export default function InvoiceEntry() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [lk, setLk] = useState({ partners: [], customers: [], cities: [], carriers: [], goods: [], users: [] });
  // پیش‌نویس: اگر کاربر از صفحه رفته و برگشته، همان اطلاعات قبلی برمی‌گردد.
  const draftKey = `invoiceEntryDraft:v1:${user?.id ?? "me"}`;
  const draft = useMemo(() => loadDraft(draftKey), [draftKey]);
  const [partnerCompanyId, setPartnerCompanyId] = useState(draft?.partnerCompanyId ?? "");
  const [invoiceNumber, setInvoiceNumber] = useState(draft?.invoiceNumber ?? "");
  const [numberTouched, setNumberTouched] = useState(Boolean(draft?.numberTouched)); // شماره را خودِ کاربر تایپ کرده؟
  const [showCosts, setShowCosts] = useState(false);
  const [pickup,setPickup]=useState(draft?.pickup || {});
  const [contracts,setContracts]=useState([]);
  useEffect(()=>{api.get("/work/contracts").then(r=>setContracts(r.data)).catch(()=>setError("قراردادهای رانندگان خوانده نشد."));},[]);
  const matchesDriver=contracts.filter(c=>c.driver===pickup.driver?.trim());
  function driverChange(driver,plate,byPlate=false){
    const all=contracts.filter(c=>c.driver===driver?.trim());
    const choices=all.length===1&&!byPlate?all:all.filter(c=>c.plate&&c.plate===plate);
    const c=choices.length===1?choices[0]:null;
    const next=c?.plate||plate||"";
    setPickup({driver,plate:next,contractId:c?.id||null,site:c?.site||(!pickup.contractId?pickup.site:"")});
    setVehicle({vehiclePlate:next});
  }
  const contract=contracts.find(c=>String(c.id)===String(pickup.contractId));
  const [senderName, setSenderName] = useState(draft?.senderName ?? "");
  const [sel, setSel] = useState(draft?.sel ?? 0);              // گیرنده‌ی در حال ویرایش
  const [parcels, setParcels] = useState(draft?.parcels?.length ? draft.parcels.map(p => ({...p, items: p.items?.length ? p.items.map(it => ({...it, quantity: invoiceQuantity(it.quantity)})) : [emptyItem()]})) : [emptyParcel()]);
  const [receiptMode, setReceiptMode] = useState(draft?.receiptMode || "separate");
  const [sharedReceipt, setSharedReceipt] = useState(draft?.sharedReceipt || null);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);
  const [removedParcelIds,setRemoved]=useState([]);
  const [editId, setEditId] = useState(draft?.editId ?? null);       // اگر پر باشد: ویرایش فاکتور موجود
  const [matches, setMatches] = useState([]);        // فاکتورهای موجود با شماره‌ی مشابه
  const [loadingInv, setLoadingInv] = useState(false);
  const [hub, setHub] = useState({});               // index -> { busy, text }
  const routingSeq=useRef({});
  const phoneTimers = useRef({});
  const formRef = useRef(null);

  // شماره‌ی فاکتور خودکار: ادامه‌ی روند قبلی (مثلاً بعد از 1405-901 می‌شود 1405-902).
  // تا وقتی کاربر خودش شماره را عوض نکرده، موقع ثبت هم از سرور تازه گرفته می‌شود.
  function loadNextNumber() {
    api.get("/invoices/meta/next-number").then(({ data }) => { setInvoiceNumber(data.invoiceNumber || ""); setNumberTouched(false); }).catch(() => {});
  }
  useEffect(() => { if (!editId && !numberTouched) loadNextNumber(); /* eslint-disable-next-line */ }, []);

  // ذخیره‌ی خودکار پیش‌نویس (با کمی تاخیر)
  useEffect(() => {
    if (done) return undefined;
    const t = setTimeout(() => saveDraft(draftKey, { partnerCompanyId, invoiceNumber, numberTouched, pickup, senderName, sel, parcels, editId, receiptMode, sharedReceipt }), 400);
    return () => clearTimeout(t);
  }, [draftKey, done, partnerCompanyId, invoiceNumber, numberTouched, pickup, senderName, sel, parcels, editId, receiptMode, sharedReceipt]);

  // وقتی شماره‌ی فاکتور تایپ می‌شود، فاکتورهای قبلیِ مشابه (مثلاً ۸۳۰) پیشنهاد می‌شوند
  useEffect(() => {
    const q = invoiceNumber.trim();
    if (editId || !q || !numberTouched) { setMatches([]); return undefined; }
    const t = setTimeout(() => {
      api.get("/invoices/meta/search-number", { params: { q } }).then(({ data }) => setMatches(data.items || [])).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [invoiceNumber, editId, numberTouched]);
  const exactMatch = !editId && numberTouched && matches.find((m) => m.invoiceNumber === invoiceNumber.trim());

  async function loadInvoice(id) {
    setLoadingInv(true); setError("");
    try {
      const { data } = await api.get(`/invoices/${id}`);
      const inv = data.invoice;
      setEditId(inv.id);setRemoved([]);
      setPickup({driver:inv.pickupDriver,site:inv.pickupSite,contractId:inv.pickupContractId,plate:inv.pickupPlate});
      setPartnerCompanyId(String(inv.partnerCompanyId || ""));
      setReceiptMode("separate"); setSharedReceipt(null);
      setInvoiceNumber(inv.invoiceNumber || "");
      setSenderName(inv.senderName || ""); setNumberTouched(true);
      setParcels(inv.parcels?.length ? inv.parcels.map(fromServerParcel) : [emptyParcel()]);
      setSel(0); setMatches([]);
    } catch (ex) { setError(ex.response?.data?.error || "خواندن فاکتور ناموفق بود."); }
    finally { setLoadingInv(false); }
  }
  function leaveEdit() {
    setReceiptMode("separate"); setSharedReceipt(null);
    setPickup({}); setSenderName(""); setEditId(null);setRemoved([]); setParcels([emptyParcel(defaultsFor())]); setSel(0); setInvoiceNumber(""); setNumberTouched(false); setError(""); loadNextNumber();
  }

  useEffect(()=>{
    const refresh=()=>api.get("/invoices/meta/lookups").then(({data})=>setLk(data))
      .catch(()=>setError("دریافت اطلاعات شرکت‌ها انجام نشد. صفحه را دوباره باز کنید."));
    refresh();
    window.addEventListener("focus",refresh);
    return ()=>window.removeEventListener("focus",refresh);
  },[]);

  const setP = (i, patch) => setParcels((list) => list.map((x, k) => (k === i ? { ...x, ...(typeof patch === "function" ? patch(x) : patch) } : x)));
  const upd = (i, k) => (e) => setP(i, { [k]: e && e.target ? e.target.value : e, ...(COST_KEYS.includes(k)?{_forceReprice:false}:{}) });

  const selectedCompany=lk.partners.find(p=>String(p.id)===String(partnerCompanyId));
  const defaultsFor=()=>selectedCompany?.defaults||{};

  function pickPartner(id) {
    const company=lk.partners.find(p=>String(p.id)===String(id));
    const name=company?.name||"";
    const defaults=company?.defaults||{paymentMethod:"PREPAID",deliveryMethod:"AT_TERMINAL",insuranceType:"NORMAL"};
    const resetCosts=String(partnerCompanyId)!==String(id)&&!!partnerCompanyId;
    const autoCosts=["freightCost","vatCost","extraFreightCost","insuranceCost"];
    if(resetCosts&&parcels.some(p=>!p.id&&autoCosts.some(k=>p[k]!==""&&p[k]!=null))&&
      !window.confirm("با تغییر شرکت، کرایه، اضافه‌کرایه، بیمه و ارزش افزودهٔ دستی برای گیرنده‌های جدید دوباره محاسبه می‌شوند. ادامه می‌دهید؟"))return;
    setPartnerCompanyId(id);setHub({});
    setSenderName(name);
    parcels.forEach((row,index)=>{
      routingSeq.current[row._k]=(routingSeq.current[row._k]||0)+1;
      if(id && row.receiverCity && (!row.destinationHub || row._hubAuto)) suggestHub(index,row.receiverAddress,null,row.id?row.deliveryMethod:defaults.deliveryMethod,id);
    });
    setParcels(list=>list.map(p=>({...p,...(p.id?{}:defaults),
      ...(resetCosts&&!p.id?Object.fromEntries(autoCosts.map(k=>[k,""])):{}),
      pickupSender:p.pickupSender&&p.pickupSender!==senderName?p.pickupSender:name,
      ...(p._hubAuto?{destinationHub:"",_hubAuto:false}:{})})));
  }
  // مثل فرم شرکت همکار: گیرنده‌ی جدید بالای بقیه اضافه می‌شود
  // ماشین مشترک کل فاکتور است: گیرنده‌ی تازه همان ماشین (نوع، پلاک، ساعت ورود/خروج) را می‌گیرد و تغییرش روی همه اعمال می‌شود.
  const vehicleOf = (x) => ({ vehicleType: x?.vehicleType || "", vehiclePlate: x?.vehiclePlate || "", checkinTime: x?.checkinTime || "", checkoutTime: x?.checkoutTime || "" });
  const setVehicle = (patch) => setParcels((list) => list.map((x) => ({ ...x, ...patch })));
  const addParcel = () => { setParcels((l) => [...l, {...emptyParcel({ ...defaultsFor(), ...vehicleOf(l[0]) }),pickupSender:l[0]?.pickupSender||senderName}]); setSel(parcels.length); };
  const cloneParcel = (i) => { setParcels((l) => { const p = l[i]; return [...l, { ...p, _k: newKey(), id: undefined, agreedFreightCost:null,agreedCityCost:null,otherCosts:0,_forceReprice:false, receiverName: "", receiverPhone: "", receiverTel: "", carrierReceiptUrl: null, bijakNumber: "", items: p.items.map((it) => ({ ...it })) }]; }); setSel(parcels.length); };
  // «بار برگشتی»: همه‌ی اطلاعات این گیرنده کپی می‌شود و به‌عنوان گیرنده‌ی بعدی، با نشان «بار برگشتی» ثبت می‌شود.
  const addReturnLoad = (i) => {
    setParcels((l) => {
      const p = l[i];
      const copy = { ...p, ...Object.fromEntries(COST_KEYS.map(k=>[k,""])), _k: newKey(), id: undefined, agreedFreightCost:null,agreedCityCost:null,otherCosts:0,_forceReprice:false,isReturnLoad: true, returnKind: "", returnDetail: "", receivedFromReceiver: false, carrierReceiptUrl: null, bijakNumber: "", items: p.items.map(it => ({ ...it, trackingNo: "", receiptNumber: "" })) };
      return [...l.slice(0, i + 1), copy, ...l.slice(i + 1)];
    });
    setSel(i + 1);
  };
  const removeParcel = (i) => { if(parcels[i]?.id&&parcels.length>1)setRemoved(ids=>[...ids,parcels[i].id]); setParcels((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : l)); setSel((c) => Math.max(0, Math.min(c > i ? c - 1 : c, parcels.length - 2))); };

  // ---- اقلام ----
  const setItem = (pi, i, patch) => setP(pi, (x) => ({
    items: x.items.map((it, k) => {
      if (k !== i) return it;
      return { ...it, ...patch, quantity: invoiceQuantity(patch.quantity ?? it.quantity, invoiceQuantity(it.quantity)) };
    }),
  }));
  const addItem = (pi) => setP(pi, (x) => ({ items: [...x.items, emptyItem()] }));
  const removeItem = (pi, i) => setP(pi, (x) => ({ items: x.items.length > 1 ? x.items.filter((_, k) => k !== i) : [emptyItem()] }));

  // موبایل گیرنده که وارد شد، اگر قبلاً گیرنده‌ای با همین شماره داشتیم نامش خودکار پر می‌شود.
  function onReceiverPhone(i, value) {
    const k = parcels[i]?._k;
    setP(i, { receiverPhone: value });
    const digits = toEn(value).replace(/\D/g, "");
    clearTimeout(phoneTimers.current[k]);
    if (digits.length < 10) return;
    phoneTimers.current[k] = setTimeout(() => {
      api.get("/receivers/by-phone", { params: { phone: digits } }).then(({ data }) => {
        const name = data.receiver?.name;
        if (name) setParcels((list) => list.map((x) => (x._k === k && !x.receiverName.trim() ? { ...x, receiverName: name } : x)));
      }).catch(() => {});
    }, 300);
  }

  async function suggestHub(pi, address, point,method=parcels[pi]?.deliveryMethod,company=partnerCompanyId) {
    if (!point && !address?.trim() && !parcels[pi]?.receiverCity) {
      if (parcels[pi]?._hubAuto) setP(pi, { destinationHub: "", _hubAuto: false });
      return;
    }
    const hk = parcels[pi]?._k;
    const seq=routingSeq.current[hk]=(routingSeq.current[hk]||0)+1;
    setHub((m) => ({ ...m, [hk]: { busy: true, text: "" } }));
    const r = await suggestNearestWarehouse(address, parcels[pi]?.receiverCity, point,company,method);
    if(routingSeq.current[hk]!==seq)return;
    setHub((m) => ({ ...m, [hk]: { busy: false, text: r?.matchType==="COMPANY_RULE"?"پیش‌فرض اختصاصی شرکت":r?.distanceKm==null&&r ? r.label : r ? `پیشنهاد: ${r.label} (~${r.distanceKm} کیلومتر)` : "انباری پیدا نشد - دستی وارد کنید." } }));
    setParcels((list) => list.map((p) => (p._k === hk && p.receiverCity===parcels[pi]?.receiverCity && p.receiverAddress === address && (!p.destinationHub || p._hubAuto) ? { ...p, destinationHub: r?.label || "", unloadingWarehouseId:r?.warehouse?.id??null, _hubAuto: Boolean(r) } : p)));
  }

  const [quote,setQuote]=useState(null);
  const previewCache=useRef(new Map());
  const priceContext=p=>JSON.stringify([partnerCompanyId,p.id,p.receiverCity,p.paymentMethod,p.insuranceType,p.isReturnLoad]);
  const quoteBody=JSON.stringify({companyId:Number(partnerCompanyId),parcels:parcels.map(p=>({
    id:p.id,repriceTariff:p._forceReprice===true,
    items:p.items.filter(i=>i.title.trim()).map(i=>({title:i.title,quantity:Number(invoiceQuantity(i.quantity)),goodsValue:i.goodsValue||0})),
    goodsValue:p.goodsValue===""?null:Number(p.goodsValue),goodsValueOverride:p.goodsValue!=="",insuranceType:p.insuranceType,insuranceCost:p.insuranceCost,extraFreightCost:p.extraFreightCost,receiverCity:p.receiverCity,freightCost:p.freightCost,vatCost:p.vatCost,isReturnLoad:p.isReturnLoad,paymentMethod:p.paymentMethod
  }))});
  useEffect(()=>{
    if(!isAdmin||!partnerCompanyId){previewCache.current.clear();return;}
    const c=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const {data}=await api.post("/accounting/quote",JSON.parse(quoteBody),{signal:c.signal});
        if(!Array.isArray(data))throw Error();
        if(!c.signal.aborted){
          const active=new Set(parcels.map(p=>p._k));
          for(const k of previewCache.current.keys())if(!active.has(k))previewCache.current.delete(k);
          data.forEach((row,i)=>{const p=parcels[i];if(p&&row&&!row.error&&row.freightCost!=null&&!row.missingTariffs?.length)previewCache.current.set(p._k,{context:priceContext(p),row});});
          setQuote({key:quoteBody,rows:data});
        }
      }catch(e){
        if(!c.signal.aborted)setQuote({key:quoteBody,error:e.response?.data?.error||"محاسبه هزینه‌ها انجام نشد. اتصال را بررسی کنید."});
      }
    },180);
    return()=>{clearTimeout(timer);c.abort()};
  },[quoteBody,partnerCompanyId,isAdmin]);
  const prices=useMemo(()=>quote?.key===quoteBody?(quote.rows||[]):[],[quote,quoteBody]);
  const cachedFor=p=>{const c=previewCache.current.get(p._k);return c?.context===priceContext(p)?c.row:null;};
  const provisional=(p,i)=>Boolean(prices[i]?.missingTariffs?.length||prices[i]?.error||quote?.key!==quoteBody||p.items.some(it=>!it.title.trim()));
  const priced=(p,i)=>{
    const q=prices[i];
    if(q&&!q.error&&(!q.missingTariffs?.length||(p.freightCost!==""&&p.freightCost!=null&&q.freightCost!=null)))return {...p,...q};
    // During typing or an incomplete tariff keep known prices visible, clearly provisional.
    // Never use this object in the payload; authoritative quote validation runs on submit.
    const display=q?.previewCosts??cachedFor(p);
    if(!display)return q&&!q.error?{...p,...q}:p;
    const merged={...p,...display};
    for(const k of COST_KEYS)if(p[k]!==""&&p[k]!=null)merged[k]=p[k];
    return merged;
  };
  const quoteStatus = isAdmin && partnerCompanyId
    ? (quote?.key!==quoteBody ? "در حال محاسبه…" : quote.error ? "محاسبه هزینه‌ها ناموفق بود" : "") : "";
  const totals = useMemo(() => ({
    receivers: parcels.length,
    items: parcels.reduce((s, x) => s + itemCount(x), 0),
    goods: parcels.reduce((s, x) => s + goodsValueOf(x), 0),
  }), [parcels,prices]);

  function buildPayload() {
    const out = (v) => (v === "" ? undefined : v);
    return parcels.map((x) => {
      const items = x.items.filter((it) => it.title.trim()).map((it) => ({
        pickupCategory:it.pickupCategory||undefined, title: it.title.trim(), quantity: Number(invoiceQuantity(it.quantity)),
        receiptNumber: it.receiptNumber.trim() || null, trackingNo: it.trackingNo.trim() || null,
        ...(String(it.productCode).trim() ? { productCode: String(it.productCode).trim() } : {}),
        goodsValue: it.goodsValue === "" ? null : Number(it.goodsValue),
      }));
      return {
        unloadingWarehouseId:x.unloadingWarehouseId??null,id: x.id, ...(!x.id?{isReturnLoad:Boolean(x.isReturnLoad)}:{}),
        postCollector:x.paymentMethod==="POSTPAID"?x.postCollector||null:null, pickupSender:x.pickupSender?.trim() || senderName.trim() || null,
        customerCode: out(x.customerCode),
        receiverName: x.receiverName.trim(), receiverPhone: out(x.receiverPhone), receiverTel: out(x.receiverTel), receiverCity: out(x.receiverCity),
        receiverAddress: out(x.receiverAddress), destinationHub: out(x.destinationHub),
        paymentMethod: x.paymentMethod, deliveryMethod: x.deliveryMethod, insuranceType: x.insuranceType,
        outOfCity: x.outOfCity,
        promisedDeliveryDate: out(x.promisedDeliveryDate),
        carrierReceiptUrl: receiptMode === "shared" ? sharedReceipt || x.carrierReceiptUrl : x.carrierReceiptUrl,
        ...(!x.id || x.notes.trim() !== (x._savedNotes ?? "") ? { notes: x.notes.trim() || null } : {}),
        ...((x.promisedDeliveryNote || "") !== (x._savedPromise || "") || !x.id ? { promisedDeliveryNote:x.promisedDeliveryNote?.trim() || null } : {}),
        items, content: items.map((it) => it.title).join("، "),
        goodsQuantity: items.reduce((s, it) => s + (it.quantity || 0), 0) || undefined,
        goodsValue: x.goodsValue !== "" ? Number(x.goodsValue) : items.length ? itemsValueOf(x) : undefined,
        ...(isAdmin&&x._forceReprice===true?{repriceTariff:true}:{}),
        // ماشین (نوع، پلاک، ساعت ورود/خروج) همین‌جا ثبت می‌شود؛ بیجک و باربری از صفحه‌ی «انبار».
        carrierName: out(x.carrierName), bijakNumber: out(x.bijakNumber), vehicleType: out(x.vehicleType), vehiclePlate: out(x.vehiclePlate),
        checkinTime: out(String(x.checkinTime || "").trim()), checkoutTime: out(String(x.checkoutTime || "").trim()),
        // هزینه‌ها فقط توسط ادمین؛ در ویرایش، فیلد خالی‌شده null می‌شود. بیمه‌ی خالی = خودکار.
        ...(isAdmin ? Object.fromEntries(COST_KEYS.map((k) => [k, x[k] !== "" ? Number(x[k]) : (x.id && k !== "insuranceCost" ? null : undefined)])) : {}),
      };
    });
  }

  async function submit(e) {
    e?.preventDefault();
    if (receiptUploading) return;

    setError("");
    if (!partnerCompanyId) { setError("شرکت (طرف قرارداد) را انتخاب کنید تا فاکتور برای همان شرکت هم قابل مشاهده باشد."); return; }

    const invalid=parcels.findIndex(x=>!/^09[0-9]{9}$/.test(x.receiverPhone));
    if(invalid>=0){setSel(invalid);setError("موبایل گیرنده "+(invalid+1)+" باید ۱۱ رقم و با ۰۹ شروع شود.");return;}
    const bad = parcels.findIndex((x) => !x.receiverName.trim());
    if (bad !== -1) { setSel(bad); setError(`نام گیرنده‌ی ${bad + 1} را وارد کنید.`); return; }
    const invalidItems=parcels.findIndex(x=>!x.items.length||x.items.some(it=>!it.title.trim()||!Number.isSafeInteger(Number(it.quantity))||Number(it.quantity)<=0));
    if(invalidItems>=0){setSel(invalidItems);setError("نام و تعداد همه اقلام را مشخص کنید یا ردیف اضافی را حذف کنید.");return;}
    if(isAdmin&&(quote?.key!==quoteBody||quote.error||prices.length!==parcels.length)){setError("محاسبه هزینه‌های این فاکتور هنوز تأیید نشده است؛ پس از تکمیل محاسبه دوباره ثبت کنید.");return;}
    const incomplete=prices.findIndex((q,i)=>q?.error||(!parcels[i]?.id&&q?.missingTariffs?.length&&parcels[i]?.freightCost===""));
    if(incomplete>=0){setSel(incomplete);setError(prices[incomplete].error||("تعرفه این اقلام کامل نیست: "+prices[incomplete].missingTariffs.join("، ")+"؛ کرایه کل را دستی وارد کنید."));return;}
    const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
    { const v = String(parcels[0]?.checkoutTime || "").trim(); if (v && !TIME_RE.test(v)) { setError("ساعت خروج را به شکل 14:30 وارد کنید."); return; } }
    setSaving(true);
    try {
      const body = {
        // شماره‌ی خودکار را سرور هنگام ثبت می‌گیرد (تا با ثبت هم‌زمان دیگری تکراری نشود)
        invoiceNumber: !editId && !numberTouched ? "" : invoiceNumber.trim(), partnerCompanyId, senderName: senderName.trim(),
        pickup:{...pickup,plate:pickup.plate ?? parcels[0]?.vehiclePlate}, removedParcelIds, parcels: buildPayload(),
      };
      if (editId) {
        const { data } = await api.put(`/invoices/${editId}/entry`, body);
        clearDraft(draftKey);
        setDone({ ...data.invoice, edited: true, warnings: data.warnings || [] });
      } else {
        const { data } = await api.post("/invoices", body);
        clearDraft(draftKey);
        setDone(data.invoice);
      }
    } catch (ex) { setError(ex.response?.data?.error || "ثبت فاکتور با خطا مواجه شد."); }
    finally { setSaving(false); }
  }

  function reset() {
    setReceiptMode("separate"); setSharedReceipt(null);
    setDone(null); setPickup({}); setSenderName(""); setEditId(null);setRemoved([]); setParcels([emptyParcel(defaultsFor())]); setSel(0); setInvoiceNumber(""); setNumberTouched(false); setError(""); loadNextNumber();
  }

  if (done) {
    return (
      <Layout wide>
        <div className="mx-auto max-w-2xl rounded-xl2 border border-line-strong bg-white p-8 text-center shadow-card">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 size={32} /></div>
          <h1 className="text-xl font-extrabold text-navy">فاکتور {done.invoiceNumber} {done.edited ? "ویرایش شد" : "ثبت شد"}</h1>
          <p className="mt-1 text-sm text-ink-soft">{done.parcels?.length} گیرنده • فرستنده: {done.senderName}</p>
          {done.warnings?.length > 0 && <ul className="mt-3 space-y-1 rounded-xl bg-gold-soft px-4 py-2 text-xs text-gold-dark">{done.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <Link to={`/invoices/${done.id}`} className="btn-primary inline-flex items-center justify-center gap-2"><FileText size={16} /> مشاهده فاکتور</Link>
            <Link to={`/invoices/${done.id}/print`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft"><Printer size={16} /> چاپ فاکتور</Link>
            <Link to={`/invoices/${done.id}/receipts`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft"><Receipt size={16} /> رسید گیرندگان</Link>
            {isAdmin && <Link to={`/finance-invoice?id=${done.id}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft sm:col-span-2"><Wallet size={16} /> ثبت هزینه‌های این فاکتور (مالی)</Link>}
            <Link to={`/invoices/${done.id}/print-labels`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-bold text-navy hover:bg-accent-soft"><Tag size={16} /> چاپ برچسب‌ها</Link>
          </div>
          <button type="button" onClick={reset} className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-teal hover:underline"><RotateCcw size={15} /> ثبت فاکتور جدید</button>
        </div>
      </Layout>
    );
  }

  const p = parcels[Math.min(sel, parcels.length - 1)];
  const i = Math.min(sel, parcels.length - 1);

  // Enter = رفتن به فیلد بعدی (به‌جای ثبت فاکتور). Shift+Enter در «آدرس» و «توضیحات» خط جدید می‌سازد.
  // در آخرین فیلدِ آخرین ردیفِ اقلام (اگر نام کالا پر باشد) یک قلم جدید اضافه می‌شود.
  function onFormKeyDown(e) {
    if (e.key !== "Enter" || e.defaultPrevented || e.nativeEvent?.isComposing) return;
    const t = e.target;
    const tag = t.tagName;
    if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") return;
    if (tag === "INPUT" && ["checkbox", "radio", "submit", "button"].includes(t.type)) return;
    if (t.closest("[data-no-enter-nav]")) return;
    if (tag === "TEXTAREA" && e.shiftKey) return;
    e.preventDefault();
    const form = formRef.current;
    if (!form) return;
    const fields = [...form.querySelectorAll("input, select, textarea")].filter((el) => !el.disabled && el.type !== "hidden" && el.type !== "checkbox" && el.type !== "radio" && el.tabIndex !== -1 && el.offsetParent !== null && !el.closest("[data-no-enter-nav]"));
    const idx = fields.indexOf(t);
    const row = t.closest("tr[data-item-row]");
    if (row) {
      const rowFields = fields.filter((f) => row.contains(f));
      const k = Number(row.dataset.itemRow);
      if (rowFields[rowFields.length - 1] === t && k === p.items.length - 1 && p.items[k]?.title.trim()) {
        addItem(i);
        setTimeout(() => form.querySelector(`tr[data-item-row="${k + 1}"] input`)?.focus(), 30);
        return;
      }
    }
    const next = fields[idx + 1];
    if (next) { next.focus(); if (next.select && next.tagName === "INPUT") next.select(); }
    else form.querySelector('button[type="submit"]')?.focus();
  }

  return (
    <Layout wide>
      <form ref={formRef} onSubmit={submit} onKeyDown={onFormKeyDown} className="compact flex flex-col gap-2 lg:h-[calc(100vh-5.5rem)]">
        <details className="card px-3 py-2" data-no-enter-nav>
          <summary className="cursor-pointer text-sm font-bold text-navy">اسکن و پیوست رسید</summary>
          <fieldset className="mt-2 space-y-2" disabled={receiptUploading || saving}>
            <Seg name="نوع پیوست رسید" value={receiptMode} onChange={setReceiptMode}
              options={[["shared", "یک رسید برای همهٔ گیرنده‌ها"], ["separate", "یک رسید برای هر گیرنده"]]} />
            {receiptMode === "shared" ? (
              <FileUploadField key="shared-receipt" label="فایل اسکن فاکتور" value={sharedReceipt}
                onChange={setSharedReceipt} onBusyChange={setReceiptUploading} />
            ) : (
              <FileUploadField key={p._k} label={`فایل اسکن ${p.receiverName || "گیرندهٔ فعلی"}`} value={p.carrierReceiptUrl}
                onChange={(url) => setParcels((rows) => rows.map((row) => row._k === p._k ? { ...row, carrierReceiptUrl: url } : row))}
                onBusyChange={setReceiptUploading} />
            )}
          </fieldset>
        </details>
        {/* سربرگ: عنوان + هشدارها */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-navy"><FilePlus2 size={17} /></div>
          <h1 className="text-lg font-extrabold text-navy">{editId ? `ویرایش فاکتور ${invoiceNumber}` : "ثبت فاکتور جدید"}</h1>
          <span className="text-[11px] text-ink-soft">ثبت‌کننده: {user?.name}</span>
          <span className="rounded-lg bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-navy tabular-nums">{formatIsoDate(todayIso())}</span>
          {exactMatch && (
            <span className="flex items-center gap-2 rounded-lg bg-gold-soft px-2.5 py-1 text-[11px] font-bold text-gold-dark">
              <Pencil size={12} /> فاکتور {exactMatch.invoiceNumber} از قبل هست ({exactMatch.senderName} • {exactMatch.receivers} گیرنده)
              <button type="button" onClick={() => loadInvoice(exactMatch.id)} disabled={loadingInv} className="rounded-md bg-navy px-2 py-0.5 text-white disabled:opacity-60">{loadingInv ? "..." : "ویرایش همین فاکتور"}</button>
            </span>
          )}
          {editId && (
            <span className="flex items-center gap-2 rounded-lg bg-teal-soft px-2.5 py-1 text-[11px] font-bold text-navy">
              <Pencil size={12} className="text-teal" /> در حال ویرایش فاکتور موجود
              <button type="button" onClick={leaveEdit} className="inline-flex items-center gap-0.5 rounded-md border border-line-strong bg-white px-2 py-0.5"><X size={11} /> خروج</button>
            </span>
          )}
          <Link to="/shipments" className="btn-ghost ms-auto h-8 border border-line-strong px-2.5 text-xs"><ListChecks size={14} /> لیست فاکتورها</Link>
        </div>

        {/* اطلاعات فاکتور و فرستنده: یک ردیف فشرده */}
        <div className="card p-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.35fr_1fr_.9fr_1fr_1.15fr_.8fr] [&>div]:min-w-0 [&_label]:whitespace-nowrap">
            <Field label="شرکت (طرف قرارداد) *">
              {selectedCompany?.hasCustomer===false&&<p role="status" className="text-xs text-amber-800">برای این شرکت مشتری یکتا پیدا نشد. اطلاعات پایه را بررسی کنید.</p>}
              <PartnerSearch partners={lk.partners} selected={partnerCompanyId} pick={pickPartner}/>
            </Field>
            <Field label="شماره فاکتور" hint={editId || numberTouched ? undefined : "خودکار، ادامه‌ی شماره‌ی قبلی؛ برای تغییر، روی آن تایپ کنید."}>
              <input className="input" dir="ltr" list="inv-numbers" value={invoiceNumber} onChange={(e) => { setInvoiceNumber(e.target.value); setNumberTouched(true); }} placeholder="خودکار" autoComplete="off" />
              <datalist id="inv-numbers">{matches.map((m) => <option key={m.id} value={m.invoiceNumber}>{m.senderName} • {m.receivers} گیرنده</option>)}</datalist>
            </Field>
            {/* ماشین: یک‌بار برای کل فاکتور (نوع، پلاک، ساعت خروج) در همان خط بالا */}
            <Field label="نوع ماشین">
              <select className="input" value={parcels[0]?.vehicleType || ""} onChange={(e) => setVehicle({ vehicleType: e.target.value })}>
                <option value="">—</option>
                {[["NISSAN", "نیسان"], ["KHAVAR", "خاور"], ["TAK", "تک"], ["TEN_WHEEL", "ده‌چرخ"], ["TRAILER", "تریلی"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="پلاک ماشین"><input className="input" dir="ltr" placeholder="67ع661-55" value={pickup.plate ?? parcels[0]?.vehiclePlate ?? ""} onChange={e=>driverChange(pickup.driver,e.target.value,true)} /></Field>
            <Field label="نام راننده"><input className="input" placeholder="راننده ورودی" value={pickup.driver||""} list="drivers" onChange={e=>driverChange(e.target.value,pickup.plate)}/></Field>
            <Field label="ساعت خروج"><input className="input" dir="ltr" placeholder="15:10" value={parcels[0]?.checkoutTime || ""} onChange={(e) => setVehicle({ checkoutTime: e.target.value })} /></Field>
          </div>
        </div>

        <datalist id="drivers">{contracts.map(c=><option key={c.id} value={c.driver}>{c.site} · {c.plate}</option>)}</datalist>
        {pickup.driver&&<div className="flex flex-wrap items-center gap-2 text-xs text-teal">
          {contract ? <>{contract.site} · {contract.plate} · {contract.invoiceCount||0} فاکتور · {contract.receivers||0} گیرنده {isAdmin && <Link to="/pickup-contracts" target="_blank">ریز دستمزد ↗</Link>}</> : matchesDriver.length>1?"چند قرارداد با این نام وجود دارد، پلاک را وارد کنید.":"بدون قرارداد منطبق"}
          <input aria-label="محل بارگیری" className="input !w-44" placeholder="پاساژ / محل بارگیری" value={pickup.site||""} onChange={e=>setPickup({...pickup,site:e.target.value})}/>
        </div>}
          <div className="flex flex-wrap gap-2 pb-2">{[...new Set(parcels.map(x=>x.pickupSender?.trim()).filter(Boolean))].map(name=><button type="button" className="rounded-lg bg-accent-soft p-2" key={name} onClick={()=>setSel(parcels.findIndex(x=>x.pickupSender?.trim()===name))}>{name} · {parcels.filter(x=>x.pickupSender?.trim()===name).length} گیرنده</button>)}</div>

        {/* گیرنده‌ها: نوار تب‌مانند فشرده */}
        <div className="flex items-center gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5">
            {parcels.map((x, k) => (
              <button key={x._k} type="button" onClick={() => setSel(k)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${x.isReturnLoad ? (k===i?"border-amber-500 bg-amber-300 text-amber-950":"border-amber-300 bg-amber-100 text-amber-900") : k === i ? "border-navy bg-navy text-white" : "border-line-strong bg-white text-navy hover:bg-accent-soft"}`}>
                <span className={`flex h-4 w-4 items-center justify-center rounded text-[10px] ${k === i ? "bg-white/20" : "bg-accent-soft"}`}>{k + 1}</span>
                <span className="max-w-[110px] truncate">{x.receiverName || "گیرنده‌ی جدید"}</span>{x.isReturnLoad && <span className="text-[10px]">برگشتی</span>}
              </button>
            ))}
          </div>
          <button type="button" className="btn-ghost shrink-0 text-xs" onClick={()=>{addParcel();setParcels(l=>l.map((x,j)=>j===l.length-1?{...x,pickupSender:""}:x))}}>+ فرستنده جدید</button>
          <button type="button" onClick={addParcel} className="btn-accent h-8 shrink-0 px-2.5 text-xs"><Plus size={14} /> گیرنده</button>
          <button type="button" onClick={() => addReturnLoad(i)} className="btn-ghost h-8 shrink-0 border border-gold px-2 text-xs font-bold text-gold-dark" title="همه‌ی اطلاعات این گیرنده برای گیرنده‌ی بعدی کپی می‌شود و به‌عنوان بار برگشتی ثبت می‌شود"><Undo2 size={13} /> بار برگشتی</button>
          <button type="button" onClick={() => cloneParcel(i)} className="btn-ghost h-8 shrink-0 border border-line-strong px-2 text-xs" title="کپی گیرنده‌ی فعلی"><Copy size={13} /></button>
          {parcels.length > 1 && <button type="button" onClick={() => removeParcel(i)} className="btn-ghost h-8 shrink-0 border border-line-strong px-2 text-xs text-danger" title="حذف گیرنده‌ی فعلی"><Trash2 size={13} /></button>}
        </div>



        {/* ناحیه‌ی اصلی: مشخصات گیرنده (راست) + اقلام (چپ) - بدون اسکرول صفحه */}
        <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="card min-h-0 overflow-y-auto p-3">
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 xl:grid-cols-3">
              <Field label="فرستنده این گیرنده"><input className="input" list="pickup-senders" placeholder="پیش‌فرض شرکت" value={p.pickupSender||""} onChange={upd(i,"pickupSender")}/></Field>
              <datalist id="pickup-senders">{[...new Set(parcels.map(x=>x.pickupSender).filter(Boolean))].map(n=><option key={n}>{n}</option>)}</datalist>
              <Field label="موبایل گیرنده *" hint="اگر قبلاً ثبت شده باشد، نام خودکار می‌آید."><input className="input" dir="ltr" inputMode="tel" placeholder="09xxxxxxxxx" value={p.receiverPhone} onChange={(e) => onReceiverPhone(i, digitsOnly(e.target.value))} /></Field>
              <Field label="نام گیرنده *"><input className={p.isReturnLoad?"input !bg-amber-100 !border-amber-400 font-bold":"input"} value={p.receiverName} onChange={upd(i, "receiverName")} /></Field>
              <Field label="کد مشتری"><input className="input" dir="ltr" value={p.customerCode} onChange={upd(i, "customerCode")} /></Field>
              <Field label="تلفن"><input className="input" dir="ltr" value={p.receiverTel} inputMode="numeric" onChange={(e) => setP(i, { receiverTel: digitsOnly(e.target.value) })} /></Field>
              <Field label="شهر مقصد گیرنده" className="xl:col-span-2"><input className="input" list="inv-cities" value={p.receiverCity} onBlur={()=>suggestHub(i,p.receiverAddress)} onChange={e=>setP(i,{receiverCity:e.target.value,destinationHub:"",_hubAuto:false})} /></Field>
              <div className="col-span-full">
                <label className="label">آدرس گیرنده <span className="font-normal text-ink-soft">(اول استان، بعد شهر و خیابان)</span></label>
                <textarea rows={2} className="input" value={p.receiverAddress} onChange={upd(i, "receiverAddress")} onBlur={() => suggestHub(i, p.receiverAddress)} />
                <div data-no-enter-nav><AddressMapPicker onPick={(pt) => suggestHub(i, p.receiverAddress, pt)} /></div>
              </div>
              <Field label="تخلیه بار" hint={hub[p._k]?.busy ? "در حال بررسی مسیر شرکت و تخلیه بار…" : hub[p._k]?.text}><input className="input" value={p.destinationHub} onChange={(e) => setP(i, { destinationHub: e.target.value, unloadingWarehouseId:null,_hubAuto: false })} /></Field>

              {p.paymentMethod==="POSTPAID"&&<Field label="وصول پس‌کرایه"><select className="input" value={p.postCollector||""} onChange={upd(i,"postCollector")}><option value="">تعیین نشده</option><option value="OFFICE">مستقیم از گیرنده</option><option value="CARRIER">توسط باربری</option></select></Field>}
              <Field label="نوع کرایه"><Seg name="نوع کرایه" value={p.paymentMethod} onChange={(v) => setP(i, { paymentMethod: v })} options={[["PREPAID", "پیش‌کرایه"], ["POSTPAID", "پس‌کرایه"]]} /></Field>
              <Field label="محل تحویل"><Seg name="محل تحویل" value={p.deliveryMethod} onChange={(v) => {setP(i, { deliveryMethod: v });suggestHub(i,p.receiverAddress,null,v)}} options={[["AT_TERMINAL", "در باربری"], ["AT_ADDRESS", "در محل"]]} /></Field>
              <Field label="نوع بیمه"><Seg name="بیمه" value={p.insuranceType} onChange={(v) => setP(i, { insuranceType: v })} options={[["NORMAL", "عادی"], ["GOLDEN", "طلایی"]]} /></Field>

              <Field label="تاریخ تحویل"><JalaliDateInput value={p.promisedDeliveryDate} onChange={(v) => setP(i, { promisedDeliveryDate: v })} /></Field>
              <Field label="توضیحات موعود"><textarea className="input" rows={2} value={p.promisedDeliveryNote || ""} onChange={upd(i,"promisedDeliveryNote")}/></Field>
              <Field label="توضیحات رسید" className="min-w-0"><textarea aria-label="توضیحات گیرنده" rows={2} className="input" value={p.notes} onChange={upd(i, "notes")} /></Field>
              {isAdmin && (
                <div className="col-span-full mt-1 rounded-xl border border-line-strong bg-bg/60 p-2.5">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-extrabold text-navy">
                    <input type="checkbox" className="h-3.5 w-3.5" checked={showCosts} onChange={(e) => setShowCosts(e.target.checked)} />
                    <Wallet size={14} /> هزینه‌های گیرنده {i+1} · {p.receiverName}
                    {!showCosts && <span className="font-normal text-ink-soft">(برای دیدن یا تغییر، تیک بزنید)</span>}
                  </label>
                  {showCosts && <>
                  {partnerCompanyId&&<p role="status" className="mt-1 text-xs text-ink-soft">
                    {provisional(p,i)?"مبلغ نمایش‌داده‌شده موقت است؛ هزینه اقلام مشخص حفظ شده. هنگام ثبت، اقلام ناقص را کامل کنید.":quote.error||prices[i]?.error||prices[i]?.review||(
                      prices[i]?.contract?"کرایه از نرخ ثبت‌شده شرکت محاسبه شد.":
                      !p.items.some(it=>it.title.trim())?"برای محاسبه کرایه، کالا را وارد کنید.":
                      p.items.some(it=>it.title.trim()&&Number(it.quantity)<=0)?"تعداد هر کالا را وارد کنید.":
                      !p.receiverCity?"شهر گیرنده را انتخاب کنید.":"نرخ فعال برای همه اقلام پیدا نشد. نام کالا، شهر، نوع کرایه و تاریخ نرخ را بررسی کنید.")}
                  </p>}
                  {p.id&&!prices[i]?.locked&&<button type="button" onClick={()=>setP(i,{_forceReprice:true,freightCost:"",vatCost:"",insuranceCost:"",extraFreightCost:""})} className="btn-ghost mt-1 text-xs text-teal"><RotateCcw size={13}/> محاسبه مجدد تعرفه برای همه اقلام</button>}
                  <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1.5 xl:grid-cols-4">
                    <Field label="کرایه · ریال" hint={prices[i]?.freightCost!=null?(prices[i].contract?"قراردادی ":"")+(prices[i].increase?"با افزایش "+prices[i].increase+"٪ ":"")+fmt(prices[i].freightCost):""}><MoneyInput className="input" disabled={!p.id&&prices[i]?.contract} value={priced(p,i).freightCost??""} onChange={upd(i, "freightCost")} /></Field>
                    <Field label="اضافه کرایه (+) · ریال"><MoneyInput className="input" value={priced(p,i).extraFreightCost??""} onChange={upd(i, "extraFreightCost")} /></Field>
                    <Field label="تخفیفات (−) · ریال"><MoneyInput className="input" value={p.discount} onChange={upd(i, "discount")} /></Field>
                    <Field label="ارزش افزوده (+) · ریال"><MoneyInput className="input" value={priced(p,i).vatCost??""} onChange={upd(i, "vatCost")} /></Field>
                    <Field label="هزینه بیمه (+) · ریال" hint={p.insuranceCost === "" ? `خودکار: ${fmt(insuranceOfP(priced(p,i)))}` : "مقدار دستی"}><MoneyInput className="input" disabled={!p.id&&prices[i]?.insuranceCost!==""&&prices[i]?.insuranceCost!=null&&p.insuranceCost===""} value={priced(p,i).insuranceCost??""} onChange={upd(i, "insuranceCost")} /></Field>
                    <Field label="اضافه خارج از شهر (+) · ریال"><MoneyInput className="input" value={p.outOfCityExtraFreightCost} onChange={upd(i, "outOfCityExtraFreightCost")} /></Field>
                    <Field label="کرایه بارگیری (+) · ریال"><MoneyInput className="input" value={p.loadingCost} onChange={upd(i, "loadingCost")} /></Field>
                    <Field label="کرایه شهری (+) · ریال"><MoneyInput className="input" value={p.declaredCityCost} onChange={upd(i, "declaredCityCost")} /></Field>
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-navy px-3 py-2 text-white">
                    <span className="text-xs font-bold">{provisional(p,i)?"جمع موقت اقلام مشخص":"جمع طلب این گیرنده"} (ریال)</span>
                    <b className="tabular-nums" dir="ltr">{fmt(totalDueOf(priced(p,i)))}</b>
                  </div></>}
                </div>
              )}
              <p className="col-span-full text-[11px] text-ink-soft">ماشین (نوع، پلاک، ساعت خروج) یک‌بار بالای فرم ثبت می‌شود. بیجک، باربری و ارسال از «انبار»؛ «رسیدن به مقصد»، «تحویل از گیرنده» و «خارج شهر» از «CRM / ERM».</p>
            </div>
          </div>

          {/* اقلام کالا */}
          <div className="card flex min-h-0 flex-col p-3">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-sm font-extrabold text-navy">اقلام کالا</span>
              <span className="text-[11px] text-ink-soft">{itemCount(p)} قلم</span>
              {isAdmin&&prices[i]?.missingTariffs?.length>0&&<span className="text-[11px] text-ink-soft" title={prices[i].missingTariffs.join("، ")}>تعرفه برخی اقلام در انتظار تکمیل است</span>}

              <button type="button" onClick={() => addItem(i)} className="btn-ghost me-0 ms-auto h-7 border border-line-strong px-2 text-[11px]"><Plus size={13} /> افزودن قلم</button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-line-strong">
              <table className="w-full min-w-[560px] text-xs">
                <thead className="sticky top-0 bg-bg text-[11px] text-ink-soft">
                  <tr>{["", "نام کالا", "کد کالا", "ش حواله", "تعداد", "ارزش کالا", ...(isAdmin?["کرایه ردیف (ریال)"]:[])].map((h, k) => <th key={k} className="px-1.5 py-1.5 text-right font-bold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {p.items.map((it, k) => (
                    <tr key={k} data-item-row={k} className="border-t border-line-strong">
                      <td className="px-1 py-1"><button type="button" onClick={() => removeItem(i, k)} className="rounded-md p-1 text-danger hover:bg-danger-soft"><Trash2 size={13} /></button></td>
                      <td className="min-w-[150px] px-1 py-1"><input className="input" list="inv-goods" value={it.title} onChange={(e) => setItem(i, k, { title: e.target.value })} />
                      </td>
                      <td className="w-24 px-1 py-1"><input className="input" dir="ltr" inputMode="numeric" placeholder="10101" value={it.productCode} onChange={(e) => setItem(i, k, { productCode: digitsOnly(e.target.value) })} /></td>
                      <td className="px-1 py-1"><input className="input" dir="ltr" value={it.receiptNumber} onChange={(e) => setItem(i, k, { receiptNumber: e.target.value })} /></td>
                      <td className="w-16 px-1 py-1"><input className="input" dir="ltr" inputMode="numeric" aria-label="تعداد کالا" value={invoiceQuantity(it.quantity)} onFocus={e => e.target.select()} onChange={(e) => setItem(i, k, { quantity: e.target.value })} /></td>
                      <td className="px-1 py-1"><MoneyInput className="input" value={it.goodsValue} onChange={(e) => setItem(i, k, { goodsValue: e.target.value })} /></td>
                      {isAdmin&&<td className="px-2 text-center font-bold text-navy">{it.title.trim()?((v)=>v==null?"تعرفه ندارد":fmt(v))(prices[i]?.lineFares?.[p.items.slice(0,k).filter(x=>x.title.trim()).length]):"—"}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <Field label="مجموع ارزش کالا (اختیاری) · ریال" className="w-52"><MoneyInput className="input" value={p.goodsValue} onChange={upd(i, "goodsValue")} /></Field>
              <p className="pb-1.5 text-[11px] text-ink-soft">خالی بماند، از جمع اقلام حساب می‌شود: <b className="text-navy">{fmt(goodsValueOf(p))} ریال</b></p>
            </div>
          </div>
        </div>

        <datalist id="inv-cities">{lk.cities.map((c) => <option key={c} value={c} />)}</datalist>
        <datalist id="inv-goods">{lk.goods.map((g) => <option key={g.name} value={g.name}>{g.category || ""}</option>)}</datalist>
        <datalist id="inv-carriers">{lk.carriers.map((c) => <option key={c} value={c} />)}</datalist>

        {/* نوار پایین: خلاصه + خطا + دکمه‌ها */}
        <div className="card flex flex-wrap items-center gap-3 bg-teal-soft p-2">
          <span className="text-xs font-bold text-navy">{totals.receivers} گیرنده • {totals.items} قلم • جمع ارزش کالا: <span className="text-teal">{fmt(totals.goods)} ریال</span></span>
          {error && <span className="flex items-center gap-1 rounded-lg bg-danger-soft px-2 py-1 text-xs text-danger"><AlertTriangle size={13} /> {error}</span>}
          <span className="me-auto text-[11px] text-ink-soft">هزینه‌ها را از «مالی ← هزینه‌های فاکتور» هم می‌شود تغییر داد.</span>
          <button type="button" onClick={() => { clearDraft(draftKey); navigate(-1); }} className="btn-ghost h-8 border border-line-strong px-3 text-xs" title="انصراف و دور ریختن پیش‌نویس">انصراف</button>
          <button type="submit" disabled={saving || receiptUploading} className="btn-primary inline-flex h-8 items-center gap-1.5 px-4 text-xs">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {editId ? "ذخیره‌ی تغییرات" : "ثبت فاکتور"}
          </button>
        </div>
      </form>
    </Layout>
  );
}


function PartnerSearch({partners,selected,pick}){
  const [query,setQuery]=useState(null);
  const current=partners.find(p=>String(p.id)===String(selected));
  const norm=s=>s.replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/\s/g,"");
  const matches=partners.filter(p=>norm(p.name).includes(norm(query||"")));
  return <div className="relative" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setQuery(null)}}>
    <input className="input" placeholder="جستجوی شرکت" value={query??current?.name??""} onFocus={e=>e.target.select()}
      onClick={()=>{if(query===null)setQuery("")}} onChange={e=>setQuery(e.target.value)}
      onKeyDown={e=>{if(e.key==="Escape")setQuery(null);if(e.key==="Enter"&&query!==null){e.preventDefault();if(matches.length===1){pick(String(matches[0].id));setQuery(null)}}}}/>
    {query!==null&&<div className="absolute z-50 top-full right-0 max-h-60 overflow-auto rounded-xl bg-white shadow-xl border w-full min-w-56">
      {matches.map(p=><button type="button" className="block p-2 w-full text-right hover:bg-accent-soft" key={p.id} onClick={()=>{pick(String(p.id));setQuery(null)}}>{p.name}</button>)}
      {!matches.length&&<p className="p-2">شرکتی پیدا نشد</p>}
    </div>}
  </div>
}
