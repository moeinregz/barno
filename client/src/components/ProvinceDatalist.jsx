import { IRAN_PROVINCES } from "../data/provinces";

// یک بار در هر فرم قرار بگیرد؛ فیلد «استان مقصد» با list="iran-provinces" به آن وصل می‌شود.
export default function ProvinceDatalist() {
  return (
    <datalist id="iran-provinces">
      {IRAN_PROVINCES.map((p) => (
        <option key={p} value={p} />
      ))}
    </datalist>
  );
}
