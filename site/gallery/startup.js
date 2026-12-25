/** Parser-time enhancement of real links; independent of the application bundle.
 * All content, geometry and downloads already exist if this script cannot run. */
(() => {
  const root=document.getElementById('static-route-content');
  if(!root?.classList.contains('gallery-static'))return;
  const wheel=root.querySelector('#wheel'),rows=[...root.querySelectorAll('.slot')];
  if(!wheel||!rows.length)return;
  // The arrival transition belongs to image UI state, never the WebGL renderer.
  // Completion/cancellation and a bounded fallback all leave the decoded image
  // opaque; no-JS, cached/no-transition and reduced-motion paths cannot stick.
  function revealDecodedThumbnail(image){
   image.dataset.thumbnailReveal='entering';
   if(!image.addEventListener){image.dataset.thumbnailReveal='settled';return;}
   let timer,frame,finished=false;
   const settle=()=>{if(finished)return;finished=true;clearTimeout(timer);if(frame)cancelAnimationFrame(frame);image.removeEventListener('transitionend',ended);image.removeEventListener('transitioncancel',ended);image.dataset.thumbnailReveal='settled';};
   const ended=event=>{if(event.target===image&&event.propertyName==='opacity')settle();};
   image.addEventListener('transitionend',ended);image.addEventListener('transitioncancel',ended);
   timer=setTimeout(settle,250);
   frame=requestAnimationFrame(()=>{frame=0;if(typeof image.getAnimations==='function'&&!image.getAnimations().some(animation=>animation.transitionProperty==='opacity'))settle();});
  }
  // Opt in only when this independent script runs: no-JS native links and
  // posters remain visible. Match the enhanced queue's decode-before-reveal gate.
  const generations=new WeakMap();
  for(const row of rows){
    const thumbnail=row.querySelector('.slot-image img');
    thumbnail.dataset.thumbnailState='pending';thumbnail.decoding='async';
    const fail=()=>{if(thumbnail.hasAttribute('src'))thumbnail.dataset.thumbnailState='error';};
    const loaded=()=>{
      if(thumbnail.dataset.thumbnailState!=='pending')return;
      thumbnail.dataset.thumbnailState='decoding';
      const generation=generations.get(thumbnail);
      try{Promise.resolve(thumbnail.decode?.()).then(()=>{
        if(generation===generations.get(thumbnail)&&thumbnail.dataset.thumbnailState==='decoding'){thumbnail.dataset.thumbnailState='ready';revealDecodedThumbnail(thumbnail);}
      },()=>{if(generation===generations.get(thumbnail))fail();});}catch{fail();}
    };
    thumbnail.addEventListener('load',loaded);thumbnail.addEventListener('error',fail);
    if(thumbnail.hasAttribute('src')&&thumbnail.complete){if(thumbnail.naturalWidth>0)loaded();else fail();}
  }
  const url=new URL(location.href),requested=url.searchParams.get('model');
  const requestedCategory=url.searchParams.get('category');
  const explicit=rows.find(row=>row.dataset.id===requested);
  const categoryMatch=!explicit&&requestedCategory&&requestedCategory!=='all'?rows.find(row=>row.dataset.category===requestedCategory):null;
  const selected=explicit||categoryMatch||rows.find(row=>row.dataset.selected==='true')||rows[0];
  const mobileDetail=!!explicit&&matchMedia('(max-width:760px)').matches;
  document.body.classList.toggle('mobile-detail',mobileDetail);
  const back=root.querySelector('#mobile-back');
  url.searchParams.delete('model');back.href=url.pathname+url.search;back.hidden=!mobileDetail;
  const setText=(id,value)=>{const node=root.querySelector('#'+id);if(node&&value!==undefined)node.textContent=value;};
  const previous=rows.find(row=>row.dataset.selected==='true');
  if(previous&&previous!==selected)previous.dataset.selected='false';
  selected.dataset.selected='true';
  selected.setAttribute('aria-current','true');
  const image=root.querySelector('#detail-poster');
  // A changed img.src may continue painting the previously decoded SSG image
  // until the new selection's pixels arrive. Never label that old animal as
  // the requested one. The original default/no-JS poster keeps its fast path.
  const expectedPoster=new URL(selected.dataset.poster,document.baseURI).href;
  const initialPoster=image.currentSrc||image.src;
  if(initialPoster!==expectedPoster){
    image.style.visibility='hidden';
    const reveal=()=>{
      if(image.currentSrc!==expectedPoster||!image.complete||!image.naturalWidth)return;
      image.style.visibility='visible';image.removeEventListener('load',reveal);
    };
    image.addEventListener('load',reveal);
    image.src=selected.dataset.poster;
    reveal(); // already decoded from the browser cache
  }
  image.alt=selected.getAttribute('aria-label');
  setText('title',selected.dataset.title);setText('subtitle',selected.dataset.subtitle);setText('triangles',selected.dataset.triangles);setText('dimensions',selected.dataset.dimensions);setText('dimensions-label',selected.dataset.dimensionsLabel);setText('file-size',selected.dataset.fileSize);
  const dlSize=root.querySelector('#download em');if(dlSize)dlSize.textContent=selected.dataset.fileSize==='—'?'':(selected.dataset.fileSize||'');
  const blendSize=root.querySelector('#blend em');if(blendSize)blendSize.textContent=selected.dataset.blendSize||'';
  for(const id of ['download','blend','info'])root.querySelector('#'+id).href=selected.dataset[id];
  // Native lazy loading fetches rows far outside the clipped wheel. Until the
  // full app mounts, observe this actual scrolling viewport with zero overscan.
  const visible=new Set();
  let scrolling=false,settleTimer=0;
  function startVisible(){
    scrolling=false;
    for(const thumbnail of visible)if(!thumbnail.hasAttribute('src'))thumbnail.src=thumbnail.dataset.src;
  }
  function leave(thumbnail){
    visible.delete(thumbnail);
    if(thumbnail.hasAttribute('src')&&thumbnail.dataset.thumbnailState!=='ready'){
      generations.set(thumbnail,(generations.get(thumbnail)||0)+1);
      thumbnail.dataset.thumbnailState='pending';
      thumbnail.removeAttribute('src');
    }
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)visible.add(target);else leave(target);
    }
    if(!scrolling)startVisible();
  },{root:wheel,rootMargin:'0px'});
  let lastNearest=-1;
  const paint=()=>{
    const index=wheel.scrollTop/128,nearest=Math.max(0,Math.min(rows.length-1,Math.round(index))),reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
    if(lastNearest!==nearest){
      if(lastNearest>=0)rows[lastNearest].dataset.nameVisible='false';
      rows[nearest].dataset.nameVisible='true';
      lastNearest=nearest;
    }
    // The center and the clipped viewport use the same fixed 128px row pitch.
    const radius=Math.ceil((wheel.clientHeight||0)/256)+2;
    for(let i=Math.max(0,nearest-radius);i<=Math.min(rows.length-1,nearest+radius);i++){
      const row=rows[i],distance=i-index,host=row.querySelector('.slot-image');
      host.style.transform=reduced?'none':`translateX(0px) scale(${.58+.42*Math.exp(-.65*distance*distance)})`;
      host.style.opacity=String(reduced?1:Math.max(.55,1-.1*Math.abs(distance)));
    }
  };
  if(!mobileDetail)wheel.scrollTop=rows.indexOf(selected)*128;
  root.dataset.startupInitialized='true';paint();
  const observe=()=>{if(!mobileDetail)for(const row of rows)observer.observe(row.querySelector('.slot-image img'));};observe();
  // Detached roots must not keep observing the entire native catalog.
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(paint):null;
  resize?.observe(wheel);
  document.addEventListener('gallery-restore',()=>{observe();resize?.observe(wheel);},{once:true});
  document.addEventListener('gallery-mount',()=>{observer.disconnect();resize?.disconnect();clearTimeout(settleTimer);scrolling=false;for(const thumbnail of visible)leave(thumbnail);},{once:true});
  let frame=0;
  wheel.addEventListener('scroll',()=>{scrolling=true;clearTimeout(settleTimer);settleTimer=setTimeout(startVisible,120);if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});},{passive:true});
})();
