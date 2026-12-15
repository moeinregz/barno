import { useEffect, useState, useCallback, useMemo } from "react";
import { Warehouse, Search, RefreshCw, Check, X as XIcon, MapPin, ChevronRight, ChevronLeft } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import FoxproAutoRouteCard from "../components/FoxproAutoRouteCard";

const PAGE_SIZE = 25;

export default function WarehousesAdmin() {
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [province, setProvince] = useState("ALL");
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState(null);
  const [editingPersonId, setEditingPersonId] = useState(null);
  const [personValue, setPersonValue] = useState("");
  const [people, setPeople] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [editingCoordsId, setEditingCoordsId] = useState(null);
  const [editLat, setEditLat] = useState("");
  const [editLng, setEditLng] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [regeocodingId, setRegeocodingId] = useState(null);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/warehouses");
      setWarehouses(data.warehouses);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const provinces = useMemo(
    () => [...new Set(warehouses.map((w) => w.province))].sort((a, b) => a.localeCompare(b, "fa")),
    [warehouses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warehouses.filter((w) => {
      if (province !== "ALL" && w.province !== province) return false;
      if (!q) return true;
      return w.province.toLowerCase().includes(q) || w.city.toLowerCase().includes(q);
    });
  }, [warehouses, search, province]);

  // هر وقت فیلتر عوض شد، برگرد به صفحه‌ی اول - وگرنه ممکنه کاربر روی
  // صفحه‌ی ۵ باشه و بعد از فیلتر کردن، لیست خالی به نظر برسه.
  useEffect(() => {
    setPage(1);
  }, [search, province]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE),
    [filtered, pageSafe]
  );

  const missingCount = warehouses.filter((w) => w.lat == null || w.lng == null).length;

  function startEdit(w) {
    setEditingId(w.id);
    setEditValue(w.address || "");
    setError("");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditValue("");
  }

  // ویرایش دستی مختصات - برای شهرستان‌هایی که geocode خودکار (نشان) برایشان
  // جواب نداده. مقدار را از گوگل‌مپس (راست‌کلیک روی نقطه → کپی مختصات) کپی
  // کنید و اینجا با فرمت «عرض، طول» (lat, lng) وارد کنید.
  function startEditCoords(w) {
    setEditingCoordsId(w.id);
    setEditLat(w.lat != null ? String(w.lat) : "");
    setEditLng(w.lng != null ? String(w.lng) : "");
    setError("");
  }

  function cancelEditCoords() {
    setEditingCoordsId(null);
    setEditLat("");
    setEditLng("");
  }

  async function importPeople(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImporting(true);
    setError("");
    setImportResult(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const { data } = await api.post("/admin/base-tables/persons/import?assignWarehouses=1", form);
      setImportResult(data);
      await load();
    } catch (err) {
      setError(err.response?.data?.error || "ورود اشخاص و تطبیق انبارها انجام نشد.");
    } finally {
      setImporting(false);
    }
  }

  async function saveEditCoords(id) {
    const lat = Number(editLat);
    const lng = Number(editLng);
    if (!editLat.trim() || !editLng.trim() || Number.isNaN(lat) || Number.isNaN(lng)) {
      setError("مختصات نامعتبر است - عرض و طول جغرافیایی باید عدد باشند.");
      return;
    }
    setSavingId(id);
    setError("");
    try {
      const { data } = await api.patch(`/warehouses/${id}`, { lat, lng });
      setWarehouses((list) => list.map((w) => (w.id === id ? data.warehouse : w)));
      setEditingCoordsId(null);
    } catch (err) {
      setError(err.response?.data?.error || "ذخیره مختصات با خطا مواجه شد.");
    } finally {
      setSavingId(null);
    }
  }

  async function startPersonEdit(warehouse) {
    setError("");
    try {
      if (!people) {
        const { data } = await api.get("/admin/base-tables/person-options");
        setPeople(data.rows);
      }
      setPersonValue(warehouse.personId == null ? "" : String(warehouse.personId));
      setEditingPersonId(warehouse.id);
    } catch (err) {
      setError(err.response?.data?.error || "فهرست اشخاص بارگذاری نشد.");
    }
  }

  async function savePerson(id) {
    setSavingId(id);
    setError("");
    try {
      const { data } = await api.patch(`/warehouses/${id}`, { personId: personValue ? Number(personValue) : null });
      setWarehouses((list) => list.map((warehouse) => warehouse.id === id ? data.warehouse : warehouse));
      setEditingPersonId(null);
    } catch (err) {
      setError(err.response?.data?.error || "ذخیرهٔ شخص مرتبط انجام نشد.");
    } finally {
      setSavingId(null);
    }
  }

  async function saveEdit(id) {
    setSavingId(id);
    setError("");
    try {
      const { data } = await api.patch(`/warehouses/${id}`, { address: editValue });
      setWarehouses((list) => list.map((w) => (w.id === id ? data.warehouse : w)));
      setEditingId(null);
    } catch (err) {
      setError(err.response?.data?.error || "ذخیره آدرس با خطا مواجه شد.");
    } finally {
      setSavingId(null);
    }
  }

  async function regeocode(id) {
    setRegeocodingId(id);
    setError("");
    try {
      const { data } = await api.post(`/warehouses/${id}/regeocode`);
      setWarehouses((list) => list.map((w) => (w.id === id ? data.warehouse : w)));
    } catch (err) {
      setError(err.response?.data?.error || "geocode مجدد با خطا مواجه شد.");
    } finally {
      setRegeocodingId(null);
    }
  }

  return (
    <Layout wide>
      <div className="flex items-center gap-2 mb-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <Warehouse size={20} />
        </div>
        <h1 className="text-2xl font-extrabold text-navy">انبارهای تخلیه بار</h1>
      </div>
      <p className="text-sm text-ink-soft mb-4">
        این لیست همان شهرستان‌هایی است که بارنو در آن‌ها تخلیه بار دارد. مختصات هرکدام یک‌بار از
        روی نام شهرستان به‌دست آمده تا هنگام ثبت فاکتور، نزدیک‌ترین انبار به آدرس گیرنده خودکار
        پیشنهاد شود. آدرس دقیق هر ردیف را می‌توانید همینجا دستی اصلاح کنید.
      </p>

      <FoxproAutoRouteCard />

      {missingCount > 0 && (
        <div className="card p-4 mb-4 bg-accent-soft border-accent/30 text-sm text-navy">
          {missingCount} شهرستان هنوز مختصات ندارند (هنوز geocode نشده‌اند). روی «geocode مجدد» هرکدام
          کلیک کنید، یا اگر خودکار جواب نداد، روی خودِ ستون «مختصات» کلیک کنید و مقدار را دستی از
          گوگل‌مپس (راست‌کلیک روی نقطه‌ی مرکز شهر → کپی مختصات) وارد کنید.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative max-w-sm flex-1 min-w-[220px]">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجوی استان یا شهرستان..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="input w-auto min-w-[160px]"
          value={province}
          onChange={(e) => setProvince(e.target.value)}
        >
          <option value="ALL">همه استان‌ها</option>
          {provinces.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>

        <label className="btn-primary cursor-pointer">
          {importing ? "در حال تطبیق…" : "تطبیق اشخاص از اکسل"}
          <input type="file" className="sr-only" accept=".xlsx" disabled={importing} onChange={importPeople} />
        </label>
        <span className="text-xs text-ink-soft">
          {filtered.length} شهرستان{province !== "ALL" || search ? " (فیلترشده)" : ""} از {warehouses.length}
        </span>
      </div>

      {importResult && (
        <div className="card mb-4 p-3 text-sm" role="status">
          {importResult.created} شخص جدید، {importResult.warehouses.assigned} انبار تطبیق‌یافته،
          {" "}{importResult.warehouses.alreadyAssigned} انبار با شخص ثبت‌شده،
          {" "}{importResult.warehouses.ambiguous} نیازمند بررسی و {importResult.warehouses.unmatched} بدون تطبیق
          {importResult.warehouses.needsReview.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer">شهرستان‌های نیازمند بررسی</summary>
              <p>{importResult.warehouses.needsReview.join("، ")}</p>
            </details>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger mb-3">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm table-modern">
          <thead>
            <tr>
              <th>استان</th>
              <th>شهرستان</th>
              <th>نوع</th>
              <th>نام شخص</th>
              <th>آدرس دقیق</th>
              <th>مختصات</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-soft">در حال بارگذاری...</td></tr>
            )}
            {!loading && paged.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-soft">نتیجه‌ای پیدا نشد.</td></tr>
            )}
            {!loading && paged.map((w) => (
              <tr key={w.id}>
                <td className="px-3 py-2.5 whitespace-nowrap">{w.province}</td>
                <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-navy">{w.city}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className={`badge ${w.isMain ? "bg-teal-soft text-teal" : "bg-line text-ink-soft"}`}>
                    {w.isMain ? "اصلی" : "اقماری"}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {editingPersonId === w.id ? (
                    <div className="flex items-center gap-1">
                      <select className="input min-w-[145px]" aria-label="شخص مرتبط با انبار" value={personValue}
                        onChange={(event) => setPersonValue(event.target.value)} disabled={savingId === w.id}>
                        <option value="">بدون شخص مرتبط</option>
                        {people?.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                      </select>
                      <button type="button" className="btn-ghost" aria-label="ذخیره شخص مرتبط" disabled={savingId === w.id} onClick={() => savePerson(w.id)}><Check size={16} /></button>
                      <button type="button" className="btn-ghost" aria-label="لغو ویرایش شخص" disabled={savingId === w.id} onClick={() => setEditingPersonId(null)}><XIcon size={16} /></button>
                    </div>
                  ) : (
                    <button type="button" className="text-teal hover:underline" onClick={() => startPersonEdit(w)}>
                      {w.person?.name || "انتخاب شخص"}
                    </button>
                  )}
                </td>
                <td className="px-3 py-2.5 min-w-[260px]">
                  {editingId === w.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        autoFocus
                        className="input text-xs"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && saveEdit(w.id)}
                      />
                      <button onClick={() => saveEdit(w.id)} disabled={savingId === w.id} className="text-success shrink-0" title="ذخیره">
                        <Check size={16} />
                      </button>
                      <button onClick={cancelEdit} className="text-ink-soft shrink-0" title="انصراف">
                        <XIcon size={16} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => startEdit(w)}
                      className="text-right text-ink hover:text-navy w-full flex items-center gap-1.5"
                      title="ویرایش آدرس"
                    >
                      <MapPin size={13} className="text-ink-soft shrink-0" />
                      <span className={w.address ? "" : "text-ink-soft italic"}>
                        {w.address || "آدرسی ثبت نشده - کلیک کنید"}
                      </span>
                    </button>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-xs text-ink-soft font-mono">
                  {editingCoordsId === w.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        autoFocus
                        className="input text-xs w-24"
                        placeholder="عرض (lat)"
                        value={editLat}
                        onChange={(e) => setEditLat(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && saveEditCoords(w.id)}
                      />
                      <input
                        className="input text-xs w-24"
                        placeholder="طول (lng)"
                        value={editLng}
                        onChange={(e) => setEditLng(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && saveEditCoords(w.id)}
                      />
                      <button onClick={() => saveEditCoords(w.id)} disabled={savingId === w.id} className="text-success shrink-0" title="ذخیره">
                        <Check size={16} />
                      </button>
                      <button onClick={cancelEditCoords} className="text-ink-soft shrink-0" title="انصراف">
                        <XIcon size={16} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => startEditCoords(w)}
                      className="text-right hover:text-navy flex items-center gap-1"
                      title="ویرایش دستی مختصات (مثلاً از گوگل‌مپس کپی کنید)"
                    >
                      {w.lat != null && w.lng != null ? (
                        `${w.lat.toFixed(5)}, ${w.lng.toFixed(5)}`
                      ) : (
                        <span className="text-danger">بدون مختصات - کلیک کنید</span>
                      )}
                    </button>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <button
                    onClick={() => regeocode(w.id)}
                    disabled={regeocodingId === w.id}
                    className="btn-ghost border border-line text-xs"
                    title="دوباره از map.ir مختصات بگیر"
                  >
                    <RefreshCw size={13} className={regeocodingId === w.id ? "animate-spin" : ""} />
                    geocode مجدد
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && filtered.length > 0 && totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 py-4 border-t border-line">
            <button className="btn-ghost border border-line" disabled={pageSafe <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronRight size={16} /> قبلی
            </button>
            <span className="text-sm text-ink-soft px-2">صفحه {pageSafe} از {totalPages}</span>
            <button className="btn-ghost border border-line" disabled={pageSafe >= totalPages} onClick={() => setPage((p) => p + 1)}>
              بعدی <ChevronLeft size={16} />
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
