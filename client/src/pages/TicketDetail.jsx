import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowRight, Send, FileText, Building2, Paperclip, BellRing, Lock, Clock, X, CheckCircle2 } from "lucide-react";
import AlarmTime from "../components/AlarmTime";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDateTime } from "../stages";
import { fileUrl } from "../constants";
import FileUploadField from "../components/FileUploadField";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import {
  TICKET_STATUSES, ticketPriorityLabel, ticketStatusLabel,
  priorityBadgeClass, statusBadgeClass,
} from "../ticketConstants";

// گزینه‌های یادآوری تیکت (دقیقه) - به‌صورت دکمه‌های درشت نمایش داده می‌شوند.
const REMINDER_OPTIONS = [
  { value: "10", label: "۱۰ دقیقه" },
  { value: "20", label: "۲۰ دقیقه" },
  { value: "30", label: "۳۰ دقیقه" },
  { value: "60", label: "۱ ساعت" },
  { value: "180", label: "۳ ساعت" },
  { value: "1440", label: "۱ روز" },
];

export default function TicketDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "EMPLOYEE";
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState(null);
  const [alarm,setAlarm]=useState({}),[repeat,setRepeat]=useState("");
  const [remindInMinutes, setRemindInMinutes] = useState("");
  const msgBoxRef = useRef(null);
  const [confirming, setConfirming] = useState(false);
  const [showAfterDialog, setShowAfterDialog] = useState(false); // فقط ادمین/کارمند: انتخاب وضعیت بعد از ارسال پاسخ

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get(`/tickets/${id}`);
      setTicket(data.ticket);
    } catch (err) {
      setError(err.response?.data?.error || "تیکت پیدا نشد.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // پیام جدید (از هر طرف) که بیاید، گفتگو خودکار به آخرین پیام اسکرول می‌شود.
  useEffect(() => {
    const el = msgBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ticket?.messages?.length]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["tickets"], () => load({ silent: true }));

  // شرکت همکار: پاسخ مستقیم ارسال می‌شود. ادمین/کارمند: بعد از زدن «ارسال»
  // اول می‌پرسیم تیکت بعد از این پاسخ بسته شود یا «در حال بررسی» بماند.
  function handleReply(e) {
    e.preventDefault();
    if (!message.trim()) return;
    if (isStaff) {
      setShowAfterDialog(true);
      return;
    }
    sendReply();
  }

  async function sendReply(afterStatus) {
    setSending(true);
    try {
      await api.post(`/tickets/${id}/messages`, {
        message,
        attachmentUrl,
        remindAt:alarm.iso,repeatMinutes:repeat?Number(repeat):undefined,
        remindInMinutes: remindInMinutes ? Number(remindInMinutes) : undefined,
        afterStatus,
      });
      setMessage("");
      setAttachmentUrl(null);
      setAlarm({});setRepeat("");setRemindInMinutes("");
      setShowAfterDialog(false);
      await load({ silent: true });
    } catch (err) {
      setShowAfterDialog(false);
      alert(err.response?.data?.error || "ارسال پاسخ ناموفق بود.");
    } finally {
      setSending(false);
    }
  }

  // شرکت همکار: تایید می‌کند که تیکت بسته شود (بعد از اینکه پشتیبانی درخواست بستن داده).
  async function handleConfirmClose() {
    if (!window.confirm("تیکت بسته شود؟ بعد از بسته‌شدن، برای مشکل جدید باید تیکت تازه ثبت کنید.")) return;
    setConfirming(true);
    try {
      await api.post(`/tickets/${id}/confirm-close`);
      await load({ silent: true });
    } catch (err) {
      alert(err.response?.data?.error || "تایید بسته‌شدن ناموفق بود.");
    } finally {
      setConfirming(false);
    }
  }

  async function handleStatusChange(status) {
    try {
      await api.patch(`/tickets/${id}/status`, { status });
      await load({ silent: true });
    } catch (err) {
      alert(err.response?.data?.error || "تغییر وضعیت ناموفق بود.");
    }
  }

  if (loading) {
    return (
      <Layout>
        <p className="text-ink-soft">در حال بارگذاری...</p>
      </Layout>
    );
  }

  if (error || !ticket) {
    return (
      <Layout>
        <p className="text-danger">{error}</p>
        <Link to="/tickets" className="text-teal font-semibold text-sm mt-2 inline-block">بازگشت به تیکت‌ها</Link>
      </Layout>
    );
  }

  return (
    <Layout>
      <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-navy mb-4">
        <ArrowRight size={16} /> بازگشت به تیکت‌ها
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <p className="text-xs text-ink-soft tracking-code mb-1">{ticket.ticketCode}</p>
          <h1 className="text-xl font-extrabold text-navy">{ticket.title}</h1>
          {isStaff && (
            <p className="text-sm text-ink-soft mt-1 flex items-center gap-1.5">
              <Building2 size={13} /> {ticket.partnerCompany?.name}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`badge ${priorityBadgeClass(ticket.priority)}`}>{ticketPriorityLabel(ticket.priority)}</span>
          {isStaff ? (
            <select
              className="input w-auto py-2"
              value={ticket.status}
              onChange={(e) => handleStatusChange(e.target.value)}
            >
              {TICKET_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          ) : (
            <span className={`badge ${statusBadgeClass(ticket.status)}`}>{ticketStatusLabel(ticket.status)}</span>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-4">
          <div ref={msgBoxRef} className="card p-5 space-y-4 max-h-[480px] overflow-y-auto">
            {ticket.messages.map((m) => {
              const isOwnMessage = isStaff ? m.senderType === "ADMIN" : m.senderType === "COMPANY";
              return (
                <div key={m.id} className={`flex ${isOwnMessage ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                    isOwnMessage ? "bg-navy text-white rounded-bl-sm" : "bg-bg text-ink rounded-br-sm"
                  }`}>
                    <p className="font-semibold text-xs mb-1 opacity-80">
                      {m.senderType === "ADMIN" ? (m.senderName || "پشتیبانی") : (isStaff ? ticket.partnerCompany?.name : "شما")}
                    </p>
                    <p className="leading-6 whitespace-pre-wrap">{m.message}</p>
                    {m.attachmentUrl && (
                      <a
                        href={fileUrl(m.attachmentUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className={`inline-flex items-center gap-1.5 text-xs mt-2 underline ${isOwnMessage ? "text-white/90" : "text-teal"}`}
                      >
                        <Paperclip size={12} /> مشاهده پیوست
                      </a>
                    )}
                    <p className="text-[11px] mt-1.5 opacity-60">{formatDateTime(m.createdAt)}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* پشتیبانی درخواست بستن داده: شرکت باید تایید کند یا با ادامه‌ی گفتگو تیکت را دوباره باز کند */}
          {!isStaff && ticket.status === "PENDING_CLOSE" && (
            <div className="rounded-2xl border-2 border-gold bg-gold-soft p-4 sm:p-5 space-y-3">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-gold">
                  <CheckCircle2 size={22} />
                </span>
                <div>
                  <p className="font-extrabold text-navy text-base">پشتیبانی درخواست بستن این تیکت را داده است</p>
                  <p className="text-sm text-ink-soft mt-1">اگر مشکلتان حل شده، بسته‌شدن را تایید کنید. اگر هنوز مشکل دارید، همین‌جا پیام بنویسید تا تیکت دوباره باز شود.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleConfirmClose}
                disabled={confirming}
                className="w-full min-h-[52px] rounded-xl bg-navy text-white text-base font-extrabold hover:bg-navy-light disabled:opacity-60"
              >
                {confirming ? "در حال ثبت..." : "تایید و بستن تیکت"}
              </button>
            </div>
          )}

          <form onSubmit={handleReply} className="card p-4 space-y-3">
            <div className="flex items-end gap-3">
              <textarea
                className="input flex-1"
                rows={2}
                placeholder="پاسخ خود را بنویسید..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                disabled={ticket.status === "CLOSED"}
              />
              <button type="submit" disabled={sending || ticket.status === "CLOSED"} className="btn-primary shrink-0">
                <Send size={16} /> ارسال
              </button>
            </div>
            {isStaff && ticket.status === "PENDING_CLOSE" && (
              <p className="text-xs text-ink-soft rounded-xl bg-gold-soft border border-gold px-3 py-2">
                این تیکت منتظر تایید شرکت برای بسته‌شدن است. اگر شرکت پیام بدهد دوباره باز می‌شود؛ می‌توانید از منوی وضعیت هم مستقیم ببندید.
              </p>
            )}
            {ticket.status !== "CLOSED" && (
              <FileUploadField label="پیوست (اختیاری)" value={attachmentUrl} onChange={setAttachmentUrl} />
            )}
            {isStaff && ticket.status !== "CLOSED" && (
              <div
                className={`rounded-2xl border-2 p-4 sm:p-5 transition-all ${
                  remindInMinutes
                    ? "border-navy bg-navy text-white shadow-bold-navy"
                    : "border-gold bg-gradient-to-l from-gold-soft to-white shadow-bold-sm ring-4 ring-gold/30"
                }`}
              >
                <div className="flex items-center gap-3 mb-4">
                  <span className="relative flex h-14 w-14 shrink-0">
                    {!remindInMinutes && <span className="absolute inset-0 rounded-full bg-gold/60 animate-ping" />}
                    <span
                      className={`relative flex h-14 w-14 items-center justify-center rounded-full ${
                        remindInMinutes ? "bg-gold text-navy-darker" : "bg-navy text-gold"
                      }`}
                    >
                      <BellRing size={28} />
                    </span>
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={`font-black text-xl leading-tight ${remindInMinutes ? "text-white" : "text-navy"}`}>
                      {remindInMinutes || alarm.iso || repeat ? "یادآوری فعال است" : "یادآوری کنید"}
                    </p>
                    <p className={`text-sm mt-1 ${remindInMinutes ? "text-white/80" : "text-ink-soft"}`}>
                      {remindInMinutes
                        ? "بعد از ارسال پاسخ، در زمان انتخاب‌شده در «یادآوری‌ها» به شما اطلاع داده می‌شود."
                        : "برای پیگیری دوباره‌ی این تیکت، یکی از زمان‌های زیر را بزنید."}
                    </p>
                  </div>
                  {(remindInMinutes || alarm.iso || repeat) && (
                    <button
                      type="button"
                      onClick={() => {setRemindInMinutes("");setAlarm({});setRepeat("")}}
                      className="shrink-0 rounded-xl border-2 border-white/30 px-3 py-2 text-xs font-bold text-white hover:bg-white/10"
                    >
                      لغو یادآوری
                    </button>
                  )}
                </div>

                <div className="mb-3 grid gap-2 rounded-xl bg-white p-3 text-navy sm:grid-cols-2">
                  <div className="text-xs">زمان دقیق به وقت تهران<AlarmTime value={alarm} change={value=>{setAlarm(value);setRemindInMinutes("")}}/></div>
                  <label className="label">تکرار تا بسته شدن (دقیقه)<input className="input" type="number" min="1" max="525600" value={repeat} placeholder="خالی برای یک‌بار" onChange={e=>setRepeat(e.target.value)}/></label>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {REMINDER_OPTIONS.map((opt) => {
                    const selected = remindInMinutes === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {setAlarm({});setRemindInMinutes(selected ? "" : opt.value)}}
                        className={`min-h-[56px] rounded-xl border-2 px-2 text-base font-extrabold transition-all active:scale-95 ${
                          selected
                            ? "bg-gold border-gold-dark text-navy-darker shadow-bold-accent scale-[1.04]"
                            : remindInMinutes
                              ? "bg-white/10 border-white/25 text-white hover:bg-white/20"
                              : "bg-white border-gold-dark/40 text-navy hover:border-navy hover:bg-gold-soft hover:shadow-bold-sm"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
          {ticket.status === "CLOSED" && (
            <p className="text-xs text-ink-soft">این تیکت بسته شده است. برای پاسخ مجدد، وضعیت را تغییر دهید.</p>
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-bold text-navy mb-3 text-sm">اطلاعات گیرنده</h2>
            <dl className="space-y-2 text-sm">
              <Row label="نام گیرنده" value={ticket.receiverName} />
              <Row label="شماره تماس" value={ticket.receiverPhone} />
              <Row label="شهر مقصد" value={ticket.destinationCity} />
              <Row label="تاریخ ثبت تیکت" value={formatDateTime(ticket.createdAt)} />
            </dl>
          </div>

          <div className="card p-5">
            <h2 className="font-bold text-navy mb-3 text-sm">فاکتور مرتبط</h2>
            {ticket.parcel ? (
              <Link to={`/invoices/${ticket.parcel.invoice.id}`} className="flex items-center gap-2 text-teal font-semibold text-sm">
                <FileText size={15} /> {ticket.parcel.invoice.invoiceNumber} <span className="text-ink-soft font-normal">({ticket.parcel.receiverName})</span>
              </Link>
            ) : (
              <p className="text-sm text-ink-soft">فاکتوری متصل نشده است.</p>
            )}
          </div>
        </div>
      </div>

      {/* بعد از زدن «ارسال» توسط ادمین/کارمند: تیکت بسته شود یا در حال بررسی بماند؟ */}
      {isStaff && showAfterDialog && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-navy-darker/60 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-extrabold text-navy text-lg">وضعیت تیکت بعد از این پاسخ؟</h2>
                <p className="text-xs text-ink-soft mt-1">پاسخ شما ارسال می‌شود و تیکت طبق انتخاب زیر تغییر می‌کند.</p>
              </div>
              <button type="button" onClick={() => setShowAfterDialog(false)} disabled={sending} className="text-ink-soft hover:text-danger" aria-label="بستن">
                <X size={18} />
              </button>
            </div>

            <button
              type="button"
              disabled={sending}
              onClick={() => sendReply("CLOSED")}
              className="w-full text-right rounded-xl2 border-2 border-navy bg-navy text-white px-4 py-3.5 hover:bg-navy-light disabled:opacity-60"
            >
              <span className="flex items-center gap-2 font-extrabold"><Lock size={16} /> ارسال و بستن تیکت</span>
              <span className="block text-[11px] text-white/80 mt-1.5 leading-5">
                تیکت «در انتظار تایید بسته‌شدن» می‌شود و تا وقتی شرکت تایید نکند کاملاً بسته نمی‌شود. این متن خودکار هم برای مشتری ارسال می‌شود: «با تشکر تیکت شما بسته شد امیدوارم از خدمات ما راضی باشید. در صورت بروز مشکل تیکت مجددا تیکت دهید.»
              </span>
            </button>

            {(remindInMinutes || alarm.iso || repeat) && (
              <p className="text-[11px] text-danger -mt-2">توجه: اگر تیکت را ببندید، یادآوری ثبت نمی‌شود.</p>
            )}

            <button
              type="button"
              disabled={sending}
              onClick={() => sendReply("IN_PROGRESS")}
              className="w-full text-right rounded-xl2 border-2 border-accent bg-accent-soft text-navy px-4 py-3.5 hover:border-navy disabled:opacity-60"
            >
              <span className="flex items-center gap-2 font-extrabold"><Clock size={16} /> ارسال و تیکت در حال بررسی بماند</span>
              <span className="block text-[11px] text-ink-soft mt-1.5">وضعیت تیکت «در حال بررسی» می‌شود و بعداً می‌توانید دوباره پاسخ دهید.</span>
            </button>

            {sending && <p className="text-center text-xs text-ink-soft">در حال ارسال...</p>}
          </div>
        </div>
      )}
    </Layout>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="font-medium text-ink text-left">{value || "—"}</dd>
    </div>
  );
}
