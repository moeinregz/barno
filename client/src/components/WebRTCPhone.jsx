import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PhoneCall, PhoneOff, Minus } from "lucide-react";
import { createPhone, crmDialNumber, dialNumber } from "../phone/issabel";
import { createIncomingRinger } from "../phone/ringtone";
import PhoneHistory, { CallerIdentity } from "./PhoneHistory";
import useCallHistory from "../phone/useCallHistory";

const idle = { registered:false, registration:"در حال اتصال…", phase:"idle", message:"" };
const input = "w-full rounded-xl border border-line bg-white px-3 py-2 text-left text-navy";
const action = "flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy px-3 py-2 font-bold text-white disabled:opacity-50";

function Duration({ since }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds(Math.floor((Date.now()-since)/1000)), 1000);
    return () => clearInterval(id);
  }, [since]);
  return <span dir="ltr" className="tabular-nums">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</span>;
}

// Mounted only after the operator chooses to connect. Minimizing keeps the UA alive.
function ConnectedPhone({ account, controls, setStatus, onCall }) {
  const audio = useRef(null);
  useEffect(() => {
    let alive = true;
    import("jssip").then(mod => {
      if (!alive) return;
      controls.current = createPhone(mod.default || mod, account, audio.current, patch => {
        if (alive) setStatus(old => ({ ...old, ...patch }));
      }, account.ringer, onCall);
    }).catch(() => {
      if (alive) setStatus({ ...idle, registration:"راه‌اندازی تلفن ممکن نشد. دوباره تلاش کنید." });
    });
    return () => {
      alive = false;
      controls.current?.dispose();
      controls.current = null;
    };
  }, [account, controls, setStatus, onCall]);
  return <audio ref={audio} autoPlay playsInline />;
}

