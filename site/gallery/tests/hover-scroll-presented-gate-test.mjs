import assert from 'node:assert/strict';
import test from 'node:test';
import {HoverIntent} from '../hover-intent.js';

function fixture({moving=true}={}){
 let now=0,id=0,visible=true,idle=true,target={id:'A'},rightDraw=0;
 const timers=new Map(),frames=new Map(),started=[],stopped=[];
 const h=new HoverIntent({
  hit:()=>target,enabled:()=>true,ready:()=>visible,idle:()=>idle,
  schedule:fn=>{timers.set(++id,{due:now+300,fn});return id;},cancel:k=>timers.delete(k),
  frame:fn=>{frames.set(++id,fn);return id;},cancelFrame:k=>frames.delete(k),
  painted:()=>moving?rightDraw:null,
  create:row=>({prepare(){started.push({row:row.id,now,rightDraw});return new Promise(()=>{});},stop(){stopped.push(row.id);}})});
 const tick=({ms=16,draw=true}={})=>{now+=ms;if(draw)rightDraw++;const q=[...frames.values()];frames.clear();for(const fn of q)fn(now);for(const[k,t]of [...timers])if(t.due<=now){timers.delete(k);t.fn();}};
 return {h,frames,timers,started,stopped,tick,move:()=>h.pointer({pointerType:'mouse',clientX:5,clientY:5}),scroll:()=>h.scroll(),ready:v=>{visible=v;h.refresh();},idle:v=>{idle=v;h.refresh();},newRow:id=>{target={id};h.refresh();},off:()=>{target=null;h.refresh();}};
}
test('ordinary deliberate non-scroll hover keeps original 300ms dwell',()=>{
 const f=fixture();f.move();f.tick({ms:299});assert.equal(f.started.length,0);f.tick({ms:1});assert.equal(f.started.length,1);assert.equal(f.frames.size,0);
});
test('newest scroll cohort must be ready, dwell fulfilled, two real browser paint boundaries and two right draws',()=>{
 const f=fixture();f.move();f.scroll();f.ready(false);f.tick({ms:1200});assert.equal(f.started.length,0);
 f.newRow('B');f.ready(true);f.tick({ms:300});assert.equal(f.started.length,0);assert.equal(f.frames.size,1);
 f.tick({ms:900,draw:false});f.tick({ms:900,draw:false});f.tick({ms:900,draw:false});assert.equal(f.started.length,0,'no early hover while moving right has submitted no frames');
 f.tick({ms:500});assert.equal(f.started.length,0);f.tick({ms:500});assert.equal(f.started.length,1);assert.equal(f.started[0].row,'B');
});
test('static right still permits a stationary hovered model after two browser paint boundaries',()=>{
 const f=fixture({moving:false});f.move();f.scroll();f.h.refresh();f.tick({ms:300});assert.equal(f.started.length,0);
 f.tick({draw:false});f.tick({draw:false});assert.equal(f.started.length,0);f.tick({draw:false});assert.equal(f.started.length,1);
});
test('fresh scroll, visible cohort change, pointer leave and current-selection cancellation retire pending frame gate',()=>{
 const f=fixture();f.move();f.scroll();f.h.refresh();f.tick({ms:300});const stale=[...f.frames.values()][0];
 f.scroll();f.newRow('C');assert.equal(f.frames.size,0);stale();assert.equal(f.started.length,0);
 f.ready(false);f.tick({ms:600});assert.equal(f.started.length,0);f.ready(true);f.tick({ms:300});
 f.tick();f.ready(false);assert.equal(f.frames.size,0);f.tick();f.tick();assert.equal(f.started.length,0);
 f.ready(true);f.tick({ms:300});f.off();f.tick();assert.equal(f.frames.size,0);assert.equal(f.started.length,0);
});
test('stationary pointer is not disabled: new settled generation completes, normal non-scroll switching remains available',()=>{
 const f=fixture({moving:false});f.move();f.scroll();f.newRow('B');f.tick({ms:300});f.tick();f.tick();f.tick();assert.equal(f.started[0].row,'B');
 f.newRow('C');f.tick({ms:299});assert.equal(f.started.length,1);f.tick({ms:1});assert.equal(f.started[1].row,'C');assert.equal(f.frames.size,0);
});
