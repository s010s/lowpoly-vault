// Exercise the real inline SSG poster block under old→new browser image state.
// The browser regression separately verifies actual pixels before enhancement.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../startup.js',import.meta.url),'utf8');
const start=source.indexOf("  const image=root.querySelector('#detail-poster');"),end=source.indexOf("  setText('title'",start);assert(start>=0&&end>start);
const block=source.slice(start,end),base='https://example.test/vault/';
function init({selected='b.webp',original='a.webp',cached=false}={}){
 const events=new Map(),old=new URL(original,base).href,next=new URL(selected,base).href;
 let src=old,assignments=0;const img={currentSrc:old,complete:true,naturalWidth:1536,style:{},alt:'',get src(){return src;},set src(value){assignments++;src=new URL(value,base).href;if(cached){this.currentSrc=src;this.complete=true;this.naturalWidth=1536;}else{this.complete=false;}},addEventListener(type,fn){events.set(type,fn);},removeEventListener(type,fn){if(events.get(type)===fn)events.delete(type);}};
 vm.runInNewContext(block,{root:{querySelector:()=>img},selected:{dataset:{poster:selected},getAttribute:()=> 'selected title'},document:{baseURI:base},URL});
 return {img,events,old,next,get assignments(){return assignments;}};
}
const changed=init();assert.equal(changed.img.style.visibility,'hidden');assert.equal(changed.img.currentSrc,changed.old);assert.equal(changed.img.alt,'selected title');changed.img.complete=true;changed.events.get('load')();assert.equal(changed.img.style.visibility,'hidden','late old resource may not reappear');changed.img.currentSrc=changed.next;changed.img.naturalWidth=0;changed.events.get('load')();assert.equal(changed.img.style.visibility,'hidden','failed new image may not reveal stale pixels');changed.img.naturalWidth=1536;changed.events.get('load')();assert.equal(changed.img.style.visibility,'visible');assert.equal(changed.events.has('load'),false);
const fast=init({selected:'a.webp'});assert.equal(fast.assignments,0);assert.equal(fast.img.style.visibility,undefined,'matching SSG poster stays usable immediately');const cached=init({cached:true});assert.equal(cached.img.style.visibility,'visible','matching already-loaded cache is revealed immediately');console.log('SSG poster identity: stale pending/late/error stay hidden, exact arrival/cache reveal, matching native unchanged.');
