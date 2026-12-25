/** Headed acceptance using the real desktop detail scene. This file is not a site entry point.
 * Open the Vite review /models/?model=<id> in a desktop browser. Move the pointer off the wheel.
 * await (await import('/gallery/tests/desktop-idle-browser.mjs')).checkDesktopIdle({
 *   id:'triceratops', sha256:'<reviewed SHA-256>', expected:'idle' // 'static' or 'reduced'
 * })
 * To exercise actual reselection, pass 'switchTo' with another {id, sha256, expected}.
 * For 'reduced' turn on prefers-reduced-motion before the check. No camera input during sampling.
 */
function requireState(value,reason){if(!value)throw Error(reason);}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function pose(root){
 const values=[];
 root.traverse(object=>{
  values.push(...object.position.toArray(),...object.quaternion.toArray(),...object.scale.toArray());
  if(object.morphTargetInfluences)values.push(...object.morphTargetInfluences);
 });
 return values;
}
function delta(a,b){
 requireState(a.length===b.length,'The sampled scene changed during measurement');
 let max=0;for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));return max;
}
function detailPixels(renderer){
 const canvas=renderer.renderer.domElement,host=renderer.host.getBoundingClientRect(),rect=canvas.getBoundingClientRect();
 const x=canvas.width/rect.width,y=canvas.height/rect.height,size=192;
 const scratch=document.createElement('canvas');scratch.width=scratch.height=size;
 const ctx=scratch.getContext('2d',{willReadFrequently:true});
 return ()=>{
  ctx.drawImage(canvas,(host.left-rect.left)*x,(host.top-rect.top)*y,host.width*x,host.height*y,0,0,size,size);
  return ctx.getImageData(0,0,size,size).data;
 };
}
function changedPixels(a,b){
 let changed=0;for(let i=0;i<a.length;i+=4)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]))>2)changed++;
 return changed;
}
// Measure a separate interval with no pixel readbacks or manual draw calls.
async function frameWindow(r){
 const gl=r.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
 const gpu=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
 const frames=r.stats.frames,start=performance.now(),times=[];
 let last=frames;
 await new Promise((resolve,reject)=>{
  let raf,timeout;
  const stop=error=>{clearTimeout(timeout);cancelAnimationFrame(raf);error?reject(error):resolve();};
  timeout=setTimeout(()=>stop(Error('Frame measurement lost foreground')),6000);
  const observe=t=>{
   if(document.hidden||!r.visible)return stop(Error('Preview was hidden during frame measurement'));
   if(r.stats.frames!==last){times.push(t);last=r.stats.frames;}
   if(t-start>=1400){stop();return;}
   raf=requestAnimationFrame(observe);
  };
  raf=requestAnimationFrame(observe);
 });
 const ms=performance.now()-start,draws=r.stats.frames-frames;
 const gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
 const pct=p=>gaps.length?gaps[Math.ceil(gaps.length*p)-1]:null;
 return {time:new Date().toISOString(),browser:navigator.userAgent,renderer:r.constructor.name,viewport:[innerWidth,innerHeight],devicePixelRatio,renderPixelRatio:r.renderer.getPixelRatio(),gpu,
  ms,draws,drawsPerSecond:1000*draws/ms,meanGapMs:gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:null,
  p50GapMs:pct(.5),p95GapMs:pct(.95)};
}
async function sample({id,sha256,expected}){
 const ui=window.__preview,r=ui?.renderer,view=r?.detail,stage=document.querySelector('#detail');
 requireState(['idle','static','reduced'].includes(expected),'Choose idle, reduced or static');
 requireState(!document.hidden&&innerWidth>760&&r?.visible,'A visible desktop stage is required');
 requireState(r?.detail?.asset?.id===id&&ui.state.selected===id&&stage?.dataset.state==='ready','Selected detail has not reached its first ready frame');
 requireState(/^[a-f0-9]{64}$/.test(sha256)&&view.entry.sha256===sha256,'The live model differs from the expected revision');
 requireState(!r.hover?.model,'Move the pointer off the wheel to isolate the selected stage');
 const clip=view.entry.idle?.name;
 requireState(expected==='static'?!clip:clip==='Idle','Selected file lacks the expected static/Idle content');
 requireState(expected==='reduced'?matchMedia('(prefers-reduced-motion: reduce)').matches:
    expected==='static'||!matchMedia('(prefers-reduced-motion: reduce)').matches,'Motion preference differs from this case');
 const root=view.authoredRoot,readPixels=detailPixels(r),camera=()=>[
   ...view.camera.position.toArray(),...view.camera.quaternion.toArray(),view.camera.zoom,...view.camera.projectionMatrix.elements,
   ...view.model.position.toArray(),...view.model.quaternion.toArray()
 ];
 const startTurn=view.orientation.quaternion.clone();
 const startPose=pose(root),startCamera=camera(),startPixels=readPixels(),frames=r.stats.frames;
 let movement=0,turn=0,cameraDrift=0,pixels=0;
 for(let i=0;i<9;i++){
   await delay(190);
   requireState(!document.hidden&&r.visible&&view.authoredRoot===root,'Stage lost foreground or its model changed');
   turn=Math.max(turn,startTurn.angleTo(view.orientation.quaternion));
  movement=Math.max(movement,delta(startPose,pose(root)));cameraDrift=Math.max(cameraDrift,delta(startCamera,camera()));
   pixels=Math.max(pixels,changedPixels(startPixels,readPixels()));
 }
 const draws=r.stats.frames-frames;
 requireState(cameraDrift<1e-7,'The camera or floor-relative layout moved during idle');
 if(expected!=='reduced')requireState(r.autoTurn&&turn>1e-4,'With Auto-rotate enabled the inspection pivot must slowly turn');
 if(expected==='idle'){
   requireState(movement>1e-7&&pixels>0&&draws>=2,'Idle must move the actual model and visibly change the right-hand canvas');
 }else if(expected==='static'){
   requireState(movement<1e-7&&pixels>0&&draws>=2,'Static source pose must stay fixed while the exhibit slowly turns');
 }else{
   requireState(movement<1e-7&&turn<1e-7&&pixels===0,'A reduced-motion specimen moved');
   requireState(draws<4,'A still detail kept redrawing without interaction');
 }
 return {id,sha256,expected,clip:clip||null,draws,frameWindow:await frameWindow(r),maxPoseChange:movement,turnRadians:turn,maxCameraDrift:cameraDrift,maxChangedPixels:pixels};
}
export async function checkDesktopIdle({id,sha256,expected,switchTo}){
 const ui=window.__preview;
 requireState(ui?.renderer,'Open the desktop gallery first');
 const first=await sample({id,sha256,expected});
 if(!switchTo)return first;
 requireState(switchTo.id!==id,'Choose a different model for reselection');
 const previousRoot=ui.renderer.detail.authoredRoot;
 await ui.choose(switchTo.id);
 requireState(ui.renderer.detail.authoredRoot!==previousRoot,'Previous live mount survived reselection');
 const detached=pose(previousRoot),next=await sample(switchTo);
 requireState(delta(detached,pose(previousRoot))===0,'A detached model kept animating');
 return {first,next,previousPoseStopped:true};
}


