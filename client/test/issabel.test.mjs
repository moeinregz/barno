import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createPhone, crmDialNumber, dialNumber } from "../src/phone/issabel.js";

test("normalize a single phone number without accepting SIP targets or multiple numbers", () => {
  assert.equal(dialNumber("۰۹۱۲-٣٤٥۶۷۸۹"), "09123456789");
  assert.equal(dialNumber("1001/1002"), "");
  assert.equal(dialNumber("sip:1001@example.org"), "");
});

test("CRM click adds the outbound digit once and manual dialing keeps the entered number", () => {
  assert.equal(crmDialNumber("09123456789"), "909123456789");
  assert.equal(crmDialNumber("۰۹۱۲-٣٤٥۶۷۸۹"), "909123456789");
  assert.equal(crmDialNumber("+989123456789"), "909123456789");
  assert.equal(crmDialNumber("00989123456789"), "909123456789");
  assert.equal(crmDialNumber("9123456789"), "909123456789");
  assert.equal(crmDialNumber("909123456789"), "909123456789");
  assert.equal(crmDialNumber("02153486000"), "902153486000");
  assert.equal(crmDialNumber("1001/1002"), "");
  assert.equal(dialNumber("09123456789"), "09123456789");
  assert.equal(dialNumber("1001"), "1001");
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
  assert.match(config.contact_uri,/^sip:[a-f0-9]{20}@[a-f0-9]{20}\.invalid;transport=wss$/);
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

test("incoming calls ring while unanswered and stop on answer, rejection, and disconnect", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"MediaStream");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,"MediaStream",previous);
    else delete globalThis.MediaStream;
  });
  Object.defineProperty(globalThis,"MediaStream",{configurable:true,value:class {getTracks(){return [];}}});
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  t.after(()=>{
    if (oldNavigator) Object.defineProperty(globalThis,"navigator",oldNavigator);
    else delete globalThis.navigator;
  });
  let releasePermission;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia:()=>new Promise(resolve=>{releasePermission=resolve;})}}});
  let ua, state, starts=0, ringing=false;
  const ringer = {start(){starts++;ringing=true;},stop(){ringing=false;}};
  class UA extends EventEmitter {
    constructor(){super();ua=this;}
    start(){}
    stop(){}
  }
  class Session extends EventEmitter {
    constructor(){super();this.direction="incoming";this.remote_identity={uri:{user:"09123456789"}};}
    isEnded(){return false;}
    terminate(){this.terminated=true;}
    answer(){this.answered=true;}
  }
  const phone=createPhone({UA,WebSocketInterface:class {}},{extension:"1001"},{pause(){}},p=>{state={...state,...p};},ringer);
  const first=new Session();
  ua.emit("newRTCSession",{session:first,originator:"remote"});
  assert.equal(state.phase,"incoming");assert.equal(state.peer,"09123456789");assert.equal(ringing,true);
  const second=new Session();
  ua.emit("newRTCSession",{session:second,originator:"remote"});
  assert.equal(second.terminated,true);assert.equal(starts,1);
  first.emit("failed",{cause:"Canceled"});
  assert.equal(ringing,false);assert.equal(state.phase,"idle");
  const third=new Session();
  ua.emit("newRTCSession",{session:third,originator:"remote"});
  const answer=phone.answer();
  assert.equal(ringing,false);
  releasePermission({getTracks:()=>[]});await answer;
  assert.equal(third.answered,true);
  third.emit("confirmed");assert.equal(state.phase,"active");
  phone.hangup();assert.equal(third.terminated,true);assert.equal(ringing,false);
  const fourth=new Session();
  ua.emit("newRTCSession",{session:fourth,originator:"remote"});
  assert.equal(ringing,true);
  ua.emit("disconnected");assert.equal(ringing,false);
  phone.dispose();
});

test("silent incoming answer uses a zero-gain track, plays remote audio and releases it on hangup", async t => {
  const contexts = fakeSilentAudio(t);
  const previous = Object.getOwnPropertyDescriptor(globalThis,"MediaStream");
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,"MediaStream",previous);
    else delete globalThis.MediaStream;
    if (oldNavigator) Object.defineProperty(globalThis,"navigator",oldNavigator);
    else delete globalThis.navigator;
  });
  class Stream {
    tracks = [];
    getTracks(){return this.tracks;}
    addTrack(track){this.tracks.push(track);}
  }
  Object.defineProperty(globalThis,"MediaStream",{configurable:true,value:Stream});
  let micRequests=0,ua,state,ringing=false,played=0,remoteStopped=false;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia(){micRequests++;return Promise.reject(new Error("no microphone"));}}}});
  class UA extends EventEmitter {
    constructor(){super();ua=this;}
    start(){}
    stop(){}
    call(){assert.fail("answer must not originate another call");}
  }
  class Session extends EventEmitter {
    direction="incoming";
    remote_identity={uri:{user:"09123456789"}};
    isEnded(){return false;}
    terminate(){this.terminated=true;}
    answer(options){this.options=options;}
  }
  const audio={pause(){},play(){played++;return Promise.resolve();}};
  const phone=createPhone({UA,WebSocketInterface:class {}},{extension:"1001"},audio,p=>{state={...state,...p};},
    {start(){ringing=true;},stop(){ringing=false;}});
  const session=new Session();
  ua.emit("newRTCSession",{session,originator:"remote"});
  assert.equal(ringing,true);
  const answer=phone.answerTest();
  assert.equal(ringing,false);
  await answer;
  assert.equal(micRequests,0);
  assert.equal(session.options.mediaStream,contexts[0].stream);
  assert.equal(contexts[0].gain.value,0);
  assert.equal(state.silentTest,true);
  const track={kind:"audio",readyState:"live",stop(){remoteStopped=true;}};
  const pc={getReceivers:()=>[{track}],addEventListener(){},removeEventListener(){}};
  session.emit("peerconnection",{peerconnection:pc});
  session.emit("confirmed");
  assert.equal(state.phase,"active");
  assert.equal(audio.srcObject.getTracks()[0],track);
  assert.equal(played,1);
  phone.hangup();
  assert.ok(session.terminated && remoteStopped && contexts[0].released);
  assert.equal(contexts[0].state,"closed");
  assert.equal(audio.srcObject,null);
  assert.equal(state.silentTest,false);
  phone.dispose();
});
