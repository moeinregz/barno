import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Truck, Search, AlertTriangle } from "lucide-react";
import SeoHead from "../components/SeoHead";
import RouteStepper from "../components/RouteStepper";
import api from "../api/axios";
import { formatDate } from "../stages";
import { fileUrl } from "../constants";

export default function TrackPublic() {
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get("code") || "");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const runSearch = useCallback(async (value) => {
    if (!value.trim()) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const { data } = await api.get(`/track/${encodeURIComponent(value.trim())}`);
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت اطلاعات.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-search when arriving with ?code=... from the homepage search box.
  useEffect(() => {
    const initial = searchParams.get("code");
    if (initial) runSearch(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearch(e) {
    e.preventDefault();
    runSearch(code);
  }

  const timestamps = {};
  result?.history.forEach((h) => {
    timestamps[h.stage] = formatDate(h.changedAt);
  });

  return (
    <div className="min-h-screen bg-bg px-4 py-10">
      <SeoHead path="/track" noindex={searchParams.has("code")} />
      <div className="max-w-xl mx-auto">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-accent mb-3">
            <Truck size={24} />
          </div>
          <h1 className="text-2xl font-extrabold text-navy">رهگیری محموله</h1>
          <p className="text-sm text-ink-soft mt-1">کد رهگیری خود را وارد کنید</p>
        </div>

        <form onSubmit={handleSearch} className="card p-3 flex items-center gap-2 mb-6">
          <input
            className="input flex-1 tracking-code"
            placeholder="CRG-XXXXXXXX"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" disabled={loading} className="btn-accent shrink-0">
            <Search size={16} /> {loading ? "..." : "رهگیری"}
          </button>
        </form>

        {error && (
          <div className="card p-6 text-center text-danger text-sm">{error}</div>
        )}

        {result && (
          <div className="card p-6">
            {result.hasIssue && (
              <div className="flex items-start gap-3 rounded-xl bg-danger/10 text-danger px-4 py-3 mb-6">
                <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm">کسری یا مشکل در این محموله وجود دارد</p>
                  {result.issueDescription && <p className="text-sm mt-1">{result.issueDescription}</p>}
                  {result.issuePhotoUrl && (
                    <a href={fileUrl(result.issuePhotoUrl)} target="_blank" rel="noreferrer" className="inline-block mt-2">
                      <img src={fileUrl(result.issuePhotoUrl)} alt="مستند مشکل" className="h-20 rounded-lg border border-danger/30" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {result.isReturnLoad && (
              <p className="inline-block badge bg-accent-soft text-navy mb-3">بار برگشتی</p>
            )}
            <RouteStepper currentStage={result.stage} timestamps={timestamps} stages={result.stages} />

            <div className="grid grid-cols-2 gap-4 mt-8 pt-6 border-t border-line text-sm">
              <div>
                <p className="text-ink-soft mb-1">فرستنده</p>
                <p className="font-semibold text-navy">{result.senderName}</p>
                {result.senderCity && <p className="text-ink-soft text-xs mt-0.5">{result.senderCity}</p>}
              </div>
              <div>
                <p className="text-ink-soft mb-1">گیرنده</p>
                <p className="font-semibold text-navy">{result.receiverName}</p>
                {result.receiverCity && <p className="text-ink-soft text-xs mt-0.5">{result.receiverCity}</p>}
              </div>
              <div>
                <p className="text-ink-soft mb-1">تاریخ ثبت</p>
                <p className="font-semibold text-navy">{formatDate(result.registeredAt)}</p>
              </div>
              <div>
                <p className="text-ink-soft mb-1">موعود / تاریخ تحویل</p>
                <p className="font-semibold text-navy">
                  {formatDate(result.actualDeliveryDate || result.promisedDeliveryDate)}
                  {!result.actualDeliveryDate && result.promisedDeliveryDate && (
                    <span className="text-[11px] text-ink-soft/60"> (موعود)</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-ink-soft mt-8">
          <a href="/login" className="text-teal font-semibold">ورود کارکنان</a>
        </p>
      </div>
    </div>
  );
}
