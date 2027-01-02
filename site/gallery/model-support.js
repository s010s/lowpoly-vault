// A reviewed support origin is asset-specific, not inferred from arbitrary
// low vertices (tails, fins, rocks and flat surfaces have ambiguous supports).
// This bird's paired-foot patch is measured in the authored GLB axes/meters.
// Both the catalog digest and the fetched bytes must match the reviewed source.
export const MEASURED_SUPPORTS=Object.freeze({
 confuciusornis:Object.freeze({
  sha256:'264383f0cca9b772479d93037f83c4084a6feabefd26d0285278e6a539f16bdb',
  point:Object.freeze([0,0,.013363168574869633]),
  min:Object.freeze([-.07154838740825653,0,-.3529999852180481]),
  max:Object.freeze([.07154838740825653,.21907636523246765,.125]),
  reason:'Midpoint of the paired feet support patch; excludes the long rear tail.'
 })
});
export function needsSupportDigest(asset){return !!MEASURED_SUPPORTS[asset.id];}
export function measuredSupport(asset,entry){
 const rule=MEASURED_SUPPORTS[asset.id];
 if(!rule||asset.sha256?.glb!==rule.sha256||entry.sha256!==rule.sha256)return null;
 const min=entry.box.min.toArray(),max=entry.box.max.toArray();
 if(min.some((v,i)=>Math.abs(v-rule.min[i])>1e-7)||max.some((v,i)=>Math.abs(v-rule.max[i])>1e-7))return null;
 return rule;
}

// True fixed sole patches measured from #514 idle-r002. Both E identities and
// rest bounds must match; the 145 authored Idle keys leave all four sole patches
// invariant. Do not infer feet for flying/aquatic/static or unreviewed assets.
export const MEASURED_FOOT_CONTACTS=Object.freeze({
 camarasaurus:Object.freeze({
  sha256:'ceed9c8f1311b9de65cba72fd32ff5a1dc09b9579045a7d276fceea954494682',
  min:Object.freeze([-1.6180503368377686,0,-7.5]),
  max:Object.freeze([1.6180503368377686,5.202435493469238,7.5]),
  groups:Object.freeze({
   'x-z-':Object.freeze({minY:.018935613334178925,count:23}),
   'x-z+':Object.freeze({minY:0,count:18}),
   'x+z-':Object.freeze({minY:.005206093192100525,count:20}),
   'x+z+':Object.freeze({minY:0,count:30})
  })
 })
});
// Additional reviewed revision only. The original registration and public API remain intact.
const REVIEWED_FOOT_CONTACT_REVISIONS=Object.freeze({
 camarasaurus:Object.freeze({
  '9f00fdabaaef6c98be0a5a5a2aef31d741492fac82ebf0f284702bbad5d5c8f9':Object.freeze({sha256:'9f00fdabaaef6c98be0a5a5a2aef31d741492fac82ebf0f284702bbad5d5c8f9',min:Object.freeze([-1.6180503368377686,0,-7.5]),max:Object.freeze([1.6180503368377686,5.202435493469238,7.5]),groups:Object.freeze({
    'x-z-':Object.freeze({"minY":0.018935613334178925,"count":23}),
    'x-z+':Object.freeze({"minY":0,"count":18}),
    'x+z-':Object.freeze({"minY":0.005206093192100525,"count":20}),
    'x+z+':Object.freeze({"minY":0,"count":30})
   })})
 })
});
export function measuredFootContactRule(asset,entry){
 const original=MEASURED_FOOT_CONTACTS[asset?.id];
 const raw=asset?.sha256?.glb;
 const rule=raw===original?.sha256?original:REVIEWED_FOOT_CONTACT_REVISIONS[asset?.id]?.[raw];
 if(!rule||asset?.sha256?.glb!==rule.sha256||entry?.sha256!==rule.sha256)return null;
 const min=entry.box.min.toArray(),max=entry.box.max.toArray();
 if(min.some((v,i)=>Math.abs(v-rule.min[i])>1e-7)||max.some((v,i)=>Math.abs(v-rule.max[i])>1e-7))return null;
 return rule;
}
