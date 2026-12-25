import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { modelShortName, modelSearchAliases, duplicateZhNames, disambiguatedName } from '../presentation-labels.js';
import { filterItems } from '../state.js';
import { galleryStartupContent } from '../startup.mjs';
import { routeHref } from '../../routes.js';

const published = [
 ['thamnopora','Thamnopora','灌木孔珊瑚属','Thamnopora','枝状珊瑚'],
 ['opabinia','Opabinia','欧巴宾虫','Opabinia','五眼古生动物'],
 ['canadaspis','Canadaspis','加拿大盾虫','Canadaspis','甲壳底栖动物'],
 ['gastornis','Diatryma gigantea','Diatryma 巨鸟','Diatryma gigantea','Diatryma gigantea（始新世巨鸟）'],
 ['fern-cluster','Ground Fern Cluster','地被蕨丛','Fern cluster','地表蕨丛'],
 ['conifer-tree','Conifer tree','针叶树','Airy conifer','疏枝针叶树'],
 ['waptia','Waptia','瓦普塔虾','Waptia','瓦普塔虾'],
 ['fenestella','Fenestella','窗格苔藓虫属','Fenestella','窗格扇苔藓动物'],
 ['syringopora','Syringopora','笛管珊瑚属','Syringopora','笛管珊瑚'],
];
const fixtures = published.map(([id,en,zh]) => ({id,name:{en,zh},category:'marine',glb:`assets/${id}.glb`,blend:`assets/${id}.blend`,preview:`gallery/${id}.webp`,triangles:1000,sha256:{glb:'0'.repeat(64)},description:{en:'',zh:''}}));
for(const [id,en,zh,oldEn,oldZh] of published) {
 const item=fixtures.find(a=>a.id===id);
 assert.equal(modelShortName(item,'zh-CN'),zh);
 assert.equal(modelShortName(item,'en'),en);
 assert.deepEqual(modelSearchAliases(item),[oldEn,oldZh]);
 for(const q of [en,zh,oldEn,oldZh]) assert(filterItems(fixtures,q).some(a=>a.id===id),`Missing old or current search name: ${id} ${q}`);
}
assert.equal(modelShortName({id:'thamnopora',name:'An exact catalog string'},'zh-CN'),'An exact catalog string');
assert.equal(modelShortName({id:'thamnopora',name:{zh:'',en:'Exact Latin'}},'zh-CN'),'Exact Latin');
assert.equal(modelShortName({id:'thamnopora',name:{zh:'当前中文',en:' '}},'en'),'当前中文');
assert.equal(modelShortName({id:'thamnopora',name:{zh:' ',en:''}},'zh-CN'),'枝状珊瑚','Legacy fallback only when published names are missing');
assert.equal(modelShortName({id:'unknown'},'en'),'unknown');
assert.equal(modelShortName({id:'constructor'},'en'),'constructor','Prototype keys are not alias records');
assert.deepEqual(modelSearchAliases({id:'unknown'}),[]);
const aliasCopy=modelSearchAliases(fixtures[0]);aliasCopy[1]='mutated';assert.equal(modelSearchAliases(fixtures[0])[1],'枝状珊瑚','Returned aliases cannot mutate fallback vocabulary');
const duplicates=[{id:'other',name:{zh:'灌木孔珊瑚属',en:'Different genus'}},fixtures[0]];const dupes=duplicateZhNames(duplicates);
assert(dupes.has('灌木孔珊瑚属'));assert.equal(disambiguatedName(fixtures[0],'zh-CN',dupes),'灌木孔珊瑚属 · Thamnopora');assert.equal(disambiguatedName(fixtures[0],'en',dupes),'Thamnopora');assert.equal(disambiguatedName(fixtures[0],'zh-CN',new Set()),'灌木孔珊瑚属');

// Real native SSG generator feeds both the initial H1 and parser-time row title,
// not an unrelated mock HTML formatter. The same label functions drive main.js.
const shell=await readFile(new URL('../shell.html',import.meta.url),'utf8');
const startup={header:shell.match(/<header[\s\S]*?<\/header>/)[0],resources:{posters:{},files:[]}};
for(const lang of ['zh-CN','en']){
 const html=galleryStartupContent(fixtures,{lang,base:'/lowpoly-vault/'},startup);
 const locale=lang==='zh-CN'?'zh':'en',first=fixtures[0];
 assert(html.includes(`<h1 id="title">${first.name[locale]}</h1>`),'Initial h1 must use published name');
 for(const a of fixtures){
  const row=html.match(new RegExp(`<a class="slot"[^>]*data-id="${a.id}"[^>]*>[\\s\\S]*?<\\/a>`))?.[0];assert(row,`Missing startup row ${a.id}`);
  assert(row.includes(`data-title="${a.name[locale]}"`),`Parser-time title must use published name ${a.id}`);
  assert(row.includes(`<strong>${a.name[locale]}</strong>`),`Visible native row must use published name ${a.id}`);
  assert(row.includes(`href="${routeHref({type:'detail',id:a.id,lang},'/lowpoly-vault/')}"`),`Stable slug ${a.id}`);
 }
 if(lang==='zh-CN')assert(!html.includes('data-title="枝状珊瑚"'),'Legacy alias must not leak into native title');
}
console.log('PASS formal catalog bilingual names override legacy labels everywhere, legacy search aliases retained, missing-name and duplicate disambiguation safe, native SSG initial/row/title routes coherent.');