/** Hover the selected specimen's wheel row, wait for the turntable to rotate, then call this.
 * The mesh transforms below exclude both inspection pivots and the wheel's intentional orbit.
 */
export async function checkDualDesktopIdle({id,sha256}){
 const r=window.__preview?.renderer,h=r?.hover,d=r?.detail;
 requireState(!document.hidden&&r?.visible&&h?.turnStarted!=null&&h?.asset?.id===id&&d?.asset?.id===id,'Hover the currently selected specimen until both views are active');
 requireState(d.entry?.sha256===sha256&&h.entry?.sha256===sha256&&d.entry?.idle?.name==='Idle','Both views must show the same pinned Idle asset');
 const refs=root=>{const set=new Set();root.traverse(o=>{
  set.add(o);if(o.morphTargetInfluences)set.add(o.morphTargetInfluences);
  if(o.isSkinnedMesh){set.add(o.skeleton);for(const bone of o.skeleton.bones)set.add(bone);}
 });return set;};
 const detailRefs=refs(d.authoredRoot);
 for(const item of refs(h.authoredRoot))requireState(!detailRefs.has(item),'Wheel and detail share mutable rig state');
 const left=pose(h.authoredRoot),right=pose(d.authoredRoot);
 const camera=d.camera.matrixWorld.toArray();
 let leftMovement=0,rightMovement=0,timelineDifference=0;
 for(let i=0;i<8;i++){
  await delay(170);requireState(!document.hidden&&r.hover===h&&h.turnStarted!=null,'Hover or visible measurement interrupted');
  const l=pose(h.authoredRoot),rr=pose(d.authoredRoot);
  leftMovement=Math.max(leftMovement,delta(l,left));rightMovement=Math.max(rightMovement,delta(rr,right));
  const leftChange=l.map((x,j)=>x-left[j]),rightChange=rr.map((x,j)=>x-right[j]);
  timelineDifference=Math.max(timelineDifference,delta(leftChange,rightChange));
  requireState(delta(camera,d.camera.matrixWorld.toArray())<1e-7,'Wheel rotation moved the selected camera');
 }
 requireState(leftMovement>1e-7&&rightMovement>1e-7&&timelineDifference>1e-7,'Both poses must advance on independent timelines');
 return {id,sha256,leftMovement,rightMovement,timelineDifference,independentRig:true,frameWindow:await frameWindow(r)};
}

