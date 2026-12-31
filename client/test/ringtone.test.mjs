import test from "node:test";
import assert from "node:assert/strict";
import { createIncomingRinger } from "../src/phone/ringtone.js";

test("the local ring unlocks on connect and stops/disposes all tones without microphone input", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"AudioContext");
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"AudioContext",previous);else delete globalThis.AudioContext;});
  let context, oscillators=[];
  class MockContext {
    constructor(){context=this;this.state="suspended";this.currentTime=1;this.destination={};}
    resume(){this.state="running";return Promise.resolve();}
    close(){this.state="closed";return Promise.resolve();}
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
    createOscillator(){const o={frequency:{value:0},connect(){},disconnect(){this.detached=true;},start(){this.started=true;},stop(){this.stops=(this.stops||0)+1;}};oscillators.push(o);return o;}
  }
  Object.defineProperty(globalThis,"AudioContext",{configurable:true,value:MockContext});
  const ring=createIncomingRinger();
  t.after(()=>ring.dispose());
  assert.equal(await ring.unlock(),true);
  assert.equal(oscillators.length,0);
  ring.start();ring.start();
  await new Promise(setImmediate);
  assert.equal(oscillators.length,1);assert.equal(oscillators[0].started,true);
  ring.stop();assert.equal(oscillators[0].detached,true);
  ring.start();ring.stop();
  await new Promise(setImmediate);
  assert.equal(oscillators.length,1);
  ring.dispose();assert.equal(context.state,"closed");
});
