import { useRef, useState } from "react";
import NeshanMap from "react-neshan-map-leaflet";
import { MapPin, Search, Loader2 } from "lucide-react";
import api from "../api/axios";

// نقشه‌ی کوچیک زیر فیلد آدرس - جایگزین قابل‌اطمینان‌تر برای نوشتن آدرس:
// کاربر یا روی نقشه کلیک می‌کند، یا داخل باکس سرچ بالای نقشه آدرس را
// تایپ می‌کند (که نقشه خودش می‌رود روی همان نقطه) - در هر دو حالت، یک
// مارکر جابه‌جا می‌شود و مختصات دقیق (lat, lng) همان نقطه به بیرون
// (onPick) داده می‌شود. چون این مختصات مستقیماً از خودِ نقشه می‌آید، دیگر
// نیازی به geocode کردن متن آدرس نیست و هیچ ابهامی (مثل داستان «یاسوج» /
// «خراسان رضوی») در آن راه ندارد.
//
// نیازمندی‌ها (باید جداگانه فراهم شوند - این کامپوننت خودش هیچ‌کدام را
// چک/فعال نمی‌کند):
//   1. یک کلید API از نوع «وب» (نه کلید سرویسی سمت سرور) از
//      platform.neshan.org، محدود به دامنه‌ی سایت (barnoexpress.ir).
//   2. فعال بودن یکی از سرویس‌های «نمایش نقشه - وب» روی همان کلید وب.
//   3. نصب پکیج: npm install react-neshan-map-leaflet (در client/)
//   4. گذاشتن کلید در client/.env به‌صورت: VITE_NESHAN_WEB_KEY=...
//   5. باکس سرچ از یک endpoint سمت سرور (GET /warehouses/geocode-search)
//      استفاده می‌کند که با همان کلید سرویسی نشان (NESHAN_API_KEY در
//      server/.env) کار می‌کند - یعنی نیازی به سرویس «جستجو» روی کلید وب
//      نیست، همون کلید Geocoding Plus فعلی کافیه.
//
// اگر VITE_NESHAN_WEB_KEY تنظیم نشده باشد، این کامپوننت چیزی رندر نمی‌کند
// (نه کرش می‌کند، نه بخش دیگری از فرم را خراب می‌کند).

const NESHAN_WEB_KEY = import.meta.env.VITE_NESHAN_WEB_KEY;
const IRAN_CENTER = [32.4279, 53.688];
const SEARCH_DEBOUNCE_MS = 500;

/**
 * @param {number|null} initialLat
 * @param {number|null} initialLng
 * @param {(point: {lat:number, lng:number}) => void} onPick
 */
export default function AddressMapPicker({ initialLat, initialLng, onPick }) {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState(
    initialLat != null && initialLng != null ? { lat: initialLat, lng: initialLng } : null
  );
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const markerRef = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const debounceRef = useRef(null);

  if (!NESHAN_WEB_KEY) return null;

  function placeMarker(lat, lng) {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    const latlng = [lat, lng];
    if (markerRef.current) {
      markerRef.current.setLatLng(latlng);
    } else {
      markerRef.current = L.marker(latlng).addTo(map);
    }
    map.setView(latlng, 15);
  }

  function handleInit(L, map) {
    leafletRef.current = L;
    mapRef.current = map;
    if (point) markerRef.current = L.marker([point.lat, point.lng]).addTo(map);

    map.on("click", (e) => {
      const { lat, lng } = e.latlng;
      placeMarker(lat, lng);
      const picked = { lat, lng };
      setPoint(picked);
      setSearchError("");
      onPick(picked);
    });
  }

  function handleSearchChange(e) {
    const text = e.target.value;
    setSearchText(text);
    setSearchError("");
    clearTimeout(debounceRef.current);
    if (text.trim().length < 3) return;
    debounceRef.current = setTimeout(() => runSearch(text.trim()), SEARCH_DEBOUNCE_MS);
  }

  async function runSearch(text) {
    setSearching(true);
    setSearchError("");
    try {
      const { data } = await api.get("/warehouses/geocode-search", { params: { text } });
      if (!data.point) {
        setSearchError("چیزی برای این عبارت پیدا نشد - می‌توانید مستقیم روی نقشه کلیک کنید.");
        return;
      }
      placeMarker(data.point.lat, data.point.lng);
      const picked = { lat: data.point.lat, lng: data.point.lng };
      setPoint(picked);
      onPick(picked);
    } catch {
      setSearchError("جستجو با خطا مواجه شد.");
    } finally {
      setSearching(false);
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    clearTimeout(debounceRef.current);
    if (searchText.trim().length >= 2) runSearch(searchText.trim());
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-xs text-teal flex items-center gap-1 hover:underline"
      >
        <MapPin size={14} />
        {open ? "بستن نقشه" : "انتخاب دقیق موقعیت از روی نقشه"}
      </button>

      {open && (
        <div className="mt-2">
          <form onSubmit={handleSearchSubmit} className="relative mb-2">
            <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              className="input pr-9 text-sm"
              placeholder="جستجوی آدرس یا نام محل روی نقشه..."
              value={searchText}
              onChange={handleSearchChange}
            />
            {searching && (
              <Loader2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft animate-spin" />
            )}
          </form>
          {searchError && <p className="text-danger text-xs mb-2">{searchError}</p>}

          <div className="rounded-xl overflow-hidden border border-line" style={{ height: 240 }}>
            <NeshanMap
              options={{
                key: NESHAN_WEB_KEY,
                maptype: "standard-day",
                poi: true,
                traffic: false,
                center: point ? [point.lat, point.lng] : IRAN_CENTER,
                zoom: point ? 14 : 5,
              }}
              onInit={handleInit}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>
      )}

      {point && (
        <p className="text-xs text-ink-soft mt-1 font-mono">
          مختصات انتخاب‌شده: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
        </p>
      )}
    </div>
  );
}
