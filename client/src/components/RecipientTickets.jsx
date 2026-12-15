import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import api from "../api/axios";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const seenOpenTickets = new Set();

export default function RecipientTickets({ parcelId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [animation, setAnimation] = useState(0);
  const load = useCallback(async (signal) => {
    try {
      const { data: tickets } = await api.get("/tickets", { params: { parcelId, pageSize: 10 }, signal });
      if (signal?.aborted) return;
      const newTickets = tickets.items.filter((ticket) => ticket.status === "OPEN" && !seenOpenTickets.has(ticket.id));
      for (const ticket of newTickets) seenOpenTickets.add(ticket.id);
      if (newTickets.length) setAnimation((current) => current + 1);
      setError(false);
      setData(tickets);
    } catch {
      if (!signal?.aborted) setError(true);
    }
  }, [parcelId]);

  useEffect(() => {
    const request = new AbortController();
    load(request.signal);
    return () => request.abort();
  }, [load]);
  useLiveRefresh(["tickets"], () => load());

  if (!data?.total) return <div className="rounded-md border border-line bg-white px-2 py-1 text-[11px] font-bold text-navy">
    <span className="inline-flex items-center gap-1"><MessageSquare size={12} /> تیکت‌ها ({error ? "—" : data ? "۰" : "…"})</span>
    {error && <span className="block text-danger">خواندن تیکت‌ها ناموفق بود.</span>}
  </div>;
  return <details key={animation} className={`rounded-md border border-line bg-white ${animation ? "recipient-ticket-shake" : ""}`}>
    <summary className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold text-navy">
      <span className="inline-flex items-center gap-1">
        <MessageSquare size={12} /> تیکت‌ها ({data.total})
        {data.activeCount > 0 && <span className="rounded-full bg-danger-soft px-1.5 text-danger">{data.activeCount} فعال</span>}
      </span>
    </summary>
    <div className="grid gap-1 border-t border-line p-2">
      {data.items.map((ticket) => <Link key={ticket.id} to={`/tickets/${ticket.id}`} className="rounded p-1 text-xs text-teal hover:bg-teal-soft">
        <span className="block font-bold">{ticket.title}</span>
        <span className="text-[10px] text-ink-soft">{ticket.ticketCode} · {ticket.statusLabel}</span>
      </Link>)}
      {data.total > data.items.length && <Link className="text-teal underline" to={`/tickets?parcelId=${parcelId}`}>همهٔ تیکت‌های گیرنده</Link>}
    </div>
  </details>;
}
