// Narrow deterministic current-source behavioral regression. No browser or renderer.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {HoverIntent,explicitSelectionPointer} from '../hover-intent.js';
const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const point=(x=25,y=28,more={})=>({isTrusted:true,pointerType:'mouse',clientX:x,clientY:y,...more});
const click=(more={})=>point(25,28,{detail:1,button:0,...more});
function fixture(){let now=0,next=0,target='selected',ready=true,idle=true,enabled=true,painted=0;
 const timers=new Map(),frames=new Map(),sessions=[];
 const h=new HoverIntent({hit:()=>target,enabled:()=>enabled,ready:()=>ready,idle:()=>idle,painted:()=>painted,
  schedule:fn=>{const n=++next;timers.set(n,{fn,at:now+300});return n;},cancel:id=>timers.delete(id),frame:fn=>{const n=++next;frames.set(n,fn);return n;},cancelFrame:id=>frames.delete(id),
  create:row=>{const load=deferred(),reveal=deferred(),s={row,load,reveal,stops:0,ready:0,animations:0,reveals:0};sessions.push(s);return {prepare:()=>load.promise,ready:()=>s.ready++,reveal:()=>{s.reveals++;return reveal.promise;},animate:()=>s.animations++,stop:()=>s.stops++};}});
 return {h,sessions,timers,frames,move:(...x)=>h.pointer(point(...x)),setTarget:x=>target=x,setReady:x=>ready=x,setIdle:x=>idle=x,setEnabled:x=>enabled=x,
  async wait(ms=300){now+=ms;for(const [n,t] of [...timers])if(t.at<=now){timers.delete(n);t.fn();}await flush();},
  async frame(delta=1){painted+=delta;const f=[...frames.values()];frames.clear();for(const cb of f)cb();await flush();},
  async complete(s){s.load.resolve(true);await flush();s.reveal.resolve(true);await flush();}};
}
const tests=[];async function test(name,run){await run();tests.push(name);console.log('PASS',name);}
await test('only actual trusted primary row pointer click; keyboard, touch, untrusted, nonfinite rejected',async()=>{
 assert.deepEqual(explicitSelectionPointer(click()),{x:25,y:28});
 for(const c of [click({detail:0}),click({pointerType:'touch'}),click({button:1}),click({isTrusted:false}),click({clientX:NaN}),click({clientY:Infinity}),null])assert.equal(explicitSelectionPointer(c),null);
});
await test('explicit click consumes old in-flight hover once and programmatic center/ready/thumbnail refresh never mounts second row',async()=>{
 const f=fixture();f.move();await f.wait();assert.equal(f.sessions.length,1);const old=f.sessions[0];f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));assert.equal(old.stops,1);
 f.setReady(false);f.setIdle(false);f.h.scroll();f.setTarget('different-row');f.h.refresh();await f.wait(900);
 f.setReady(true);f.h.refresh();f.setIdle(true);f.h.refresh();await f.frame();await f.frame();await f.frame();await f.wait(2000);await f.complete(old);
 assert.equal(f.sessions.length,1);assert.equal(old.stops,1);assert.equal(old.ready,0);assert.equal(old.reveals,0);assert.equal(old.animations,0);assert.equal(f.timers.size,0);assert.equal(f.frames.size,0);
 // An actual same-coordinate event during layout, and a synthetic moved event, cannot rearm.
 f.h.pointer(point(25,28));f.h.pointer(point(27,28,{isTrusted:false}));await f.wait(600);assert.equal(f.sessions.length,1);
 // A new genuine movement after the right view and thumbnails are ready resumes normal dwell and scroll-presented gate.
 f.h.pointer(point(29,28));await f.wait(299);assert.equal(f.sessions.length,1);await f.wait(1);assert.equal(f.sessions.length,1);
 await f.frame(0);await f.frame(0);await f.frame(0);assert.equal(f.sessions.length,1);await f.frame(1);assert.equal(f.sessions.length,1);await f.frame(1);assert.equal(f.sessions.length,2);assert.equal(f.sessions[1].row,'different-row');await f.complete(f.sessions[1]);assert.equal(f.sessions[1].animations,1);
});
await test('real deliberate user wheel restores stationary pointer only after old settle, visible thumbnails and moving right paint gate',async()=>{
 const f=fixture();f.move();f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));f.setTarget('wheel-result');f.h.scroll();f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 // Scripted or browser zoom wheel is not new intent; both retain existing scroll cancellation.
 f.h.wheelInput(point(25,28,{isTrusted:false}));f.h.wheelInput(point(25,28,{ctrlKey:true}));f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 f.setIdle(false);f.setReady(false);f.h.wheelInput(point());f.h.scroll();f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 f.setIdle(true);f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 f.setReady(true);f.h.refresh();await f.wait(299);assert.equal(f.sessions.length,0);await f.wait(1);await f.frame(0);await f.frame(1);await f.frame(0);assert.equal(f.sessions.length,0);await f.frame(1);assert.equal(f.sessions.length,1);assert.equal(f.sessions[0].row,'wheel-result');await f.complete(f.sessions[0]);assert.equal(f.sessions[0].animations,1);
});
await test('genuine moved pointer while new selection loading does not bypass canonical ready/thumbnail priority; new hover only on readiness',async()=>{
 const f=fixture();f.move();f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));f.setReady(false);f.setTarget('another');f.h.pointer(point(37,28));await f.wait(1000);assert.equal(f.sessions.length,0);assert.equal(f.timers.size,0);
 f.setReady(true);f.h.refresh();await f.wait();assert.equal(f.sessions.length,1);await f.complete(f.sessions[0]);assert.equal(f.sessions[0].animations,1);
});
await test('ordinary deliberate hover and generic non-click loading pause/ready remain unchanged; real manual scroll remains cancellable',async()=>{
 const f=fixture();f.move();await f.wait();await f.complete(f.sessions[0]);assert.equal(f.sessions[0].animations,1);f.h.pause();f.setReady(false);f.setTarget('new');f.h.refresh();await f.wait(900);assert.equal(f.sessions.length,1);
 f.setReady(true);f.h.refresh();await f.wait();await f.complete(f.sessions[1]);assert.equal(f.sessions[1].animations,1);f.setIdle(false);f.h.wheelInput(point());f.setTarget('manual');f.setIdle(true);f.h.refresh();await f.wait();await f.frame();await f.frame();await f.frame();assert.equal(f.sessions.length,3);assert.equal(f.sessions[2].row,'manual');
});
await test('touch/leave/lifecycle clear cannot reanimate old stationary click; disabled fine-pointer retains gate',async()=>{
 const f=fixture();f.move();f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));f.h.pointer(point(25,28,{pointerType:'touch'}));f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 f.move();await f.wait();assert.equal(f.sessions.length,1);f.h.clear();f.setEnabled(false);f.h.pointer(point(60,70));f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,1);
});
await test('consumed click survives synthetic touch/cancel/leave sequence and stale coordinate; real trusted cancellation/touch still clear',async()=>{
 const f=fixture();f.move();f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));
 f.h.pointer(point(25,28,{pointerType:'touch',isTrusted:false}));
 for(const type of ['pointerdown','pointerleave','pointercancel','touchstart'])assert.equal(f.h.clearFromPointer({type,isTrusted:false}),false);
 f.h.pointer(point(25,28,{isTrusted:false}));f.h.pointer(point(31,28,{isTrusted:false}));f.h.pointer(point(25,28));f.h.refresh();await f.wait(1000);
 assert.equal(f.sessions.length,0);assert.deepEqual(f.h.selectionAnchor,{x:25,y:28});
 // Genuine pointercancel/leave should still clear ordinary hover ownership;
 // no old pointer remains. Existing synthetic-fixture behavior outside the
 // consumed-anchor state remains unchanged.
 assert.equal(f.h.clearFromPointer({type:'pointercancel',isTrusted:true}),true);assert.equal(f.h.selectionAnchor,null);assert.equal(f.h.point,null);f.h.refresh();await f.wait(1000);assert.equal(f.sessions.length,0);
 f.h.pointer(point(45,28));await f.wait();assert.equal(f.sessions.length,1);f.h.pauseForExplicitSelection(explicitSelectionPointer(click()));f.h.pointer(point(25,28,{pointerType:'touch'}));assert.equal(f.h.selectionAnchor,null);assert.equal(f.h.point,null);
});
await test('actual main source hooks are click-specific and cancellation stays at selection pause; normal scroll and ready refresh remain',async()=>{
 const src=await readFile(new URL('../main.js',import.meta.url),'utf8');
 assert.match(src,/row\.addEventListener\('click',event=>choose\(asset\.id,\{center:true,selectionPointer:explicitSelectionPointer\(event\)\}\)\)/);
 assert.equal((src.match(/selectionPointer:explicitSelectionPointer\(event\)/g)||[]).length,1);
 assert.match(src,/if\(center&&selectionPointer\)hover\.pauseForExplicitSelection\(selectionPointer\);else hover\.pause\(\);settler\.stop\(\);state\.selected=id;state\.keyboard=id;currentReady=false/);
 assert.match(src,/wheel\.addEventListener\('wheel',event=>\{hasBrowsed=true;cancelPosterWarmup\(\);hover\.wheelInput\(event\);settler\.input\(true\)/);
 assert.match(src,/hover\.scroll\(\);settler\.scrolled\(\);renderWheel\(\)/);
 assert.match(src,/ready:\(\)=>currentReady&&!!renderer&&thumbnails\.visibleSettled\(\), idle:\(\)=>settler\.state==='idle'/);
 assert.match(src,/if\(version!==selectionVersion\|\|!ready\)return;clearDetailFailure\(stage\);currentReady=true;hover\.refresh\(\)/);
 assert.match(src,/if\(center\)settler\.centerOn\(id,\{immediate:mobile\(\)\}\)/);
 assert.match(src,/function stopHover\(event\)\{if\(event\)\{if\(!hover\.clearFromPointer\(event\)\)return;\}else hover\.clear\(\);renderer\?\.stopHover\(\);\}/);
 assert.match(src,/document\.addEventListener\('pointerdown',event=>\{if\(event\.pointerType==='touch'\)stopHover\(event\);\}/);
 assert.match(src,/wheel\.addEventListener\('pointerdown',event=>\{hasBrowsed=true;if\(event\.pointerType==='touch'\)stopHover\(event\);/);
 assert.match(src,/wheel\.addEventListener\('touchstart',event=>\{hasBrowsed=true;stopHover\(event\);/);
 assert.match(src,/document\.documentElement\.addEventListener\('pointerleave',stopHover\)/);
 assert.match(src,/window\.addEventListener\('pointercancel',stopHover\)/);
});
console.log(`EXPLICIT_STATIONARY_SELECTION_HOVER_BEHAVIOR_PASS ${tests.length}/${tests.length}; no model, real browser, renderer or FPS claim.`);
