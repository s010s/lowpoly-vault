/** One cancellable hover intent; recovery is event-driven, never a retry loop. */
export class HoverIntent {
  constructor({hit, enabled, ready, idle, create, delay=300,
    schedule=fn=>setTimeout(fn,delay), cancel=id=>clearTimeout(id),
    frame=typeof globalThis.requestAnimationFrame==='function'?fn=>globalThis.requestAnimationFrame(fn):null,
    cancelFrame=id=>globalThis.cancelAnimationFrame?.(id),painted=()=>null}) {
    Object.assign(this,{hit,enabled,ready,idle,create,schedule,cancel,frame,cancelFrame,painted});
    this.point=null;this.request=null;this.timer=null;this.row=null;
    this.scrollGeneration=0;this.paintedGeneration=0;this.paintGate=null;
  }
  pointer(event) {
    if(event.pointerType==='touch'){this.clear();return;}
    this.point={x:event.clientX,y:event.clientY};this.refresh();
  }
  target() { return this.point&&this.enabled()&&this.idle()?this.hit(this.point):null; }
  scroll() {this.scrollGeneration++;this.pause();}
  pause() {
    if(this.timer!==null)this.cancel(this.timer);
    this.timer=null;this.row=null;
    const gate=this.paintGate;this.paintGate=null;if(gate?.frame!=null)this.cancelFrame(gate.frame);
    const request=this.request;this.request=null;request?.session?.stop();
  }
  clear() { this.point=null;this.pause(); }
  refresh() {
    const row=this.target();
    if(!row||!this.ready()){this.pause();return;}
    if(this.row===row)return;
    this.pause();this.row=row;
    this.timer=this.schedule(()=>{this.timer=null;this.afterDwell(row);});
  }
  afterDwell(row) {
    if(this.row!==row||this.target()!==row||!this.ready()){this.pause();return;}
    const generation=this.scrollGeneration;
    if(generation===this.paintedGeneration||!this.frame){void this.start(row);return;}
    // The newest visible thumbnails have already settled before the ordinary
    // dwell. After a scroll only, let two browser rendering opportunities pass
    // before giving the stationary pointer's secondary GLB a GPU turn.
    // A moving right specimen must also have submitted two real detail draws.
    // Ordinary deliberate hover, explicit selection and static right views keep
    // their own behavior. Native rAF and current intent own this cancellable gate.
    const gate={generation,row,frame:null,boundaries:0,painted:this.painted()};this.paintGate=gate;
    const tick=()=>{
      if(this.paintGate!==gate)return;
      gate.frame=null;
      if(this.scrollGeneration!==generation||this.row!==row||this.target()!==row||!this.ready()){this.pause();return;}
      gate.boundaries++;
      const current=this.painted();
      const rightReady=gate.painted==null||current==null||current>=gate.painted+2;
      if(gate.boundaries<3||!rightReady){gate.frame=this.frame(tick);return;}
      this.paintGate=null;this.paintedGeneration=generation;void this.start(row);
    };
    gate.frame=this.frame(tick);
  }
  async start(row) {
    if(this.row!==row||this.target()!==row||!this.ready()){this.pause();return;}
    const request={session:null};this.request=request;
    const valid=()=>this.request===request&&this.row===row&&this.target()===row&&this.ready();
    let active=false;
    try {
      const session=request.session=this.create(row);
      if(!await session.prepare()||!valid())return;
      session.ready();
      if(await session.reveal()&&valid()){session.animate();active=true;}
    } catch { /* Keep the poster on load/reveal failure; retry only on new intent. */ }
    finally {
      // A cancelled promise cannot stop or reveal a newer request.
      if(this.request===request){
        if(!valid())this.pause();
        else if(!active){this.request=null;request.session?.stop();}
      }
    }
  }
}

/** Hit-test current geometry, not the row that happened to receive pointermove. */
export function hoverRowAt(document,wheel,slots,{x,y}) {
  const bounds=wheel.getBoundingClientRect();
  if(!wheel.clientHeight||x<bounds.left||x>=bounds.right||y<bounds.top||y>=bounds.bottom)return null;
  const row=document.elementFromPoint(x,y)?.closest('.slot');
  return row?.isConnected&&row.parentElement===slots?row:null;
}
