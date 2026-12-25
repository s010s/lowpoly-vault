import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {PreviewRenderer} from '../renderer.js';

const setup=t=>{
 const old=new Map();
 for(const name of ['document','innerWidth','innerHeight','devicePixelRatio','matchMedia']){
  old.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:null});
 }
 t.after(()=>{for(const [name,desc]of old){if(desc)Object.defineProperty(globalThis,name,desc);else delete globalThis[name];}});
 globalThis.innerWidth=1280;globalThis.innerHeight=900;globalThis.devicePixelRatio=1;globalThis.matchMedia=()=>({matches:false});
 globalThis.document={hidden:false,body:{classList:{contains:()=>false}}};
 let bounds={left:330,top:64,width:950,height:836,right:1280,bottom:900},ratio=1,logicalW=1280,logicalH=900;
 const calls=[];let scissor=false;
 const gpu={domElement:{style:{},width:1280,height:900},getPixelRatio:()=>ratio,getSize:v=>v.set(logicalW,logicalH),setPixelRatio:v=>{ratio=v;calls.push(['ratio',v]);},setSize:(w,h)=>{logicalW=w;logicalH=h;gpu.domElement.width=Math.round(w*ratio);gpu.domElement.height=Math.round(h*ratio);calls.push(['size',w,h]);},setScissorTest:v=>{scissor=v;},setScissor:(...a)=>calls.push(['scissor',...a]),setViewport:(...a)=>calls.push(['viewport',...a]),setClearColor(){},clear:(...a)=>calls.push(['clear',scissor,...a]),clearDepth:()=>calls.push(['depth',scissor])};
 const view=(model=true)=>({model:model?{}:null,asset:{id:'fixture'},camera:new THREE.PerspectiveCamera(38,1,.01,100),shadowViewport:{value:new THREE.Vector4()},screenShift:0,screenShiftY:0});
 const r=Object.create(PreviewRenderer.prototype);Object.assign(r,{renderer:gpu,host:{dataset:{modelId:'fixture'},getBoundingClientRect:()=>bounds},stats:{frames:0},visible:true,pageBackdrop:true,detail:view(),backdrop:{...view(false),isBackdrop:true},shortLandscapeFit:{matches:false},renderScenePasses(v){calls.push(['paint',v===this.detail?'detail':'backdrop']);},acknowledgeDetailFrame(){calls.push(['ack']);}});
 r.resizeCamera=function(...a){calls.push(['projection',a[0]===r.detail?'detail':'backdrop']);return PreviewRenderer.prototype.resizeCamera.apply(r,a);};
 return {r,calls,setBounds:v=>bounds=v};
};

test('stable public right RAF clears its own color/depth exactly, not whole canvas; projection reused',t=>{
 const {r,calls}=setup(t);
 r.draw();
 assert.deepEqual(calls.filter(c=>c[0]==='clear'),[['clear',false,true,true,true]]);
 assert.deepEqual(calls.filter(c=>c[0]==='depth'),[['depth',true]]);
 assert.equal(calls.filter(c=>c[0]==='projection').length,1);
 calls.length=0;r.draw(false,true);
 assert.deepEqual(calls.filter(c=>c[0]==='clear'),[['clear',true,true,true,true]]);
 assert.equal(calls.filter(c=>c[0]==='depth').length,0);
 assert.equal(calls.filter(c=>c[0]==='projection').length,0);
 assert.deepEqual(calls.filter(c=>c[0]==='paint'),[['paint','detail']]);
 assert.equal(calls.filter(c=>c[0]==='ack').length,1);
 calls.length=0;r.detail.camera.zoom=1.3;r.detail.camera.updateProjectionMatrix();r.draw(false,true);
 assert.equal(calls.filter(c=>c[0]==='projection').length,1,'changed camera matrix causes exact refit');
});
test('resize, moved rectangle and explicit clear invalidate partial paint; no archive regression',t=>{
 const {r,calls,setBounds}=setup(t);r.draw();calls.length=0;
 setBounds({left:340,top:64,width:940,height:836,right:1280,bottom:900});r.draw(false,true);
 assert.deepEqual(calls.filter(c=>c[0]==='clear'),[['clear',false,true,true,true]]);
 calls.length=0;globalThis.devicePixelRatio=1.5;r.draw(false,true);
 assert.ok(calls.some(c=>c[0]==='ratio'&&c[1]===1.5));assert.deepEqual(calls.filter(c=>c[0]==='clear'),[['clear',false,true,true,true]]);
 calls.length=0;r.clearDetailPixels();assert.equal(r.lastDetailPaintRect,null);calls.length=0;r.draw(false,true);
 assert.deepEqual(calls.filter(c=>c[0]==='clear'),[['clear',false,true,true,true]]);
 r.pageBackdrop=false;calls.length=0;r.draw(false,true);
 assert.deepEqual(calls.filter(c=>c[0]==='paint'),[['paint','backdrop'],['paint','detail']]);
 assert.equal(calls.filter(c=>c[0]==='projection').length,2);
});
test('hover-only redraw never repaints right except backing change; hover end keeps it',t=>{
 const {r,calls}=setup(t);r.draw();calls.length=0;r.draw(true);
 assert.equal(calls.filter(c=>c[0]==='paint').length,0);assert.equal(calls.filter(c=>c[0]==='clear').length,0);
 globalThis.innerWidth=1300;calls.length=0;r.draw(true);
 assert.ok(calls.some(c=>c[0]==='size'));assert.deepEqual(calls.filter(c=>c[0]==='paint'),[['paint','detail']]);
 const flags=[];r.draw=flag=>flags.push(flag);r.disposeView=()=>{};r.hoverToken=0;
 r.hover={};r.stopHover();r.pageBackdrop=false;r.hover={};r.stopHover();
 assert.deepEqual(flags,[true,false]);
});
