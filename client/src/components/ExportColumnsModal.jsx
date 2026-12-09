import { useEffect, useState } from "react";
import { X, Download, CheckSquare, Square } from "lucide-react";
import api from "../api/axios";

const STORAGE_KEY = "invoiceExportColumns:v2";

export function loadSavedColumnKeys() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
    const previous = JSON.parse(localStorage.getItem("invoiceExportColumns") || "null");
    return Array.isArray(previous) ? [...previous, "productCode", "promisedDeliveryDate"] : null;
  } catch {
    return null;
  }
}

export default function ExportColumnsModal({ onClose, onExport, exporting }) {
  const [columns, setColumns] = useState([]);
  const [selected, setSelected] = useState(() => new Set(loadSavedColumnKeys() || []));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/invoices/export/columns").then(({ data }) => {
      setColumns(data.columns);
      setSelected((prev) => new Set(data.columns.map((c) => c.key).filter((key) => !prev.size || prev.has(key))));
      setLoading(false);
    });
  }, []);

  function toggle(key) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => (prev.size === columns.length ? new Set() : new Set(columns.map((c) => c.key))));
  }

  function handleExportClick() {
    const keys = Array.from(selected);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
    onExport(keys);
  }

  return (
    <div className="fixed inset-0 bg-navy/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="card w-full max-w-lg max-h-[85vh] flex flex-col p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-extrabold text-navy text-lg">انتخاب ستون‌های خروجی اکسل</h2>
          <button onClick={onClose} className="text-ink-soft hover:text-danger"><X size={18} /></button>
        </div>

        {loading ? (
          <p className="text-ink-soft text-sm">در حال بارگذاری...</p>
        ) : (
          <>
            <button onClick={toggleAll} className="flex items-center gap-2 text-sm text-teal font-semibold mb-3">
              {selected.size === columns.length ? <CheckSquare size={16} /> : <Square size={16} />}
              انتخاب همه / حذف همه
            </button>
            <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              {columns.map((c) => (
                <label key={c.key} className="flex items-center gap-2 text-sm rounded-lg px-2 py-1.5 hover:bg-bg cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-teal"
                    checked={selected.has(c.key)}
                    onChange={() => toggle(c.key)}
                  />
                  {c.header}
                </label>
              ))}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-line">
          <button onClick={onClose} className="btn-ghost border border-line">انصراف</button>
          <button
            onClick={handleExportClick}
            disabled={exporting || selected.size === 0}
            className="btn-primary"
          >
            <Download size={16} /> {exporting ? "در حال آماده‌سازی..." : "دریافت فایل اکسل"}
          </button>
        </div>
      </div>
    </div>
  );
}
