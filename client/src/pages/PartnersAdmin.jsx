import { useEffect, useState, useCallback } from "react";
import { Building2, Plus, RefreshCw, Copy, Check, Code2 } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";

export default function PartnersAdmin() {
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [showDocs, setShowDocs] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await api.get("/admin/partners");
    setPartners(data.partners);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

  async function handleRegenerate(id) {
    if (!window.confirm("کلید فعلی غیرفعال شده و کلید جدید صادر می‌شود. ادامه می‌دهید؟")) return;
    await api.post(`/admin/partners/${id}/regenerate-key`);
    await load();
  }

  async function handleToggle(id, isActive) {
    await api.patch(`/admin/partners/${id}/active`, { isActive: !isActive });
    await load();
  }

  function copyKey(id, key) {
    navigator.clipboard.writeText(key);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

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

      <div className="card divide-y divide-line mb-6">
        {loading && <p className="p-5 text-ink-soft text-sm">در حال بارگذاری...</p>}
        {!loading && partners.length === 0 && (
          <p className="p-5 text-ink-soft text-sm">هنوز هیچ شرکتی ثبت نشده است.</p>
        )}
        {partners.map((p) => (
          <div key={p.id} className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-navy">{p.name}</p>
                <span className={`badge ${p.isActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                  {p.isActive ? "فعال" : "غیرفعال"}
                </span>
              </div>
              <p className="text-xs text-ink-soft mt-1">{p._count.shipments} محموله ثبت‌شده</p>
              <button
                onClick={() => copyKey(p.id, p.apiKey)}
                className="mt-2 flex items-center gap-2 rounded-lg bg-bg px-3 py-1.5 text-xs font-mono text-ink-soft"
              >
                {p.apiKey}
                {copiedId === p.id ? <Check size={13} className="text-success" /> : <Copy size={13} />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => handleRegenerate(p.id)} className="btn-ghost border border-line text-xs">
                <RefreshCw size={14} /> صدور مجدد کلید
              </button>
              <button
                onClick={() => handleToggle(p.id, p.isActive)}
                className={`btn-ghost border border-line text-xs ${p.isActive ? "text-danger" : "text-success"}`}
              >
                {p.isActive ? "غیرفعال کردن" : "فعال کردن"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <button onClick={() => setShowDocs((v) => !v)} className="btn-ghost border border-line mb-4">
        <Code2 size={16} /> {showDocs ? "بستن راهنمای API" : "نمایش راهنمای اتصال API"}
      </button>

      {showDocs && (
        <div className="card p-6 text-sm space-y-4">
          <p className="text-ink-soft">
            هر شرکت با کلید API خودش می‌تواند محموله را مستقیماً در سامانه ثبت کند تا نیازی به وارد کردن دستی
            اطلاعات نباشد. کافیست یک درخواست POST به آدرس زیر بزنید:
          </p>
          <pre className="bg-navy text-white/90 rounded-xl p-4 overflow-x-auto text-xs font-mono" dir="ltr">
{`POST /api/partner/shipments
Headers:
  Content-Type: application/json
  X-API-Key: <کلید API شرکت شما>

Body (JSON):
{
  "senderName": "علی محمدی",
  "senderPhone": "09120000000",
  "senderCity": "تهران",
  "receiverName": "رضا احمدی",
  "receiverPhone": "09150000000",
  "receiverCity": "مشهد",
  "cost": 1500000,
  "currency": "تومان",
  "estimatedDeliveryDate": "2026-08-20",
  "notes": "شکستنی"
}

Response:
{ "trackingCode": "CRG-XXXXXXXX", "id": 12, "message": "..." }`}
          </pre>
          <p className="text-ink-soft">
            اگر سامانه فعلی شرکت روی Visual FoxPro است، خود VFP به‌صورت پیش‌فرض کلاینت HTTP مدرن ندارد؛
            دو راه معمول برای اتصال وجود دارد:
          </p>
          <ul className="list-disc pr-5 space-y-1.5 text-ink-soft">
            <li>
              از داخل کد VFP با شیء COM به نام <code className="font-mono text-xs">MSXML2.ServerXMLHTTP</code> یک
              درخواست POST به همین آدرس ارسال کنید (چند خط کد VFP، بدون نیاز به نصب چیز اضافه).
            </li>
            <li>
              یا یک سرویس کوچک واسط (مثلاً یک اسکریپت Node.js) بنویسید که هر چند دقیقه یک‌بار رکوردهای جدید را از
              فایل/جدول VFP می‌خواند و به همین API ارسال می‌کند - مناسب وقتی نمی‌خواهید کد VFP را تغییر دهید.
            </li>
          </ul>
        </div>
      )}
    </Layout>
  );
}
