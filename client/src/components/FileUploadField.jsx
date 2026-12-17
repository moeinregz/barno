import { useState } from "react";
import { UploadCloud, X, FileText, Loader2 } from "lucide-react";
import api from "../api/axios";
import { fileUrl } from "../constants";

const MAX_FILE_MB = 5;

/**
 * @param {string} label
 * @param {string} value - stored URL path (e.g. "/uploads/xyz.jpg")
 * @param {(url:string|null)=>void} onChange
 * @param {boolean} [danger] - render with red accents (used for the issue photo)
 */
export default function FileUploadField({ label, value, onChange, danger = false, compact = false, endpoint = "/uploads", replaceable = false, onBusyChange }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function handleFile(e) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`حجم فایل نباید بیشتر از ${MAX_FILE_MB} مگابایت باشد.`);
      input.value = "";
      return;
    }
    setUploading(true);
    onBusyChange?.(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const { data } = await api.post(endpoint, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await onChange(data.url);
    } catch (err) {
      setError(err.response?.data?.error || "بارگذاری فایل ناموفق بود.");
    } finally {
      setUploading(false);
      onBusyChange?.(false);
      input.value = "";
    }
  }

  const isImage = value && /\.(jpg|jpeg|png|webp|gif)$/i.test(value);

  return (
    <div>
      {!compact && <label className={`label ${danger ? "text-danger" : ""}`}>{label}</label>}

      {(!value || replaceable) && (
        <label
          className={`flex items-center justify-center gap-2 rounded-lg border border-dashed cursor-pointer transition-colors ${compact ? "px-1.5 py-0.5 text-[11px]" : "px-4 py-5 text-sm"} ${
            danger ? "border-danger/40 text-danger hover:bg-danger/5" : "border-line text-ink-soft hover:bg-bg"
          }`}
        >
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />}
          {uploading ? "در حال بارگذاری..." : value ? "جایگزینی رسید" : compact ? label : "انتخاب فایل (عکس یا PDF - حداکثر ۵ مگابایت)"}
          <input type="file" aria-label={label} accept="image/*,application/pdf" className="hidden" onChange={handleFile} disabled={uploading} />
        </label>
      )}

      {value && (
        <div className={`flex items-center gap-2 rounded-lg border ${compact ? "px-1.5 py-0.5" : "px-3 py-2"} ${danger ? "border-danger/30 bg-danger/5" : "border-line bg-bg"}`}>
          {isImage ? (
            <a href={fileUrl(value)} target="_blank" rel="noreferrer" className="shrink-0">
              <img src={fileUrl(value)} alt={label} className={`${compact ? "h-5 w-5" : "h-12 w-12"} rounded-lg object-cover`} />
            </a>
          ) : (
            <FileText size={20} className="text-ink-soft shrink-0" />
          )}
          <a href={fileUrl(value)} target="_blank" rel="noreferrer" className="text-xs text-teal font-semibold flex-1 truncate">
            {compact ? "مشاهده رسید" : "مشاهده فایل بارگذاری‌شده"}
          </a>
          {!replaceable && <button type="button" onClick={() => onChange(null)} className="text-ink-soft hover:text-danger">
            <X size={16} />
          </button>}
        </div>
      )}

      {error && <p className="text-xs text-danger mt-1">{error}</p>}
    </div>
  );
}
