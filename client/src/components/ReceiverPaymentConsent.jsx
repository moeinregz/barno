import { useRef, useState } from "react";
import api from "../api/axios";
import { Cell } from "./DetailGrid";

const fields = [
  ["receiverConsentedDeliveryFee","هزینه حمل تا محل"],
  ["receiverConsentedUnloadingFee","هزینه تخلیه بار"],
];

// Separate save path keeps a consent click from submitting the surrounding
// expense form or opening petty-cash/payment dialogs. Only one field changes.
export default function ReceiverPaymentConsent({ detail, onSaved }) {
  const [pending,setPending]=useState({});
  const [error,setError]=useState("");
  const inFlight=useRef(new Set());
  async function change(key,checked) {
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setError("");
    setPending(old=>({...old,[key]:checked}));
    try {
      const {data}=await api.put(`/crm/parcels/${detail.id}/receiver-payment-consent`,{[key]:checked});
      if (typeof data?.[key]!=="boolean") throw new Error("پاسخ نامعتبر");
      // Merge only the field actually written, even if the other request
      // completed first with a newer consent value.
      onSaved({[key]:data[key]});
    } catch (err) { setError(err.response?.data?.error || "تیک رضایت ذخیره نشد. دوباره تلاش کنید."); }
    finally {
      inFlight.current.delete(key);
      setPending(old=>{const next={...old};delete next[key];return next;});
    }
  }
  return <Cell label="گیرنده با رضایت خودش پرداخت کرده">
    <div className="space-y-1.5">
      {fields.map(([key,label])=><label key={key} className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-white px-2 py-1.5 text-[11px] font-bold text-navy">
        <input type="checkbox" name={key} className="h-4 w-4 shrink-0" checked={(pending[key]??detail[key])===true}
          disabled={Object.prototype.hasOwnProperty.call(pending,key)} onChange={event=>change(key,event.target.checked)}
          aria-label={label+" را گیرنده با رضایت خودش پرداخت کرده"}/>
        <span>{label}</span>
      </label>)}
      {error&&<p role="alert" className="text-[11px] text-danger">{error}</p>}
    </div>
  </Cell>;
}
