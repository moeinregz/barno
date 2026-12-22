import BijakLabel, { parcelLabels } from "../components/BijakLabel";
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

  return <main className="min-h-screen bg-bg py-8 px-4">
    <div className="max-w-2xl mx-auto mb-4 flex flex-wrap items-center gap-3 print:hidden">
      <Link to="/warehouse-exit" className="btn-ghost">بازگشت به رسید خروج</Link>
      <button type="button" className="btn-primary" disabled={busy || !ids.length || labels.length > 0} onClick={print}>چاپ بیجک ({ids.length})</button>
      {status && <span role="status">{status}</span>}
    </div>
    {labels.flatMap(({ id, sender, companyName, receiver, shipping, goods, payerLabels, goodsCategories }) => {
      const invoice = { senderName: sender.name, companyName, payerLabels };
      const parcel = {
        id, ...shipping, goodsCategories,
        receiverName: receiver.name, receiverPhone: receiver.phone,
        receiverCity: receiver.city, receiverAddress: receiver.address,
        content: goods.content, goodsQuantity: goods.quantity,
        items: goods.items?.map(({ name, quantity }) => ({ title: name, quantity })),
      };
      return parcelLabels(parcel).map((label) => (
        <BijakLabel key={id + "-" + label.index} invoice={invoice} {...label} />
      ));
    })}
  </main>;
}
