import { returnLabel } from "../components/ReturnType";
import { useState } from "react";
import api from "../api/axios";
import { Link } from "react-router-dom";
import ParcelCallsModal from "./ParcelCallsModal";
import FileUploadField from "./FileUploadField";
import { Pencil, Trash2, Receipt, AlertTriangle, PhoneCall, MessageSquare, CheckCircle2, Ticket as TicketIcon } from "lucide-react";
import StageBadge from "./StageBadge";
import ParcelStageEditor from "./ParcelStageEditor";
import { formatDate, formatMoney } from "../stages";
import { paymentMethodLabel, deliveryMethodLabel } from "../constants";
import { postTrackingCode } from "../utils/bijak";

// جدول کامل مرسوله‌ها/گیرنده‌ها - هم در صفحه‌ی جزئیات فاکتور و هم در نمای
// «گیرنده‌ها»ی داشبورد استفاده می‌شود، تا همه‌ی اطلاعات هر گیرنده (محتوا،
// هزینه‌ها، آدرس، وضعیت، بیجک، عملیات) در هر دو جا یکسان و کامل باشد.
export default function ParcelsTable({
  parcels,
  isAdmin,
  isEmployee,
  showInvoice = false, // در نمای داشبورد: لینک فاکتور هر گیرنده هم نشان داده شود
  onReload,
  onEdit,
  onDelete,
  onTicket,
}) {
  const [smsNotice, setSmsNotice] = useState(null); // { ok, text }
  async function resendSms(p) {
    if (!window.confirm(`پیامک مرحله‌ی فعلی دوباره برای ${p.receiverName} (${p.receiverPhone || "بدون شماره"}) ارسال شود؟`)) return;
    setSmsNotice(null);
    try {
      const { data } = await api.post(`/crm/parcels/${p.id}/resend-sms`);
      setSmsNotice(data.sent ? { ok: true, text: `پیامک دوباره برای ${p.receiverName} ارسال شد.` } : { ok: false, text: data.error || "پیامک ارسال نشد." });
    } catch (e) { setSmsNotice({ ok: false, text: e.response?.data?.error || "ارسال مجدد انجام نشد." }); }
  }
  const [callsFor, setCallsFor] = useState(null); // شناسه‌ی مرسوله‌ای که پنجره‌ی «تماس‌ها» برایش باز است

  // کلیک روی شماره بیجکِ ۱۶ رقمی: همان ۱۶ رقم کپی می‌شود و سایت رهگیری پست باز می‌شود.
  // شماره‌هایی که ۱۶ رقم نیستند اصلاً لینک نمی‌شوند (نگاه کنید به utils/bijak.js).
  function copyTrackingAndOpenPost(code) {
    navigator.clipboard?.writeText(code).catch(() => {});
    window.open("https://tracking.post.ir/", "_blank", "noopener,noreferrer");
  }

  // ستون‌های «کد مشتری / کد محصول» فقط وقتی نشان داده می‌شود که حداقل یک گیرنده‌ی پاکشوما در لیست باشد.
  const showReceiptUpload = !showInvoice && (isAdmin || isEmployee);
  const showCodes = (parcels || []).some((p) => p.pakshomaCodes);

  return (
    <>
      {smsNotice && <div className={`mb-2 rounded-lg p-2 text-sm ${smsNotice.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{smsNotice.text}</div>}
      <div className="card overflow-hidden w-full">
        <div
          className="overflow-x-auto scroll-smooth"
          onWheel={(e) => {
            if (e.deltaY === 0) return;
            e.currentTarget.scrollLeft += e.deltaY;
          }}
        >
          <table className="w-full text-sm">
            <thead className="bg-bg text-ink-soft text-xs font-semibold">
              <tr>
                <th className="text-right px-2 py-2.5">گیرنده</th>
                <th className="text-right px-2 py-2.5">شماره حواله</th>
                {showCodes && <th className="text-right px-2 py-2.5">کد مشتری</th>}
                <th className="text-right px-2 py-2.5">محتوای مرسوله</th>
                {showCodes && <th className="text-right px-2 py-2.5">کد محصول</th>}
                <th className="text-right px-2 py-2.5">تعداد مرسوله</th>
                <th className="text-right px-2 py-2.5">ارزش کالا / بیمه</th>
                {!isEmployee && <th className="text-right px-2 py-2.5">کرایه / اضافه کرایه / خارج از شهر</th>}
                {!isEmployee && <th className="text-right px-2 py-2.5">ارزش افزوده / بارگیری / کرایه شهری</th>}
                {!isEmployee && <th className="text-right px-2 py-2.5">قیمت اصلی</th>}
                {!isEmployee && <th className="text-right px-2 py-2.5">تخفیف</th>}
                {!isEmployee && <th className="text-right px-2 py-2.5">قیمت خسارت</th>}
                <th className="text-right px-2 py-2.5">شهر مقصد</th>
                <th className="text-right px-2 py-2.5">شیوه پرداخت</th>
                <th className="text-right px-2 py-2.5">محل تحویل</th>
                <th className="text-right px-2 py-2.5">تاریخ تحویل</th>
                <th className="text-right px-2 py-2.5">وضعیت مرسوله</th>
                <th className="text-right px-2 py-2.5">شماره بیجک</th>
                <th className="text-right px-2 py-2.5">عملیات</th>
                {showReceiptUpload && <th className="px-2 py-2.5 text-right whitespace-nowrap">فایل رسید باربری</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {parcels
                .map((p) => (
                <tr key={p.id} className={p.hasIssue ? "bg-danger/5 hover:bg-danger/10" : "hover:bg-bg/60"}>
                  <td className="px-2 py-2.5">
                    <p className="font-semibold text-navy">{p.receiverName}</p>{p.pickupSender && <small>فرستنده · {p.pickupSender}</small>}
                    {p.isReturnLoad && (
                      <span className="badge bg-accent-soft text-navy text-[10px] mb-0.5" title={p.returnDetail || "۵ مرحله"}>{returnLabel(p)}{p.returnDetail ? " · " + p.returnDetail : ""}</span>
                    )}
                    <p className="text-[11px] text-ink-soft">{p.receiverPhone || "—"}</p>
                    <p className="tracking-code text-[11px] text-ink-soft">{p.trackingCode}</p>
                    {p.deliveryCodeStatus && p.deliveryCodeStatus !== "NONE" && (
                      <p className={`text-[11px] font-bold ${p.deliveryCodeStatus === "CONFIRMED" ? "text-success" : p.deliveryCodeStatus === "REJECTED" ? "text-danger" : "text-navy"}`}>
                        کد تحویل: {p.deliveryCodeStatus === "CONFIRMED" ? "تایید شد" : p.deliveryCodeStatus === "REJECTED" ? "رد شد" : "منتظر پاسخ پاکشوما"}
                      </p>
                    )}
                    {showInvoice && p.invoice && (
                      <Link to={`/invoices/${p.invoice.id}`} className="inline-block mt-0.5 text-[11px] font-bold text-teal hover:underline tracking-code">
                        فاکتور {p.invoice.invoiceNumber}
                        {p.invoice.companyName ? ` · ${p.invoice.companyName}` : ""}
                      </Link>
                    )}
                    {p.hasIssue && (
                      <span className="badge bg-danger/10 text-danger mt-1" title={p.issueDescription || ""}>
                        <AlertTriangle size={11} /> کسری/مشکل
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2.5 whitespace-nowrap tracking-code font-semibold text-navy">{p.havaleNumber || "—"}</td>
                  {showCodes && <td className="px-2 py-2.5 whitespace-nowrap tracking-code" dir="ltr">{p.pakshomaCodes ? (p.customerCode || "—") : ""}</td>}
                  <td className="px-2 py-2.5 max-w-[200px]">
                    {p.content && p.items?.length > 0 && p.content !== p.items.map((item) => item.title).join("، ") && (
                      <div className="mb-1 font-semibold">{p.content}</div>
                    )}
                    {Array.isArray(p.items) && p.items.length ? (
                      p.items.length > 1 ? (
                        <details className="group">
                          <summary className="cursor-pointer select-none text-teal font-semibold list-none flex items-center gap-1">
                            {p.items.length} قلم کالا
                            <span className="text-[10px] text-ink-soft group-open:hidden">(نمایش لیست)</span>
                          </summary>
                          <ul className="list-disc pr-4 space-y-0.5 mt-1.5">
                            {p.items.map((it, idx) => (
                              <li key={idx}>
                                {it.title}{it.quantity ? ` (${it.quantity})` : ""}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : (
                        <span>{p.items[0].title}{p.items[0].quantity ? ` (${p.items[0].quantity})` : ""}</span>
                      )
                    ) : (
                      <span title={p.content}>{p.content || "—"}</span>
                    )}
                  </td>
                  {showCodes && (
                    <td className="px-2 py-2.5 whitespace-nowrap tracking-code" dir="ltr">
                      {p.pakshomaCodes ? (
                        Array.isArray(p.items) && p.items.some((it) => it.pakshomaCode || it.productCode) ? (
                          <ul className="space-y-0.5">
                            {p.items.map((it, idx) => (
                              <li key={idx} title={it.title}>{it.productCode || it.pakshomaCode || "—"}</li>
                            ))}
                          </ul>
                        ) : "—"
                      ) : ""}
                    </td>
                  )}
                  <td className="px-2 py-2.5">{p.goodsQuantity ?? "—"}</td>
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    <p className="font-semibold text-navy">{p.goodsValue != null ? formatMoney(p.goodsValue, p.currency) : "—"}</p>
                    {!isEmployee && (
                      <p className="text-[11px] text-ink-soft">{p.insuranceCost != null ? formatMoney(p.insuranceCost, p.currency) : "—"}</p>
                    )}
                  </td>
                  {!isEmployee && (
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-navy">{(p.agreedFreightCost ?? p.freightCost) != null ? formatMoney(p.agreedFreightCost ?? p.freightCost, p.currency) : "—"}</p>
                      <p className="text-[11px] text-ink-soft">{p.extraFreightCost != null ? formatMoney(p.extraFreightCost, p.currency) : "—"}</p>
                      <p className="text-[11px] text-ink-soft">{p.outOfCityExtraFreightCost != null ? formatMoney(p.outOfCityExtraFreightCost, p.currency) : "—"}</p>
                    </td>
                  )}
                  {!isEmployee && (
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      <p className="font-semibold text-navy">{p.vatCost != null ? formatMoney(p.vatCost, p.currency) : "—"}</p>
                      <p className="text-[11px] text-ink-soft">{p.loadingCost != null ? formatMoney(p.loadingCost, p.currency) : "—"}</p>
                      <p className="text-[11px] text-ink-soft">
                        {(p.agreedCityCost ?? p.declaredCityCost) != null
                          ? formatMoney(p.agreedCityCost ?? p.declaredCityCost, p.currency)
                          : "—"}
                      </p>
                    </td>
                  )}
                  {!isEmployee && (
                    <td className="px-2 py-2.5 whitespace-nowrap font-extrabold text-navy">
                      {p.mainPrice != null ? formatMoney(p.mainPrice, p.currency) : "—"}
                    </td>
                  )}
                  {!isEmployee && (
                    <td className="px-2 py-2.5 whitespace-nowrap text-danger font-semibold">
                      {p.discount != null && p.discount > 0 ? formatMoney(p.discount, p.currency) : "—"}
                    </td>
                  )}
                  {!isEmployee && (
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      {p.damageCost != null ? (
                        <span className="text-danger font-semibold">{formatMoney(p.damageCost, p.currency)}</span>
                      ) : "—"}
                    </td>
                  )}
                  <td className="px-2 py-2.5">{p.receiverCity || "—"}</td>
                  <td className="px-2 py-2.5">{paymentMethodLabel(p.paymentMethod, p.payerLabels)}</td>
                  <td className="px-2 py-2.5">{deliveryMethodLabel(p.deliveryMethod)}</td>
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    {formatDate(p.actualDeliveryDate || p.promisedDeliveryDate)}
                    {!p.actualDeliveryDate && p.promisedDeliveryDate && <span className="text-[11px] text-ink-soft/60"> (موعود)</span>}
                  </td>
                  <td className="px-2 py-2.5">
                    {/* مرحله به‌صورت پیش‌فرض خودکار محاسبه می‌شود؛ ادمین
                        می‌تواند با دکمه‌ی مداد آن را دستی هم تغییر دهد. */}
                    {isAdmin ? (
                      <ParcelStageEditor parcel={p} canEdit onSaved={onReload} />
                    ) : (
                      <StageBadge stage={p.stage} isReturnLoad={p.isReturnLoad} />
                    )}
                    {p.receiverConfirmedAt && (isAdmin || isEmployee || p.receiverConfirmShown) && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success" title="گیرنده از طریق لینک پیامک تایید کرده که بار به دستش رسیده است">
                        <CheckCircle2 size={11} /> تایید گیرنده · {formatDate(p.receiverConfirmedAt)}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    {(() => {
                      if (!p.bijakNumber) return "—";
                      const code = postTrackingCode(p.bijakNumber);
                      if (!code) return p.bijakNumber; // ۱۶ رقم نیست: متن ساده، بدون لینک
                      return (
                        <button
                          type="button"
                          title="کپی شماره ۱۶ رقمی و رفتن به سایت رهگیری پست"
                          onClick={() => copyTrackingAndOpenPost(code)}
                          className="underline decoration-dotted text-navy hover:text-teal font-semibold"
                        >
                          {p.bijakNumber}
                        </button>
                      );
                    })()}
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(isAdmin || isEmployee) && (
                        <button onClick={() => setCallsFor(p.id)} className="text-ink-soft hover:text-navy" title="تماس‌های گرفته‌شده">
                          <PhoneCall size={15} />
                        </button>
                      )}
                      {(isAdmin || isEmployee) && (
                        <button onClick={() => resendSms(p)} className="text-ink-soft hover:text-navy" title="ارسال مجدد پیامک مرحله‌ی فعلی">
                          <MessageSquare size={15} />
                        </button>
                      )}
                      {isAdmin && (
                        <button onClick={() => onEdit?.(p)} className="text-ink-soft hover:text-navy" title="ویرایش">
                          <Pencil size={15} />
                        </button>
                      )}
                      {!isEmployee && (
                        <Link to={`/parcels/${p.id}/receipt`} className="btn-ghost border border-line text-[11px] px-2 py-1.5">
                          <Receipt size={13} /> مشاهده رسید
                        </Link>
                      )}
                      <button
                        onClick={() => onTicket?.(p)}
                        className="btn-ghost border border-line text-[11px] px-2 py-1.5"
                        title="ثبت تیکت برای این مرسوله"
                      >
                        <TicketIcon size={13} /> ثبت تیکت
                      </button>
                      {isAdmin && (
                        <button onClick={() => onDelete?.(p)} className="text-ink-soft hover:text-danger" title="حذف">
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                  {showReceiptUpload && <td className="min-w-[155px] px-2 py-2.5">
                    <FileUploadField label="بارگذاری رسید تا ۵ مگابایت" compact replaceable
                      endpoint={`/parcels/${p.id}/carrier-receipt`} value={p.carrierReceiptUrl} onChange={onReload} />
                  </td>}
                </tr>
              ))}
              {parcels.length === 0 && (
                <tr>
                  <td colSpan={17 + (showCodes ? 2 : 0) - (isEmployee ? 5 : 0) + (showReceiptUpload ? 1 : 0)} className="px-4 py-10 text-center text-ink-soft font-medium">
                    گیرنده‌ای با این مشخصات پیدا نشد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {callsFor && <ParcelCallsModal parcelId={callsFor} onClose={() => setCallsFor(null)} />}
    </>
  );
}
