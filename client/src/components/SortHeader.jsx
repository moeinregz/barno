import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

// مرتب‌سازی با کلیک روی سرستون: اولین کلیک صعودی، دومین نزولی، سومین بی‌ترتیب.
// getters: { [id]: (row) => مقدار قابل مقایسه (عدد / متن / تاریخ) }
const isDateLike = (v) => v instanceof Date || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v));
const norm = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (isDateLike(v)) { const t = new Date(v).getTime(); return Number.isNaN(t) ? null : t; }
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
};
const cmp = (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "fa", { numeric: true }));

export function useSort(rows, getters) {
  const [sort, setSort] = useState(null); // { id, dir }
  const sorted = useMemo(() => {
    const get = sort && getters[sort.id];
    if (!get) return rows;
    const dir = sort.dir === "desc" ? -1 : 1;
    return rows.map((r, i) => [r, i]).sort(([x, i], [y, j]) => {
      const a = norm(get(x)); const b = norm(get(y));
      if (a === null && b === null) return i - j;
      if (a === null) return 1;   // خالی‌ها همیشه آخر
      if (b === null) return -1;
      return cmp(a, b) * dir || i - j;
    }).map(([r]) => r);
  }, [rows, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const onSort = (id) => setSort((s) => (!s || s.id !== id ? { id, dir: "asc" } : s.dir === "asc" ? { id, dir: "desc" } : null));
  return { sorted, sort, onSort };
}

export function SortTh({ id, sort, onSort, className = "", children }) {
  const active = sort?.id === id;
  return (
    <th className={`${className} cursor-pointer select-none hover:bg-accent-soft/60`} onClick={() => onSort(id)} title="کلیک: مرتب‌سازی">
      <span className="inline-flex items-center gap-0.5">
        {children}
        {active ? (sort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />) : <span className="w-[11px]" />}
      </span>
    </th>
  );
}
