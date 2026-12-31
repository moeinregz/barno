// A local telephone alert only: no microphone, network, or call audio is used.
// Unlock during the operator's Connect gesture to satisfy browser autoplay rules.
export function createIncomingRinger() {
  let context = null, timer = null, ringing = false, generation = 0, disposed = false;
  const tones = new Set();

  async function unlock() {
    if (disposed) return false;
    try {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      if (!context || context.state === "closed") context = new Context();
      if (context.state !== "running") await context.resume();
      return context.state === "running";
    } catch { return false; }
  }

  function clearTone(tone) {
    if (!tones.delete(tone)) return;
    try { tone.oscillator.stop(); } catch {}
    try { tone.oscillator.disconnect(); tone.gain.disconnect(); } catch {}
  }

  function playPair() {
    if (!ringing || context?.state !== "running") return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const tone = {oscillator,gain};
      const t = context.currentTime;
      oscillator.type = "sine";
      oscillator.frequency.value = 660;
      gain.gain.setValueAtTime(0,t);
      for (const offset of [0,0.38]) {
        gain.gain.setValueAtTime(0,t+offset);
        gain.gain.linearRampToValueAtTime(0.14,t+offset+0.025);
        gain.gain.setValueAtTime(0.14,t+offset+0.23);
        gain.gain.linearRampToValueAtTime(0,t+offset+0.27);
      }
      oscillator.connect(gain);
      gain.connect(context.destination);
      tones.add(tone);
      oscillator.onended = () => clearTone(tone);
      oscillator.start(t);
      oscillator.stop(t+0.7);
    } catch { /* The visible incoming-call prompt remains available. */ }
  }

  function start() {
    if (disposed || ringing) return;
    ringing = true;
    const id = ++generation;
    unlock().then(ok => { if (ok && ringing && generation === id) playPair(); });
    timer = setInterval(playPair,1900);
  }
  function stop() {
    ringing = false;
    generation++;
    if (timer !== null) clearInterval(timer);
    timer = null;
    for (const tone of tones) clearTone(tone);
  }
  function dispose() {
    stop();
    disposed = true;
    const old = context;
    context = null;
    if (old && old.state !== "closed") old.close().catch(() => {});
  }
  return {unlock,start,stop,dispose};
}
