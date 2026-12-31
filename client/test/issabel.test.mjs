import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createPhone, dialNumber } from "../src/phone/issabel.js";

test("normalize a single phone number without accepting SIP targets or multiple numbers", () => {
  assert.equal(dialNumber("۰۹۱۲-٣٤٥۶۷۸۹"), "09123456789");
  assert.equal(dialNumber("1001/1002"), "");
  assert.equal(dialNumber("sip:1001@example.org"), "");
});

test("late microphone permission after leaving CRM releases the mic without dialing", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,"navigator",previous);
    else delete globalThis.navigator;
  });
  let allow, released = false, dialed = false, stopped = false;
  const mediaDevices = {getUserMedia: () => new Promise(resolve => {allow = resolve;})};
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices}});
  class UA extends EventEmitter {
    start() { this.emit("registered"); }
    isRegistered() { return true; }
    call() { dialed = true; }
    stop() { stopped = true; }
  }
  const phone = createPhone({UA,WebSocketInterface:class {}},{extension:"1001"},{pause(){}},()=>{});
  const pending = phone.makeCall("1002");
  phone.dispose();
  allow({getTracks:()=>[{stop(){released = true;}}]});
  await pending;
  assert.ok(released && stopped && !dialed);
});

test("SIP registration and authentication use the web peer, reporting rejection codes", () => {
  let config, ua, state;
  class UA extends EventEmitter {
    constructor(options) { super(); config = options; ua = this; }
    start() {}
    stop() {}
  }
  const phone = createPhone({UA,WebSocketInterface:class {}},
    {extension:"1001", username:"1001-web"}, {pause(){}}, patch => {state = patch;});
  assert.equal(config.uri,"sip:1001-web@192.168.20.2");
  assert.equal(config.authorization_user,"1001-web");
  ua.emit("registrationFailed",{response:{status_code:403},cause:"Rejected"});
  assert.match(state.registration,/SIP 403/);
  assert.equal(state.registered,false);
  ua.emit("registered");
  assert.equal(state.registered,true);
  phone.dispose();
});

function fakeSilentAudio(t, resume = () => Promise.resolve()) {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"AudioContext");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,"AudioContext",previous);
    else delete globalThis.AudioContext;
  });
  const contexts = [];
  const makeNode = () => ({connect(){}});
  class Context {
    constructor() { this.state = "suspended"; this.released = false; contexts.push(this); }
    createMediaStreamDestination() {
      this.track = {kind:"audio",stop:()=>{this.released = true;}};
      this.stream = {getTracks:()=>[this.track]};
      return {...makeNode(),stream:this.stream};
    }
    createOscillator() { return {...makeNode(),start(){}}; }
    createGain() { this.gain = {value:1}; return {...makeNode(),gain:this.gain}; }
    resume() { return resume().then(()=>{this.state = "running";}); }
    close() { this.state = "closed"; return Promise.resolve(); }
  }
  Object.defineProperty(globalThis,"AudioContext",{configurable:true,value:Context});
  return contexts;
}

test("silent test dials a registered peer using an audio track without asking for microphone permission", async t => {
  const contexts = fakeSilentAudio(t);
  const previous = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,"navigator",previous);
    else delete globalThis.navigator;
  });
  let micRequests = 0, state, calls = [], registered = false;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia(){micRequests++;return Promise.reject(new Error("no microphone"));}}}});
  class UA extends EventEmitter {
    start() { this.emit("registered"); }
    isRegistered() { return registered; }
    call(target,options) { calls.push({target,options}); }
    stop() {}
  }
  const phone = createPhone({UA,WebSocketInterface:class {}},{extension:"1001"},{pause(){}},patch=>{state = {...state,...patch};});
  await phone.makeTestCall("1002");
  assert.equal(contexts.length,0);
  registered = true;
  await phone.makeTestCall("۰۰۱۰۰۲");
  assert.equal(micRequests,0);
  assert.equal(calls.length,1);
  assert.equal(calls[0].target,"sip:001002@192.168.20.2");
  assert.equal(calls[0].options.mediaStream,contexts[0].stream);
  assert.deepEqual(calls[0].options.mediaConstraints,{audio:true,video:false});
  assert.equal(contexts[0].gain.value,0);
  assert.equal(state.silentTest,true);
  phone.hangup();
  assert.equal(contexts[0].released,true);
  assert.equal(contexts[0].state,"closed");
  assert.equal(state.silentTest,false);
  await phone.makeCall("1002");
  assert.equal(micRequests,1);
  assert.equal(calls.length,1);
  phone.dispose();
});

test("cancelling a silent test while audio is starting closes the audio context without dialing", async t => {
  let resume;
  const contexts = fakeSilentAudio(t,()=>new Promise(resolve=>{resume=resolve;}));
  let dialed = false;
  class UA extends EventEmitter {
    start() {}
    isRegistered() { return true; }
    call() { dialed=true; }
    stop() {}
  }
  const phone = createPhone({UA,WebSocketInterface:class {}},{extension:"1001"},{pause(){}},()=>{});
  const pending = phone.makeTestCall("1002");
  phone.hangup();
  assert.equal(contexts[0].released,true);
  assert.equal(contexts[0].state,"closed");
  resume();
  await pending;
  assert.equal(dialed,false);
  phone.dispose();
});