export default forwardRef(function WebRTCPhone({ userId }, ref) {
  const { rows, identities, onCall } = useCallHistory(userId);
  const controls = useRef(null);
  const ringer = useRef(null);
  useEffect(() => () => { ringer.current?.dispose(); ringer.current = null; }, []);
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState(null);
  const [extension, setExtension] = useState("1001");
  const [target, setTarget] = useState("");
  const [status, setStatus] = useState(idle);
  const busy = status.phase !== "idle";
  const supported = window.isSecureContext && window.RTCPeerConnection;
  const microphoneSupported = !!navigator.mediaDevices?.getUserMedia;
  const silentSupported = !!(window.AudioContext || window.webkitAudioContext);

  useImperativeHandle(ref, () => ({
    dial(value) {
      setOpen(true);
      if (busy) return;
      const number = crmDialNumber(value);
      setTarget(number || String(value ?? ""));
      if (status.registered && microphoneSupported && number) controls.current?.makeCall(number);
    },
  }), [busy, status.registered, microphoneSupported]);

  function login(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!ringer.current) ringer.current = createIncomingRinger();
    ringer.current.unlock();
    setStatus(idle);
    setAccount({ extension, username:data.get("username"), password:data.get("password"), ringer:ringer.current });
    event.currentTarget.reset();
  }

  return <>
    <button type="button" className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold text-navy"
      onClick={() => setOpen(!open)} aria-expanded={open || busy}>
      <PhoneCall size={16} /> تلفن داخلی
      {account && <span className={status.registered ? "text-emerald-700" : "text-amber-700"}>{status.registered ? account.extension : "قطع"}</span>}
    </button>
    {account && <ConnectedPhone account={account} controls={controls} setStatus={setStatus} onCall={onCall} />}
    {(open || busy) && createPortal(
      <section dir="rtl" aria-label="تلفن ایزابل" className="fixed bottom-4 left-4 z-[9999] max-h-[85vh] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-auto rounded-2xl border border-line bg-white p-4 text-sm text-navy shadow-2xl">
        <header className="flex items-center justify-between">
          <strong>تلفن داخلی {account?.extension}</strong>
          {!busy && <button aria-label="کوچک کردن تلفن" onClick={() => setOpen(false)}><Minus size={18}/></button>}
        </header>
        {!busy && <label className="block">شماره مقصد
          <input className={input} dir="ltr" type="tel" value={target} onChange={e => setTarget(e.target.value)} />
        </label>}
        {!supported ? <p>برای تماس از مرورگر مجهز به WebRTC و اتصال HTTPS استفاده کنید.</p> :
          !account ? <form onSubmit={login} autoComplete="off" className="space-y-3">
            <label className="block">شماره داخلی<input className={input} dir="ltr" name="extension" required pattern="[0-9]{1,12}" inputMode="numeric" value={extension} onChange={e => setExtension(e.target.value)} /></label>
            <label className="block">نام کاربری SIP
              <input key={extension} className={input} dir="ltr" name="username" required
                pattern="[A-Za-z0-9_][A-Za-z0-9_.\-]{0,63}" autoCapitalize="none" spellCheck={false}
                defaultValue={extension === "1001" ? "1001-web" : extension} />
            </label>
            <label className="block">رمز داخلی<input className={input} dir="ltr" name="password" type="password" required /></label>
            <button className={action+" w-full"}>اتصال به ایزابل</button>
          </form> : <>
            <p role="status" className={status.registered ? "text-emerald-700" : "text-amber-700"}>{status.registration}</p>
            {busy && <CallerIdentity name={identities[status.callId]?.name} peer={status.peer} ambiguous={identities[status.callId]?.ambiguous} />}
            {status.phase === "incoming" && <p className="rounded-lg bg-emerald-50 p-2 text-center font-bold text-emerald-800 animate-pulse">☎ تماس ورودی</p>}
            {status.silentTest && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">تماس آزمایشی بدون میکروفون؛ صدای شما ارسال نمی‌شود.</p>}
            <div aria-live="polite" className="flex justify-between">{status.message}{!!status.since && <Duration since={status.since} />}</div>
            {status.blocked && <button className="underline" onClick={() => controls.current?.play()}>پخش صدای تماس</button>}
            <div className="flex gap-2">
              {busy ? <>
                {status.phase === "incoming" && <button className={action} disabled={!microphoneSupported} onClick={() => {setOpen(true); controls.current?.answer();}}>پاسخ</button>}
                <button className={action+" !bg-red-600"} onClick={() => controls.current?.hangup()}><PhoneOff size={16}/>قطع تماس</button>
              </> : <>
                <button className={action} disabled={!status.registered || !dialNumber(target) || !microphoneSupported} onClick={() => controls.current?.makeCall(target)}>تماس</button>
                <button className="px-2 text-red-700" onClick={() => {setAccount(null); setStatus(idle);}}>قطع اتصال</button>
              </>}
            </div>
            {status.phase === "incoming" && <div className="space-y-1">
              <button type="button" className="w-full rounded-xl border border-line px-3 py-2 text-sm font-bold text-navy disabled:opacity-50"
                disabled={!silentSupported} onClick={() => {setOpen(true); controls.current?.answerTest();}}>پاسخ آزمایشی بدون میکروفون</button>
              <p className="text-xs text-slate-500">صدای تماس‌گیرنده پخش می‌شود؛ صدای شما ارسال نمی‌شود.</p>
            </div>}
            {!busy && <div className="space-y-1">
              <button type="button" className="w-full rounded-xl border border-line px-3 py-2 text-sm font-bold text-navy disabled:opacity-50"
                disabled={!status.registered || !dialNumber(target) || !silentSupported}
                onClick={() => controls.current?.makeTestCall(target)}>تست تماس بدون میکروفون</button>
              <p className="text-xs text-slate-500">فقط برای بررسی زنگ زدن و قطع تماس با یک شماره آزمایشی؛ صدای شما ارسال نمی‌شود.</p>
            </div>}
          </>}
        {!busy && <PhoneHistory rows={rows} />}
      </section>, document.body)}
  </>;
});
