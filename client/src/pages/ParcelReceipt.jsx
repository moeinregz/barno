import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Printer, ArrowRight } from "lucide-react";
import api from "../api/axios";
import ReceiptCard from "../components/ReceiptCard";

export default function ParcelReceipt() {
  const { id } = useParams();
  const [parcel, setParcel] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/parcels/${id}/receipt`)
      .then(({ data }) => setParcel(data.parcel))
      .catch((err) => setError(err.response?.data?.error || "مرسوله پیدا نشد."));
  }, [id]);

  if (error) return <p className="p-8 text-danger">{error}</p>;
  if (!parcel) return <p className="p-8 text-ink-soft">در حال بارگذاری...</p>;

  return (
    <div className="min-h-screen bg-bg py-8 px-4">
      <div className="max-w-3xl mx-auto mb-4 flex justify-between print:hidden">
        <Link to={`/invoices/${parcel.invoice.id}`} className="btn-ghost border border-line">
          <ArrowRight size={16} /> بازگشت به فاکتور
        </Link>
        <button onClick={() => window.print()} className="btn-primary">
          <Printer size={16} /> چاپ رسید
        </button>
      </div>

      <div className="max-w-3xl mx-auto">
        <ReceiptCard parcel={parcel} />
      </div>
    </div>
  );
}
