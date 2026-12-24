export default function PettyBalance({ value }) {
  const balance = BigInt(value);
  const debt = balance < 0;
  return <span className={debt ? "font-bold text-danger" : "text-ink-soft"}>
    {debt ? "بدهی" : "موجودی"} <bdi>{(debt ? -balance : balance).toLocaleString("fa-IR")}</bdi> ریال
  </span>;
}