/** Start in the foreground, actually switch to a second tab and return after a second.
 * Await the returned promise after bringing the original tab back to the foreground.
 */
export function observeDocumentVisibility({id,sha256}){
 const r=window.__preview?.renderer,d=r?.detail;
 requireState(!document.hidden&&d?.asset?.id===id&&d.entry?.sha256===sha256&&d.entry?.idle?.name==='Idle','A visible, animated specimen is required');
 requireState(!r.hover?.model,'Move the pointer off the wheel before checking tab visibility');
 return new Promise((resolve,reject)=>{
  let hidden=null,midway=null,timer=null;
  const sample=()=>({time:performance.now(),pose:pose(d.authoredRoot),draws:r.stats.frames});
  const cleanup=()=>{document.removeEventListener('visibilitychange',changed);clearTimeout(timer);};
  const changed=()=>{
   if(document.hidden){
    hidden=sample();midway=null;
    timer=setTimeout(()=>{if(document.hidden)midway=sample();},120);
   }else if(hidden){
    const visible=sample();cleanup();
    requestAnimationFrame(async()=>{
     try{
      const first=sample(),ms=visible.time-hidden.time;
      requireState(ms>=800,'Keep the other tab visible for at least one second');
      requireState(midway&&midway.draws===hidden.draws&&delta(midway.pose,hidden.pose)===0,'Could not verify the model remained stopped in a real background tab');
      const firstFrameJump=delta(hidden.pose,first.pose);
      requireState(delta(visible.pose,hidden.pose)===0&&firstFrameJump<1e-7,'The clip skipped hidden time on return');
      await delay(450);
      const resumed=sample(),resumedDelta=delta(resumed.pose,first.pose);
      requireState(!document.hidden&&resumedDelta>1e-7&&resumed.draws>first.draws,'Idle did not resume on return to the foreground');
      resolve({id,sha256,renderer:r.constructor.name,time:new Date().toISOString(),hiddenMs:ms,
       sampledHiddenMs:midway.time-hidden.time,backgroundDraws:midway.draws-hidden.draws,
       firstFrameJump,resumedDelta,resumedDraws:resumed.draws-first.draws});
     }catch(error){reject(error);}
    });
   }
  };
  document.addEventListener('visibilitychange',changed);
 });
}
