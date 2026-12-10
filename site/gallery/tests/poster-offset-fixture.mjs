import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import postcss from 'postcss';

// Panel sizes in the geometry tests are independent of the outer desktop viewport.
// Read the two raster-layer selectors and the container-unit declaration from the
// shipped stylesheet so the reference projection never calls the WebGL shift code.
const sheet=postcss.parse(await readFile(new URL('../style.css',import.meta.url),'utf8'));
let rule;
sheet.walkRules(selector=>{
 if(selector.selectors.some(value=>value.startsWith('#detail-poster[src*=')&&value.includes('/idle-v1/waptia/'))){
  assert(!rule,'ambiguous narrow desktop poster rule');rule=selector;
 }
});
assert(rule,'missing narrow desktop poster rule');
assert.equal(rule.parent.name,'media');
assert.match(rule.parent.params,/^\(min-width:\s*761px\)$/);
const path=rule.selectors.map(v=>v.match(/^#detail-poster\[src\*="([^"]+)"\]$/)?.[1]).find(Boolean);
const digest=rule.selectors.map(v=>v.match(/^#detail-poster\[data-glb-sha="([a-f0-9]{64})"\]$/)?.[1]).find(Boolean);
assert(path&&digest);
assert.deepEqual(new Set(rule.selectors),new Set([`#detail-poster[src*="${path}"]`,`#detail-poster[data-glb-sha="${digest}"]`,`.continuity-same-source[data-glb-sha="${digest}"]`]));
const declaration=rule.nodes.find(n=>n.prop==='transform')?.value;
const parsed=declaration?.match(/^translateX\(calc\((-?[\d.]+)cqmin\s*\+\s*clamp\(([\d.]+)px,\s*([\d.]+)cqh\s*-\s*([\d.]+)cqw,\s*([\d.]+)cqmin\)\)\)$/);
assert(parsed,'unrecognized poster translation; check its CSS geometry');
const [base,floor,heightTerm,widthTerm,cap]=parsed.slice(1).map(Number);
assert.equal(base,-6);
export function adjustedPoster(asset){
 const selected=asset.sha256?.glb===digest;
 assert.equal(selected,('/'+asset.galleryPosters?.detail).includes(path),asset.id+' poster path and correction digest must identify the same revision');
 return selected;
}
export function desktopPosterX(asset,width,height){
 const short=Math.min(width,height);
 if(!adjustedPoster(asset))return -.06*short;
 return base*short/100+Math.min(cap*short/100,Math.max(floor,heightTerm*height/100-widthTerm*width/100));
}
