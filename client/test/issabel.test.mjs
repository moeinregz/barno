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
