/** Owner-scoped, local-only diagnostics. Never expose thrown values or change
 * error identity, loader behavior, or presentation. Not a telemetry surface. */
const reasons=new Set([
 'module-import-rejected','renderer-init-threw','webgl-construction-threw',
 'context-lost','context-unavailable','fetch-rejected','http-non-ok',
 'response-body-rejected','gltf-parse-rejected','resource-preparation-threw',
 'attach-threw','handoff-threw','initial-view-threw','first-draw-threw',
 'resource-rejected','select-rejected','unknown'
]);
const tags=new WeakMap();
const objectKey=error=>error!==null&&(typeof error==='object'||typeof error==='function');
const safe=reason=>reasons.has(reason)?reason:'unknown';
// Shared in-flight fetches may later be acquired by detail; tag the same
// exception without wrapping it or changing its name, code or stack.
export function tagDetailFailure(error,reason){
 if(objectKey(error)&&reasons.has(reason)&&!tags.has(error))tags.set(error,reason);
 return error;
}
export function detailFailureReason(error,fallback='unknown'){
 return (objectKey(error)?tags.get(error):null)||safe(fallback);
}
const attribute='data-lpv-3d-failure';
export function clearDetailFailure(stage){stage.removeAttribute(attribute);}
const coarse=new Set(['unknown','select-rejected','resource-rejected']);
export function recordDetailFailure(stage,error,{version,selectionVersion,ownerId,selectedId,ordinary,current=true,fallback='unknown'}){
 if(!current||!ordinary||version!==selectionVersion||ownerId!==selectedId||stage.dataset.modelId!==ownerId||stage.dataset.state!=='fallback')return false;
 // An aborted/stale transfer is not a rendering diagnosis. A thrown object
 // with an exotic name getter must not create a new failure.
 try{if(error?.name==='AbortError')return false;}catch{return false;}
 const next=detailFailureReason(error,fallback),previous=stage.getAttribute(attribute);
 if(previous?.startsWith('v1:')){
  const before=previous.slice(3);
  if(reasons.has(before)&&(!coarse.has(before)||coarse.has(next)))return false;
 }
 stage.setAttribute(attribute,'v1:'+next);
 return true;
}
