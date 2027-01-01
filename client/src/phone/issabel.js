import { toLatinDigits } from "../utils/digits.js";
import { safePeer } from "./history.js";

const host = "192.168.20.2";
export const endpoint = "wss://" + host + ":8089/ws";
export function dialNumber(value) {
  const number = toLatinDigits(value).replace(/[()\s\u200e\u200f-]/g, "");
  return /^\+?\d{1,20}$/.test(number) ? number : "";
}
// CRM customer numbers use the PBX's outbound access digit. Manual dialing
// and internal extensions are deliberately left unchanged.
export function crmDialNumber(value) {
  let number = dialNumber(value);
  if (!number) return "";
  if (/^(?:\+98|0098|98)\d{10}$/.test(number)) number = "0" + number.slice(-10);
  else if (/^9\d{9}$/.test(number)) number = "0" + number;
  else if (number.startsWith("+")) number = "00" + number.slice(1);
  if (/^90\d{10}$/.test(number)) return number; // already prefixed domestic number
  return dialNumber("9" + number);
}
const release = stream => stream?.getTracks().forEach(track => track.stop());

export function createPhone(JsSIP, { extension, username = extension, password }, audio, update, ringer = null, onCall = () => {}) {
  const socket = new JsSIP.WebSocketInterface(endpoint);
  // Asterisk 18 chan_sip uses the REGISTER Contact transport to select its
  // return socket. JsSIP defaults to transport=ws even on a secure WSS socket.
  // Announce the actual WSS transport for this PBX without changing the SIP
  // account identity or the random, non-resolvable browser contact host.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
  const contactToken = Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("");
  const ua = new JsSIP.UA({
    sockets: [socket], uri: "sip:" + username + "@" + host,
    contact_uri: "sip:" + contactToken + "@" + contactToken + ".invalid;transport=wss",
    authorization_user: username, password,
    register: true, register_expires: 300, session_timers: false,
    connection_recovery_min_interval: 3, connection_recovery_max_interval: 30,
  });
  let stopped = false, current = null, pending = null, mic = null, silentContext = null;
  let detach = () => {};
  let log = null, serial = 0;
  const observed = new WeakSet();
  const notifyCall = event => { try { onCall(event); } catch {} };
  function newLog(session, incoming) {
    return {
      id: contactToken + "-" + (++serial),
      direction: incoming ? "incoming" : "outgoing",
      peer: safePeer(session.remote_identity?.uri?.user || (!incoming && pending?.number)),
      startedAt: Date.now(), accepted: false, confirmedAt: 0,
      silentTest: !!pending?.silentTest,
    };
  }
  function complete(call, result, cause) {
    if (!call) return;
    const completedAt = Date.now();
    let outcome;
    if (call.confirmedAt) outcome = result === "interrupted" ? "interrupted" : "answered";
    else if (result === "interrupted") outcome = "interrupted";
    else if (call.direction === "incoming") {
      outcome = result === "local" ? "declined" : call.accepted || result === "error" ? "failed" : "missed";
    } else {
      outcome = result === "local" ? "canceled" : /no answer|request timeout|unavailable/i.test(cause || "") ? "unanswered" : "failed";
    }
    const { id, direction, peer, startedAt, silentTest } = call;
    notifyCall({ type:"completed", id, direction, peer, startedAt, silentTest, result:outcome,
      duration:call.confirmedAt ? Math.max(0,Math.floor((completedAt-call.confirmedAt)/1000)) : 0 });
  }
  const emit = data => { if (!stopped) update(data); };
  const status = (registration, registered = false) => emit({ registration, registered });
  ua.on("connected", () => status("در حال ثبت داخلی…"));
  ua.on("registered", () => status("داخلی متصل است", true));
  ua.on("unregistered", () => status("داخلی ثبت نیست"));
  ua.on("registrationFailed", e => {
    const code = e.response?.status_code;
    status(["ثبت ناموفق", code && "SIP " + code, e.cause].filter(Boolean).join(" · "));
  });
  ua.on("disconnected", () => {
    ringer?.stop();
    status("ارتباط قطع شد · شبکه و گواهی ایزابل را بررسی کنید");
  });

  function finish(message, result = "ended", cause = "") {
    complete(log,result,cause);
    log = null;
    ringer?.stop();
    pending = null;
    current = null;
    detach();
    detach = () => {};
    release(mic);
    mic = null;
    const context = silentContext;
    silentContext = null;
    if (context && context.state !== "closed") context.close().catch(() => {});
    audio.pause();
    audio.srcObject = null;
    emit({ phase:"idle", peer:"", callId:null, since:0, blocked:false, silentTest:false, message });
  }
  async function play() {
    const source = audio.srcObject;
    if (!source) return;
    try {
      await audio.play();
      if (source === audio.srcObject) emit({ blocked:false });
    } catch {
      if (source === audio.srcObject) emit({ blocked:true });
    }
  }
  function hangup(result = "local") {
    const session = current;
    finish("تماس پایان یافت",result);
    if (session && !session.isEnded()) {
      try { session.terminate(); } catch { session.connection?.close(); }
    }
  }
  ua.on("newRTCSession", ({session,originator}) => {
    const incoming = originator === "remote";
    // A given RTCSession can only produce one history record.
    if (observed.has(session)) return;
    observed.add(session);
    if (stopped || current || (incoming && pending)) {
      if (!stopped && incoming) {
        const missed = newLog(session,true);
        missed.silentTest = false;
        notifyCall({ type:"started", id:missed.id, direction:missed.direction, peer:missed.peer });
        complete(missed,"ended");
      }
      session.terminate({status_code:486,reason_phrase:"Busy Here"});
      return;
    }
    current = session;
    log = newLog(session,incoming);
    notifyCall({ type:"started", id:log.id, direction:log.direction, peer:log.peer });
    emit({callId:log.id});
    const active = () => current === session && !stopped;
    const stream = new MediaStream();
    let pc;
    function receive(track) {
      if (!active() || track?.kind !== "audio" || track.readyState === "ended" || stream.getTracks().includes(track)) return;
      stream.addTrack(track);
      audio.srcObject = stream;
      play();
    }
    const onTrack = event => receive(event.track);
    function attach(connection) {
      if (!active() || !connection || pc === connection) return;
      pc?.removeEventListener("track",onTrack);
      pc = connection;
      pc.addEventListener("track",onTrack);
      pc.getReceivers().forEach(r => receive(r.track));
    }
    const onPeer = e => attach(e.peerconnection);
    session.on("peerconnection",onPeer);
    detach = () => {
      session.removeListener("peerconnection",onPeer);
      pc?.removeEventListener("track",onTrack);
      release(stream);
    };
    attach(session.connection);
    if (incoming) {
      emit({phase:"incoming",peer:log.peer,message:"تماس ورودی"});
      ringer?.start();
    }
    session.on("progress", () => { if (active() && !incoming) emit({message:"در حال زنگ خوردن…"}); });
    session.on("accepted", () => { if (active()) { log.accepted = true; ringer?.stop(); emit({phase:"connecting",message:"در حال اتصال صدا…"}); } });
    session.on("confirmed", () => { if (active()) { log.confirmedAt ||= Date.now(); ringer?.stop(); emit({phase:"active",since:log.confirmedAt,message:"در حال مکالمه"}); } });
    session.on("ended", () => { if (active()) finish("تماس پایان یافت"); });
    session.on("failed", e => { if (active()) finish("تماس برقرار نشد · " + e.cause,"failed",e.cause); });
  });

  // Own the microphone so cancelling before the permission dialog closes also releases it.
  async function connect(number, incoming, silentTest = false) {
    const request = { number, silentTest };
    pending = request;
    if (incoming && log) log.silentTest = silentTest;
    emit({phase:"connecting",peer:number,silentTest,message:silentTest?"در حال آماده‌سازی تست بی‌صدا…":"در انتظار دسترسی به میکروفون…"});
    try {
      let stream;
      if (silentTest) {
        // A local, zero-amplitude audio track gives SIP a normal audio offer without
        // accessing a microphone, even on a machine with no recording device.
        const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Context) throw new Error("Web Audio unavailable");
        const context = new Context();
        silentContext = context;
        const destination = context.createMediaStreamDestination();
        stream = destination.stream;
        mic = stream;
        const source = context.createOscillator();
        const mute = context.createGain();
        mute.gain.value = 0;
        source.connect(mute);
        mute.connect(destination);
        source.start();
        await context.resume();
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
        });
      }
      if (stopped || pending !== request) { release(stream); return; }
      mic = stream;
      const options = {mediaStream:stream,mediaConstraints:{audio:true,video:false},pcConfig:{iceServers:[]}};
      emit({message:incoming?"در حال پاسخ…":"در حال شماره‌گیری…"});
      if (incoming) incoming.answer(options);
      else ua.call("sip:" + number + "@" + host,options);
      if (pending === request) pending = null;
    } catch (e) {
      if (pending !== request) return;
      hangup("error");
      emit({message:silentTest?"شروع تست بی‌صدا ممکن نشد. مرورگر را بررسی کنید.":["NotAllowedError","NotFoundError","NotReadableError"].includes(e.name)
        ?"مجوز و اتصال میکروفون را بررسی کنید.":"شروع تماس ممکن نشد."});
    }
  }
  function makeCall(targetNumber, silentTest = false) {
    if (stopped || current || pending) return;
    const number = dialNumber(targetNumber);
    if (!number) return emit({message:"یک شماره معتبر وارد کنید."});
    if (!ua.isRegistered()) return emit({message:"ابتدا داخلی را متصل کنید."});
    return connect(number,null,silentTest);
  }
  function answer(silentTest = false) {
    if (!pending && current?.direction === "incoming" && !mic) {
      ringer?.stop();
      return connect(safePeer(current.remote_identity?.uri?.user),current,silentTest);
    }
  }
  function dispose() {
    if (stopped) return;
    stopped = true;
    hangup("interrupted");
    ua.stop();
    ua.removeAllListeners();
  }
  ua.start();
  return {makeCall,makeTestCall: number => makeCall(number,true),hangup,answer,answerTest: () => answer(true),play,dispose};
}
