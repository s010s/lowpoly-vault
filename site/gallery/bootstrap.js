import shell from './shell.html?raw';
import {loadGalleryCatalog} from './catalog-source.js';
import {requestedGalleryOwner,restoreGalleryStaticOwner,trustedNativeOwnerHeader,explicitOwnerMount,canAdoptNativeOwner} from './pilot-production-core.js';
// Retain the useful, real SSG document if the catalog or enhancement fails.
const previous=[...document.body.childNodes];
const previousTheme=document.documentElement.dataset.theme;
const guardedOwner=requestedGalleryOwner(location.href);
const nativeReleaseTrusted=trustedNativeOwnerHeader(document,import.meta.env?.VITE_RELEASE_CATALOG_TOKEN);
let adoptedNative=null,adoptedMarker=null;
const loadingStyle=document.createElement('style');loadingStyle.textContent='body.gallery-loading > :not(#static-route-content){display:none!important}';document.head.append(loadingStyle);document.body.classList.add('gallery-loading');
try {
  // The linked preview already uses the approved gallery composition. Keep it
  // usable while code, CSS or catalog is delayed; swap only when ready.
  // The module has no DOM side effects until mountGallery is called below.
  // Wide layouts open 3D automatically. Overlap its download with the catalog
  // while allowing the native preview to become interactive independently.
  if(matchMedia('(min-width:761px)').matches){
    void import('./detail-renderer.js').catch(()=>{ /* Selection handles a failed renderer. */ });
  }
  const [{mountGallery},loaded]=await Promise.all([import('./main.js'),loadGalleryCatalog()]);
  const ownerMount=explicitOwnerMount(guardedOwner,loaded);if(!ownerMount.allow)throw Error('Selected model release unavailable');
  const exactOwner=ownerMount.asset;
  const native=document.querySelector('#static-route-content'),pic=native?.querySelector('#detail-poster');
  const canAdopt=canAdoptNativeOwner(guardedOwner,exactOwner,native,pic,location.href,nativeReleaseTrusted);
  if(canAdopt){adoptedNative=pic;adoptedMarker=document.createComment('native-current-owner-image');pic.replaceWith(adoptedMarker);}
  if(guardedOwner){document.documentElement.dataset.pilotOwnerRequest=guardedOwner;document.documentElement.dataset.pilotOwnerPending='true';document.documentElement.dataset.pilotMediaPending='true';}
  const fragment=document.createElement('template');fragment.innerHTML=shell;
  document.dispatchEvent?.(new Event('gallery-mount'));
  document.body.replaceChildren(fragment.content.cloneNode(true));
  if(adoptedNative){adoptedNative.onload=adoptedNative.onerror=null;document.querySelector('#detail-poster').replaceWith(adoptedNative);}
  if(guardedOwner){for(const node of document.querySelectorAll('.workspace .heading,.workspace .download-card')){node.inert=true;node.setAttribute('aria-hidden','true');}const pending=document.querySelector('#pilot-owner-status');if(pending)pending.textContent=document.documentElement.lang==='zh-CN'?'正在准备当前模型预览…':'Preparing the selected preview…';}
  document.body.dataset.gallery='approved-v55';document.body.classList.remove('gallery-loading');loadingStyle.remove();
  await mountGallery();document.body.classList.remove('gallery-loading');loadingStyle.remove();
} catch(error) {
  console.error('Gallery enhancement unavailable',error);
  if(adoptedNative&&adoptedMarker)adoptedMarker.replaceWith(adoptedNative);
  document.body.replaceChildren(...previous);
  document.dispatchEvent?.(new Event('gallery-restore'));
  delete document.body.dataset.gallery;document.head.append(loadingStyle);document.body.classList.add('gallery-loading');
  if(guardedOwner){document.documentElement.dataset.pilotOwnerRequest=guardedOwner;document.documentElement.dataset.pilotOwnerPending='true';document.documentElement.dataset.pilotMediaPending='true';restoreGalleryStaticOwner(document.querySelector('#static-route-content'),document,guardedOwner,{nativeReleaseTrusted});}
  if(previousTheme)document.documentElement.dataset.theme=previousTheme;
  document.querySelector('#static-route-content')?.removeAttribute('hidden');
  const status=document.createElement('p');status.setAttribute('role','status');status.className='gallery-load-error';
  status.textContent=document.documentElement.lang==='zh-CN'?'交互视图暂不可用，仍可打开模型详情并下载文件。':'The interactive view is unavailable. You can still open model details and download their files.';
  document.querySelector('#static-route-content')?.append(status);
}
