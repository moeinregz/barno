import api from "../api/axios";
import { useEffect,useState } from "react";
import { MapPinned, Search, Warehouse } from "lucide-react";
import Layout from "../components/Layout";
import AddressMapPicker from "../components/AddressMapPicker";
import { suggestNearestWarehouse } from "../nearestWarehouse";

export default function RouteFinder() {
  const [enabled,setEnabled]=useState(null);
  useEffect(()=>{api.get("/warehouses/routing-status").then(r=>setEnabled(r.data.enabled)).catch(()=>setEnabled(false))},[]);
  const [address, setAddress] = useState("");
  const [company,setCompany]=useState(""),[companies,setCompanies]=useState([]),[method,setMethod]=useState("AT_ADDRESS");
  useEffect(()=>{api.get("/work/companies").then(r=>setCompanies(r.data)).catch(()=>{})},[]);
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [searched, setSearched] = useState(false);

  useEffect(()=>{setSearched(false);setResult(null)},[city,address,company,method]);
  async function runSearch(point) {
    setLoading(true);
    setSearched(true);
    try {
      const r = await suggestNearestWarehouse(address, city, point,company,method);
      setResult(r);
    } finally {
      setLoading(false);
    }
  }

  if(!enabled)return <Layout><div className="card mx-auto max-w-xl p-6">{enabled===null?"در حال بررسی وضعیت مسیریاب…":"مسیریاب در دسترس نیست. مدیر می‌تواند از اطلاعات پایه، انبارهای تخلیه بار، پنل را فعال کند."}</div></Layout>;
  return (
    <Layout>
      <div className="max-w-xl mx-auto space-y-5">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <MapPinned size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-navy">مسیریاب</h1>
            <p className="text-xs text-ink-soft mt-0.5">مسیر اختصاصی شرکت، سپس انبار هم‌شهر و در آخر نزدیک‌ترین انبار بررسی می‌شود.</p>
          </div>
        </div>

        <div className="card p-5 space-y-3">
          <select className="input" value={company} onChange={e=>setCompany(e.target.value)}><option value="">مسیر عمومی</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select className="input" value={method} onChange={e=>setMethod(e.target.value)}><option value="AT_ADDRESS">تحویل در محل</option><option value="AT_TERMINAL">تحویل در باربری</option></select>
          <div>
            <label className="label">شهر مقصد (اختیاری - دقت نتیجه را بیشتر می‌کند)</label>
            <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="مثال: ری (شهری از استان تهران)" />
          </div>
          <div>
            <label className="label">آدرس کامل گیرنده</label>
            <textarea
              className="input min-h-[80px]"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="مثال: تهران، ری، خیابان شهید رجایی، کوچه ۱۲، پلاک ۴"
            />
            <p className="text-[11px] text-ink-soft mt-1 leading-5">
              اول نام <b>استان</b> (مثلاً تهران)، بعد <b>شهر</b> (مثلاً ری)، بعد خیابان و پلاک را بنویسید. استانی که اول آدرس باشد برای یافتن تخلیه بار از همان استان شروع می‌شود.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => runSearch(undefined)}
              disabled={loading || (!city.trim() && address.trim().length < 3)}
              className="btn-primary"
            >
              <Search size={16} /> {loading ? "در حال جستجو..." : "یافتن تخلیه بار"}
            </button>
            <AddressMapPicker onPick={(point) => runSearch(point)} />
          </div>
        </div>

        {searched && !loading && (
          <div className="card p-5">
            {result ? (
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal/10 text-teal shrink-0">
                  <Warehouse size={20} />
                </span>
                <div>
                  <p className="font-bold text-navy">{result.label}</p>
                  <p className="text-xs text-ink-soft mt-0.5">
                    {result.matchType==="COMPANY_RULE"?"تخلیه بار پیش‌فرض این شرکت برای شهر گیرنده":result.matchType === "EXACT_CITY"
                      ? "شهر مقصد دقیقاً همین انبار است"
                      : result.matchType === "PROVINCE_FALLBACK" || result.distanceKm == null
                        ? "آدرس دقیق پیدا نشد؛ انبار مرکزی همان استان پیشنهاد شد"
                        : `~${result.distanceKm} کیلومتر با این آدرس فاصله دارد`}
                    {result.matchedProvince && result.matchType !== "EXACT_CITY" ? ` · جستجو از استان ${result.matchedProvince} شروع شد` : ""}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-soft text-center">انباری برای این آدرس پیدا نشد.</p>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
