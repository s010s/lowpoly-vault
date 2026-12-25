import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {DesktopIdleRenderer} from '../desktop-idle-renderer.js';

test('live auto turn caps each presented slow-frame yaw without retiming Idle',t=>{
 let now=0,next=0,hidden=false,reduced=false;
 t.mock.method(performance,'now',()=>now);
 const raf=new Map();
 for(const name of ['document','matchMedia','requestAnimationFrame','cancelAnimationFrame']){
  const old=Object.getOwnPropertyDescriptor(globalThis,name);
  t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
 }
 globalThis.document={get hidden(){return hidden}};
 globalThis.matchMedia=()=>({matches:reduced});
 globalThis.requestAnimationFrame=fn=>{raf.set(++next,fn);return next;};
 globalThis.cancelAnimationFrame=id=>raf.delete(id);
 const r=Object.create(DesktopIdleRenderer.prototype),advanced=[],orientation=new THREE.Object3D(),draws=[];
 Object.assign(r,{playIdle:true,phone:{matches:false},autoTurn:true,turnAfter:1000,turnPointers:new Set(),visible:true,stats:{detailStatus:'ready'},detail:{orientation,idle:{advance:s=>advanced.push(s)}},draw(...args){draws.push(args);}});
 const tick=ms=>{now=ms;const before=orientation.quaternion.clone(),callbacks=[...raf.values()];raf.clear();for(const fn of callbacks)fn(ms);return THREE.MathUtils.radToDeg(before.angleTo(orientation.quaternion));};
 const close=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e, `${a} != ${b}`);
 now=2000;r.syncPlayback();assert.equal(raf.size,1);
 close(tick(2000),0);close(advanced.at(-1),0);
 // Old threshold produced 3.745deg just below 750ms and one degree above.
 close(tick(2749),1);close(advanced.at(-1),.749);
 close(tick(3500),1);close(advanced.at(-1),.751);
 close(tick(5000),1);close(advanced.at(-1),1.5);
 // Ordinary 60/30/10/5 FPS have the original wall-clock angular velocity.
 for(const dt of [1000/60,1000/30,100,200]){
  close(tick(now+dt),dt*5/1000);close(advanced.at(-1),dt/1000);
 }
 // A held pointer pauses yaw only. The authored Idle remains real-time.
 r.turnPointers.add(3);close(tick(now+80),0);close(advanced.at(-1),.08);
 r.turnPointers.delete(3);
 hidden=true;r.syncPlayback();assert.equal(raf.size,0);
 hidden=false;now+=3500;r.syncPlayback();assert.equal(raf.size,1);
 close(tick(now+16),0);close(advanced.at(-1),0);
 close(tick(now+50),.25);close(advanced.at(-1),.05);
 reduced=true;r.syncPlayback();assert.equal(raf.size,0);assert.equal(r.lastPlaybackTick,null);
 assert.ok(draws.every(([hoverOnly,animationFrame])=>hoverOnly===false&&animationFrame===true));
});
