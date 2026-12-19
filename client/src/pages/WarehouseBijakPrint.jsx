import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api/axios";

export default function WarehouseBijakPrint() {
  const [params] = useSearchParams();
  const ids = (params.get("ids") || "").split(",").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
  const [labels, setLabels] = useState([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function print() {
    setBusy(true); setStatus("");
    try {
      const { data } = await api.post("/operations/warehouse-exit-labels", { ids });
      setLabels(data.labels);
      if (data.blocked.length) setStatus(`برچسب ${data.blocked.length} گیرنده قبلاً چاپ شده است.`);
      if (data.labels.length) requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    } catch (error) { setStatus(error.response?.data?.error || "آماده‌سازی برچسب‌ها انجام نشد."); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-2xl space-y-3 p-4">
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <Link to="/warehouse-exit" className="btn-ghost">بازگشت به رسید خروج</Link>
      <button type="button" className="btn-primary" disabled={busy || !ids.length || labels.length > 0} onClick={print}>چاپ بیجک ({ids.length})</button>
      {status && <span role="status">{status}</span>}
    </div>
    {labels.map((label) => <section key={label.id} className="rounded border border-navy p-5 print:break-after-page">
      <h1 className="font-bold">بیجک حمل کالا</h1>
      <p>بیجک {label.bijakNumber || label.receiptNumber || "—"} · رهگیری {label.trackingCode}</p>
      <p>فرستنده {label.sender.name || "—"}</p>
      <p>گیرنده {label.receiver.name || "—"} · {label.receiver.phone || "—"}</p>
      <p>مقصد {label.receiver.city || "—"} · {label.receiver.address || "—"}</p>
      <p>باربری {label.shipping.carrierName || "—"} · تخلیه بار {label.shipping.destinationHub || "—"}</p>
      <p>کالا {label.goods.content || "—"}{label.goods.quantity ? ` · ${label.goods.quantity} عدد` : ""}</p>
    </section>)}
  </main>;
}
