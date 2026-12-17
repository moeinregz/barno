import { useCallback, useEffect, useState } from "react";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import ParcelCallsModal from "../components/ParcelCallsModal";
import api from "../api/axios";
import { formatDate } from "../stages";
import { fileUrl } from "../constants";

const displayFields = [
  ["receiverPhone", "تلفن"], ["receiverTel", "تلفن ثابت"], ["receiverCity", "شهر مقصد"],
  ["receiverAddress", "آدرس"], ["destinationHub", "تخلیه بار"], ["carrierName", "باربری"],
  ["havaleNumber", "حواله"], ["receiptNumber", "شماره رسید"], ["bijakNumber", "بیجک"], ["stageLabel", "مرحله"],
  ["goodsQuantity", "تعداد کالا"], ["warehouseExitDriver", "راننده یا ماشین خروج"],
  ["notes", "توضیحات مرسوله"], ["promisedDeliveryNote", "توضیح موعود"],
];
const dateFields = [["dispatchDate", "ارسال"], ["arrivedDate", "رسیدن به مقصد"], ["actualDeliveryDate", "تحویل"], ["promisedDeliveryDate", "موعود"]];
const causeLabels = { DAMAGED: "خسارت دیده", WRONG_SEND: "ارسال اشتباهی", REGISTRATION: "امور ثبت", DELAY: "تأخیر بار", NO_UNLOAD_RESPONSE: "عدم پاسخگویی تخلیه بار", EXTRA_PAYMENT: "پرداخت اضافی گیرنده", RETURN_TEHRAN: "بازگشت به تهران", MISSING_GOODS: "مفقودی کالا", MISC: "متفرقه" };
const blameLabels = { SENDER: "فرستنده", CARRIER: "باربری", UNLOADER: "تخلیه بار", BARNO: "بارنو" };
const resultLabel = { ANSWERED: "پاسخ داد", NO_ANSWER: "پاسخ نداد", NO_ANSWER_2: "عدم پاسخ دوباره", NOT_RECEIVED: "بار نرسیده", WRONG_NUMBER: "شماره اشتباه" };

export default function ProblemCases() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], total: 0 });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setData((await api.get("/operations/issues", { params: { q: search, page } })).data); }
    catch (err) { setError(err.response?.data?.error || "خواندن گزارش انجام نشد."); }
  }, [search, page]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(["parcels"], load);

  async function returnToCrm(id) {
    try {
      await api.put(`/operations/parcels/${id}/response`, { status: null });
      await load();
    } catch (err) { setError(err.response?.data?.error || "تغییر وضعیت انجام نشد."); }
  }

  return <>
    <form className="card mb-4 flex flex-wrap gap-2 p-3" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(query.trim()); }}>
      <input className="input max-w-sm" aria-label="جستجوی گیرنده" placeholder="گیرنده، تلفن، فاکتور یا رهگیری" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button className="btn-primary">جستجو</button>
    </form>
    {error && <p className="mb-3 text-danger" role="alert">{error}</p>}
    <div className="card overflow-x-auto">
      <table className="table-modern w-full text-sm">
        <thead><tr>{["گیرنده", "فاکتور و رهگیری", "مقصد", "کالا", "آخرین اشکال", "علت مشکل", "خسارت"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>
          {data.rows.map((row) => {
            const goods = row.items.map((item) => [item.title, item.quantity && `× ${item.quantity}`].filter(Boolean).join(" ")).join("، ") || row.content;
            return [
              <tr key={row.id} className="bg-danger-soft text-danger">
                <td>{row.receiverName}</td><td>{row.invoice?.invoiceNumber} · {row.trackingCode}</td><td>{row.receiverCity}</td><td>{goods}</td>
                <td>{row.issues[0]?.text || row.issueDescription || (row.crmResponse === "NO_ANSWER_2" ? "پاسخ نداد ۲" : "مشکل ثبت‌شده")}</td>
                <td>{row.causes.map((cause) => causeLabels[cause] || cause).join("، ") || "—"}</td>
                <td>{Number(row.damageAmount || row.damageCost || 0).toLocaleString("fa-IR")} ریال</td>
              </tr>,
              <tr key={`${row.id}-detail`}><td colSpan={7}>
                <details>
                  <summary className="cursor-pointer font-bold text-navy">جزئیات گیرنده و سابقهٔ تماس</summary>
                  <dl className="my-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <div><dt>فرستنده</dt><dd>{row.invoice?.senderName || "—"}</dd></div>
                    {displayFields.map(([key, title]) => <div key={key}><dt className="text-xs text-ink-soft">{title}</dt><dd>{row[key] || "—"}</dd></div>)}
                    {dateFields.map(([key, title]) => <div key={key}><dt className="text-xs text-ink-soft">{title}</dt><dd>{row[key] ? formatDate(row[key]) : "—"}</dd></div>)}
                    <div><dt className="text-xs text-ink-soft">کرایه و تحویل</dt><dd>{row.paymentMethod === "POSTPAID" ? "پس‌کرایه" : "پیش‌کرایه"} · {row.deliveryMethod === "AT_ADDRESS" ? "در محل" : "در باربری"}</dd></div>
                    <div><dt className="text-xs text-ink-soft">علت مشکل</dt><dd>{row.causes.map((cause) => causeLabels[cause] || cause).join("، ") || "—"}</dd></div>
                    <div><dt className="text-xs text-ink-soft">مقصر</dt><dd>{row.blames.map((blame) => blameLabels[blame] || blame).join("، ") || "مشخص نشده"}</dd></div>
                    {row.issuePhotoUrl && <a className="text-teal underline" href={fileUrl(row.issuePhotoUrl)} target="_blank" rel="noreferrer">عکس اشکال</a>}
                  </dl>
                  <div className="grid gap-3 md:grid-cols-2">
                    <section><h2 className="font-bold">اشکال‌های ثبت‌شده</h2>{row.issues.map((issue) => <p key={issue.id} className="whitespace-pre-wrap">{formatDate(issue.issueDate)} · {issue.text}</p>)}</section>
                    <section><h2 className="font-bold">تماس‌ها</h2>{row.calls.map((call) => <p key={call.id} className="whitespace-pre-wrap">{formatDate(call.callDate)} · {call.caller} · {resultLabel[call.result]} · {call.text}</p>)}</section>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-primary" onClick={() => setEditing(row.id)}>اطلاعات تماس و رسیدگی</button>
                    {row.crmResponse === "NO_ANSWER_2" && <button className="btn-secondary" onClick={() => returnToCrm(row.id)}>بازگشت به CRM</button>}
                  </div>
                </details>
              </td></tr>,
            ];
          })}
          {!data.rows.length && <tr><td colSpan={7} className="text-center text-ink-soft">موردی پیدا نشد.</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="my-3 flex items-center justify-center gap-3">
      <button className="btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</button>
      <span>{page} از {Math.max(1, Math.ceil(data.total / 30))}</span>
      <button className="btn-ghost" disabled={page * 30 >= data.total} onClick={() => setPage(page + 1)}>بعدی</button>
    </div>
    {editing && <ParcelCallsModal parcelId={editing} onClose={() => { setEditing(null); load(); }} />}
  </>;
}
