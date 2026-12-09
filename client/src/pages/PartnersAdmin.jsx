import { useEffect, useState, useCallback, useMemo } from "react";
import { Building2, Plus, RefreshCw, Copy, Check, Code2, Trash2, Search, ChevronRight, ChevronLeft, Pencil, X, Settings2 } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import PartnerFeaturesModal from "../components/PartnerFeaturesModal";

const PAGE_SIZE = 10;

export default function PartnersAdmin() {
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [showDocs, setShowDocs] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [featuresPartner, setFeaturesPartner] = useState(null); // تنظیمات ویژه‌ی یک شرکت
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    const { data } = await api.get("/admin/partners");
    setPartners(data.partners);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["partners"], () => load({ silent: true }));

  async function handleCreate(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await api.post("/admin/partners", { name, contactPhone: phone });
      setName("");
      setPhone("");
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "ثبت شرکت ناموفق بود.");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditName(p.name || "");
    setEditPhone(p.contactPhone || "");
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function handleSaveEdit(id) {
    if (!editName.trim()) {
      alert("نام شرکت نمی‌تواند خالی باشد.");
      return;
    }
    setSavingEdit(true);
    try {
      await api.patch(`/admin/partners/${id}`, { name: editName, contactPhone: editPhone });
      setEditingId(null);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "ویرایش شرکت ناموفق بود.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRegenerate(id) {
    if (!window.confirm("کلید فعلی غیرفعال شده و کلید جدید صادر می‌شود. ادامه می‌دهید؟")) return;
    await api.post(`/admin/partners/${id}/regenerate-key`);
    await load();
  }

  async function handleToggle(id, isActive) {
    await api.patch(`/admin/partners/${id}/active`, { isActive: !isActive });
    await load();
  }

  async function handleDelete(id, name) {
    if (!window.confirm(`شرکت «${name}» برای همیشه حذف شود؟ این عمل قابل بازگشت نیست.`)) return;
    try {
      await api.delete(`/admin/partners/${id}`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "حذف شرکت ناموفق بود.");
    }
  }

  function copyKey(id, key) {
    navigator.clipboard.writeText(key);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return partners;
    return partners.filter((p) => p.name.toLowerCase().includes(q) || (p.contactPhone || "").includes(q));
  }, [partners, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filteredPartners.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pagedPartners = useMemo(
    () => filteredPartners.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE),
    [filteredPartners, pageSafe]
  );

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <Building2 size={20} />
        </div>
        <h1 className="text-2xl font-extrabold text-navy">شرکت‌های طرف قرارداد</h1>
      </div>

      <form onSubmit={handleCreate} className="card p-5 mb-6 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="label">نام شرکت</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: بازرگانی البرز" />
        </div>
        <div className="flex-1 min-w-[160px]">
          <label className="label">شماره تماس (اختیاری)</label>
          <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <button type="submit" disabled={creating} className="btn-primary">
          <Plus size={16} /> افزودن شرکت و صدور کلید API
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative max-w-sm flex-1 min-w-[220px]">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجوی نام یا شماره شرکت..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span className="text-xs text-ink-soft whitespace-nowrap">
          {filteredPartners.length} شرکت{search ? " (فیلترشده)" : ""} از {partners.length}
        </span>
      </div>

      <div className="card overflow-hidden mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-modern">
            <thead>
              <tr>
                <th className="text-right px-4 py-3">نام شرکت</th>
                <th className="text-right px-4 py-3">شماره تماس</th>
                <th className="text-right px-4 py-3">وضعیت</th>
                <th className="text-right px-4 py-3">تعداد فاکتور</th>
                <th className="text-right px-4 py-3">کلید API</th>
                <th className="text-right px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {pagedPartners.map((p) => (
                <tr key={p.id}>
                  {editingId === p.id ? (
                    <>
                      <td className="px-4 py-3">
                        <input className="input !py-1.5 min-w-[160px]" value={editName} onChange={(e) => setEditName(e.target.value)} />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          className="input !py-1.5 min-w-[140px]"
                          dir="ltr"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="مثلاً 09120000000"
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-3 font-bold text-navy whitespace-nowrap">{p.name} <span className="text-[11px] font-normal text-ink-soft" title="شناسه‌ی شرکت (برای PAKSHOMA_PARTNER_IDS)">#{p.id}</span></td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-soft" dir="ltr" style={{ textAlign: "right" }}>
                        {p.contactPhone || "—"}
                      </td>
                    </>
                  )}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`badge ${p.isActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                      {p.isActive ? "فعال" : "غیرفعال"}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap money-amount text-ink-soft">{p._count.invoices}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => copyKey(p.id, p.apiKey)}
                      className="flex items-center gap-2 rounded-lg bg-bg px-3 py-1.5 text-xs font-mono text-ink-soft hover:bg-accent-soft transition-colors"
                    >
                      {p.apiKey}
                      {copiedId === p.id ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    </button>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-3 justify-end">
                      {editingId === p.id ? (
                        <>
                          <button
                            onClick={() => handleSaveEdit(p.id)}
                            disabled={savingEdit}
                            className="text-success hover:opacity-80"
                            title="ذخیره"
                          >
                            <Check size={16} />
                          </button>
                          <button onClick={cancelEdit} className="text-ink-soft hover:text-danger" title="انصراف">
                            <X size={16} />
                          </button>
                        </>
                      ) : (
                        <button onClick={() => startEdit(p)} className="text-ink-soft hover:text-navy" title="ویرایش نام و شماره">
                          <Pencil size={15} />
                        </button>
                      )}
                      <button onClick={() => setFeaturesPartner(p)} className="text-ink-soft hover:text-navy" title="تنظیمات ویژه: API برچسب بیجک، کد تحویل، شماره حواله">
                        <Settings2 size={15} />
                      </button>
                      <button onClick={() => handleRegenerate(p.id)} className="text-ink-soft hover:text-navy" title="صدور مجدد کلید">
                        <RefreshCw size={15} />
                      </button>
                      <button
                        onClick={() => handleToggle(p.id, p.isActive)}
                        className={`text-xs font-semibold whitespace-nowrap ${p.isActive ? "text-danger" : "text-success"}`}
                      >
                        {p.isActive ? "غیرفعال کردن" : "فعال کردن"}
                      </button>
                      <button onClick={() => handleDelete(p.id, p.name)} className="text-ink-soft hover:text-danger" title="حذف شرکت">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && pagedPartners.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-soft">
                    {search ? "شرکتی با این نام پیدا نشد." : "هنوز هیچ شرکتی ثبت نشده است."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <p className="text-center text-ink-soft py-6 text-sm">در حال بارگذاری...</p>}

        {!loading && filteredPartners.length > 0 && totalPages > 1 && (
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

      <button onClick={() => setShowDocs((v) => !v)} className="btn-ghost border border-line mb-4">
        <Code2 size={16} /> {showDocs ? "بستن راهنمای API" : "نمایش راهنمای اتصال API"}
      </button>

      <div className="card p-4 mb-4 flex items-center justify-between gap-3 bg-teal-soft border-teal/20">
        <p className="text-sm text-navy">
          برای اینکه این شرکت بتواند وارد پنل شود و فاکتورها/رسیدها/تیکت‌های خودش را ببیند، از بخش
          «کاربران و کارمندان» یک حساب با نقش «شرکت همکار» برایش بسازید و همین شرکت را انتخاب کنید.
        </p>
        <a href="/employees" className="btn-ghost border border-line text-xs shrink-0">
          مدیریت کاربران
        </a>
      </div>

      {showDocs && (
        <div className="card p-6 text-sm space-y-4">
          <p className="text-ink-soft">
            هر شرکت با کلید API خودش می‌تواند یک فاکتور - با یک یا چند گیرنده - مستقیماً در سامانه ثبت کند تا
            نیازی به وارد کردن دستی اطلاعات نباشد. کافیست یک درخواست POST به آدرس زیر بزنید:
          </p>
          <pre className="bg-navy text-white/90 rounded-xl p-4 overflow-x-auto text-xs font-mono" dir="ltr">
{`POST /api/partner/shipments
Headers:
  Content-Type: application/json
  X-API-Key: <کلید API شرکت شما>

Body (JSON) - یک فاکتور با چند گیرنده:
{
  "invoiceNumber": "INV-1050",
  "senderName": "علی محمدی",
  "senderPhone": "09120000000",
  "senderCity": "تهران",
  "receivers": [
    {
      "receiverName": "رضا احمدی",
      "receiverPhone": "09150000000",
      "receiverCity": "مشهد",
      "content": "پوشاک",
      "goodsQuantity": 3,
      "goodsValue": 4500000,
      "paymentMethod": "PREPAID",
      "freightCost": 1500000,
      "insuranceCost": 50000
    },
    {
      "receiverName": "سارا کریمی",
      "receiverPhone": "09150000001",
      "receiverCity": "مشهد",
      "content": "لوازم خانگی",
      "goodsQuantity": 1,
      "paymentMethod": "POSTPAID",
      "freightCost": 900000,
      "declaredCityCost": 80000
    }
  ],
  "notes": "شکستنی"
}
(paymentMethod: "PREPAID" پیش‌کرایه یا "POSTPAID" پس‌کرایه)
(اگر فقط یک گیرنده دارید، همان فیلدهای receiverName/receiverPhone/... را در سطح اصلی بدنه هم می‌توانید بفرستید - سازگار با نسخه قبلی)

Response:
{
  "invoiceId": 12,
  "invoiceNumber": "INV-1050",
  "parcels": [
    { "id": 34, "trackingCode": "CRG-XXXXXXXX", "receiverName": "رضا احمدی" },
    { "id": 35, "trackingCode": "CRG-YYYYYYYY", "receiverName": "سارا کریمی" }
  ],
  "message": "..."
}`}
          </pre>

          <p className="text-ink-soft pt-2">
            برای دریافت لیست همه محموله‌های ثبت‌شده همین شرکت (مثلاً برای همگام‌سازی وضعیت‌ها در سیستم شما)،
            یک درخواست GET با همان کلید API بزنید:
          </p>
          <pre className="bg-navy text-white/90 rounded-xl p-4 overflow-x-auto text-xs font-mono" dir="ltr">
{`GET /api/partner/shipments?page=1&pageSize=20
Headers:
  X-API-Key: <کلید API شرکت شما>

پارامترهای اختیاری (در query string):
  page            شماره صفحه (پیش‌فرض 1)
  pageSize        تعداد در هر صفحه (پیش‌فرض 20، حداکثر 100)
  search          جستجو در شماره فاکتور، نام فرستنده، نام گیرنده یا کد رهگیری
  approvalStatus  PENDING | APPROVED | REJECTED (پیش‌فرض فقط APPROVED)
  receiptStatus   PENDING | ISSUED

Response:
{
  "items": [
    {
      "id": 12,
      "invoiceNumber": "INV-1050",
      "senderName": "علی محمدی",
      "approvalStatus": "APPROVED",
      "orderStatusLabel": "در حال ارسال",
      "parcels": [
        {
          "id": 34,
          "trackingCode": "CRG-XXXXXXXX",
          "receiverName": "رضا احمدی",
          "isReturnLoad": false,
          "stage": 3,
          "stageLabel": "رسید به مقصد",
          "stageCount": 4,
          "content": "پوشاک",
          "items": [{ "title": "پوشاک", "quantity": 3 }],
          "goodsValue": 4500000
        }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20,
  "totalPages": 1
}`}
          </pre>
        </div>
      )}
      {featuresPartner && (
        <PartnerFeaturesModal
          partner={featuresPartner}
          onClose={() => setFeaturesPartner(null)}
          onSaved={() => load({ silent: true })}
        />
      )}
    </Layout>
  );
}
