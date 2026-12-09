import { useEffect, useMemo, useRef, useState } from "react";
import { X, ChevronDown } from "lucide-react";

// انتخاب چند «استان» برای تیکت‌هایی که کارمند می‌بیند. خالی = همه‌ی استان‌ها.
// با کلیک روی کادر، فهرست استان‌ها باز می‌شود؛ می‌توان انتخاب کرد یا نام استان را جستجو کرد.
// هر گزینه به‌شکل «استان فارس» ذخیره می‌شود و یعنی همه‌ی شهرهای آن استان.
// (اگر برای کارمندی قبلاً شهر مشخصی ذخیره شده باشد، همان‌طور نمایش داده می‌شود و قابل حذف است.)
const norm = (s) =>
  String(s || "").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\s\u200c\-]+/g, "").toLowerCase();

const label = (o) => String(o).replace(/^\s*استان\s+/, "");

// گزینه‌های انتخاب‌نشده‌ی مطابق جستجو، به ترتیب الفبا.
export function filterOptions(options, query, chosen) {
  const nq = norm(query);
  const picked = new Set(chosen.map(norm));
  return options
    .filter((o) => !picked.has(norm(o)) && (!nq || norm(label(o)).includes(nq)))
    .sort((a, b) => label(a).localeCompare(label(b), "fa"));
}

export default function CityMultiSelect({ options = [], value = [], onChange, includeNoCity = false, onIncludeNoCityChange }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  const matches = useMemo(() => filterOptions(options, q, value), [options, q, value]);

  function add(opt) {
    const c = String(opt || "").replace(/\s+/g, " ").trim();
    if (!c || value.some((v) => norm(v) === norm(c))) return;
    onChange([...value, c]);
    setQ("");
  }

  return (
    <div className="space-y-2" ref={boxRef}>
      <div className="flex flex-wrap gap-1.5 min-h-[28px]">
        {value.length === 0 && <span className="text-xs text-ink-soft">همه‌ی استان‌ها (محدودیتی ندارد)</span>}
        {value.map((c) => (
          <span key={c} className="badge bg-accent-soft text-navy gap-1">
            {c}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== c))} className="hover:text-danger" title="حذف">
              <X size={12} />
            </button>
          </span>
        ))}
      </div>

      <div className="relative">
        <input
          className="input !pl-9"
          placeholder="یک استان انتخاب کنید یا جستجو کنید... (مثلاً فارس)"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (matches[0]) add(matches[0]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((v) => !v)}
          className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-soft hover:text-navy"
          aria-label="باز و بسته کردن فهرست استان‌ها"
        >
          <ChevronDown size={18} className={open ? "rotate-180 transition" : "transition"} />
        </button>

        {open && (
          <div className="absolute z-20 mt-1 w-full max-h-72 overflow-auto rounded-lg border border-line bg-white shadow-lg">
            {options.length === 0 ? (
              <p className="px-3 py-3 text-xs text-danger">فهرست استان‌ها بارگذاری نشد. صفحه را دوباره باز کنید.</p>
            ) : matches.length === 0 ? (
              <p className="px-3 py-3 text-xs text-ink-soft">{q.trim() ? "استانی با این نام پیدا نشد." : "همه‌ی استان‌ها انتخاب شده‌اند."}</p>
            ) : (
              matches.map((m) => (
                <button type="button" key={m} onClick={() => add(m)} className="block w-full text-right px-3 py-2 text-sm hover:bg-accent-soft">
                  {label(m)}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {value.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={includeNoCity}
            onChange={(e) => onIncludeNoCityChange(e.target.checked)}
          />
          تیکت‌هایی که شهر ندارند هم دیده شود
        </label>
      )}
    </div>
  );
}
