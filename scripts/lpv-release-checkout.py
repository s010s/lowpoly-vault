#!/usr/bin/env python3
"""Exact active release checkout closure, lifted from proven shadow run 51581021700.
Only explicit helper decisions 20 (no sparse proof) and 21 (non-data) request
the original complete checkout. All other nonzero exits stop this release job.
No commits, remote writes, deployment, authentication, or production receipts.
"""
from pathlib import Path,PurePosixPath
import argparse,json,os,re,stat,subprocess,time,threading
P=argparse.ArgumentParser()
P.add_argument('--repo',type=Path,required=True)
P.add_argument('--head',required=True)
P.add_argument('--base',required=True)
P.add_argument('--out',type=Path,required=True)
A=P.parse_args();START=time.monotonic()
PHASE='preflight'
def phase(name,**counts):
 global PHASE
 PHASE=name
 print(json.dumps(dict(phase=name,elapsedSeconds=round(time.monotonic()-START,1),**counts)),flush=True)
FALLBACK_PROOF=20
FALLBACK_NONDATA=21
class ProofRejected(Exception):pass
def prove(ok,reason):
 if not ok:raise ProofRejected(reason)
ID_SHA=re.compile(r'[0-9a-f]{40}')
SAFE=re.compile(r'[A-Za-z0-9._/-]+')
HEAVY=('production/','qa/','experiments/','assets/additions/','assets/candidates/')
def dump(path,v):
 path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n',encoding='utf-8')
def g(*args,input=None):
 return subprocess.check_output(['git','-C',str(A.repo),*args],input=input,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
def git_json(T,path):
 # Missing in the immutable HEAD tree is an unsupported closure input; an
 # existing entry whose blob cannot be read is an operational failure.
 prove(path in T,'Structured input not tracked at HEAD: '+path)
 raw=g('show',A.head+':'+path)
 try:return json.loads(raw)
 except (json.JSONDecodeError,UnicodeDecodeError) as error:
  raise ProofRejected('Unrecognized structured JSON: '+path) from error
def pathok(p):
 return isinstance(p,str) and SAFE.fullmatch(p) and not p.startswith('/') and all(s not in ('','.','..') for s in p.split('/'))
def assetpath(p):
 prove(pathok(p) and p.startswith('assets/'),p)
 return p
def read_tree():
 prove(ID_SHA.fullmatch(A.head) and ID_SHA.fullmatch(A.base),'Invalid source endpoints')
 prove(g('rev-parse','HEAD').decode().strip()==A.head,'Source HEAD differs from requested commit')
 d={}
 for item in g('ls-tree','-r','-z',A.head).split(b'\0'):
  if not item:continue
  meta,p=item.split(b'\t',1);mode,kind,oid=meta.decode().split();p=p.decode('utf-8','strict')
  prove(p not in d,'Duplicate tracked path');d[p]=(mode,kind,oid)
 return d
def present_regular(path):
 try: st=path.lstat();return stat.S_ISREG(st.st_mode)
 except FileNotFoundError:return False
def minimal_patterns(allpaths,keep):
 # Collapse a complete tracked subtree into one anchored directory pattern.
 # Only safe literal paths are accepted; no glob injection from manifest.
 total={};selected={}
 for p in allpaths:
  parts=p.split('/')
  for i in range(1,len(parts)):
   key='/'.join(parts[:i]);total[key]=total.get(key,0)+1
   if p in keep:selected[key]=selected.get(key,0)+1
 result=set()
 for p in sorted(keep):
  parts=p.split('/')
  for i in range(1,len(parts)):
   key='/'.join(parts[:i])
   if total[key]==selected.get(key,0):
    result.add('/'+key+'/');break
  else:result.add('/'+p)
 return sorted(result)
def prove_web_profile(a,pins,flags):
 profiled='web_glb_profile' in a
 approved_web_sha='c2e67fe13422115fd8c74f6ad6c3f53dd48d26f09250f612792f3101f9c86833'
 raw_sha=pins.get('glb')
 prove(not isinstance(raw_sha,str) or raw_sha.strip().lower()!=approved_web_sha,'Approved sparse web carrier is forbidden in the raw GLB role')
 prove(not profiled or all(flags),'Explicit profile requires paired GLB role metadata')
 if profiled:
  raw_sizes=a.get('file_sizes') or {}
  raw_bytes=a.get('glb_bytes',raw_sizes.get('glb'))
  prove(not ('glb_bytes' in a and 'glb' in raw_sizes) or a['glb_bytes']==raw_sizes['glb'],'Conflicting explicit profile raw role bytes')
  prove(a['web_glb_profile']=='lpv-morph-normal-dense-sparse-v1-0843' and a['id']=='sacabambaspis' and type(raw_bytes) is int and raw_bytes==17880904 and pins.get('glb')=='78eb22245426be90819dfe269aba891ecaf72a84201be18e20d02452cad0daa0' and a['web_glb_bytes']==4999592 and pins.get('web_glb')==approved_web_sha,'Explicit web profile outside approved exact asset/role identity')
 else:prove(pins.get('web_glb')!=approved_web_sha,'Approved sparse carrier requires explicit profile')
def calculate(T):
 # Conservative data-only path closure: never omit site/public histories, current source, optional sidecars or legacy/edition compatibility sources.
 prove(all(v[0] in ('100644','100755') and v[1]=='blob' for v in T.values()),'Non-regular tracked file mode: full fallback')
 M=git_json(T,'assets/manifest.json');R=git_json(T,'site/public/gallery/resources.json')
 prove(len(M['assets'])==1000 and len({x['id'] for x in M['assets']})==1000,'Unsupported manifest cardinality')
 byid={a['id']:a for a in M['assets']}
 active={assetpath(a[k]) for a in M['assets'] for k in ('glb','blend','preview')}
 for a in M['assets']:
  pins=a.get('sha256',{})
  flags=('web_glb' in a,'web_glb_bytes' in a,'web_glb_source_sha256' in a,'web_glb' in pins)
  prove_web_profile(a,pins,flags)
  if any(flags):
   prove(all(flags),'Incomplete web GLB role in active manifest')
   path=assetpath(a['web_glb'])
   prove(path==str(PurePosixPath(a['glb']).parent/'web.glb') and path!=a['glb'],'Unsupported web GLB path')
   prove(type(a['web_glb_bytes']) is int and 0<a['web_glb_bytes']<=5000000 and a['web_glb_source_sha256']==pins.get('glb') and re.fullmatch(r'[0-9a-f]{64}',pins.get('web_glb','')),'Invalid web GLB role metadata')
   active.add(path)
 prove(active<=T.keys(),'Missing active paths')
 optional={str(PurePosixPath(a['glb']).parent/f) for a in M['assets'] for f in ('qa.json','metadata.json')} & T.keys()
 registry={'site/public/'+f['path'] for f in R['files']}
 prove(all(pathok(p) for p in registry) and registry<=T.keys(),'Unsupported registry paths')
 poster={'site/public/'+p[k] for p in R['posters'].values() for k in ('wheel','detail')}
 prove(poster<=T.keys(),'Missing poster paths')
 legacy=set()
 idx=git_json(T,'assets/turntables/index.json')
 for row in idx.get('posters',[]):
  a=byid.get(row['id'])
  if a and not a.get('production_posters') and row['source_glb_sha256']==a['sha256']['glb']:
   legacy.add(assetpath(row['path']))
 for row in idx.get('assets',[]):
  a=byid.get(row['id'])
  if a and not a.get('production_posters') and row['source_glb_sha256']==a['sha256']['glb']:
   p=assetpath(row['manifest']);legacy.add(p)
   data=git_json(T,p);legacy.update(assetpath(f['path']) for f in data['frames'])
 editions=git_json(T,'site/museum-editions.json')
 museum={assetpath(f"assets/museum-editions/{aid}/{ed['sha256']}.glb") for aid,ed in editions.items() if aid in byid}
 prove(legacy|museum<=T.keys(),'Missing legacy or edition paths')
 keep={p for p in T if not p.startswith(HEAVY)}|active|optional|registry|poster|legacy|museum
 prove(keep<=T.keys() and all(pathok(p) for p in keep),'Unsupported closure paths')
 # The event base is the tested merge's real first parent, not shadow harness's push event.
 parents=[l.split()[1] for l in g('cat-file','-p',A.head).decode().splitlines() if l.startswith('parent ')]
 prove(parents and parents[0]==A.base,'Event base is not exact source first parent')
 diff=g('diff','--name-status','-z','--no-renames',A.base,A.head,'--').decode().split('\0')
 prove(not diff[-1],'Invalid changed-path list boundary');diff=diff[:-1];prove(len(diff)%2==0,'Invalid changed-path list length')
 changes=[{'status':diff[i],'path':diff[i+1]} for i in range(0,len(diff),2)]
 # Existing release paths only; no deletion, non-current candidate, code, workflow, dependency, schema or test changes.
 allowed={'assets/manifest.json','site/public/gallery/resources.json'}|active|poster
 eligible=bool(changes) and all(x['status'] in ('A','M') and x['path'] in allowed for x in changes)
 return {'eligible':eligible,'reason':'DATA_ONLY_ACTIVE_PATHS' if eligible else 'NON_DATA_OR_UNKNOWN_CHANGE_FULL_FALLBACK','head':A.head,'base':A.base,'tree':g('rev-parse',A.head+'^{tree}').decode().strip(),'trackedTotal':len(T),'candidateMaterializedPaths':len(keep),'activeModelPaths':len(active),'optionalTrackedSidecars':len(optional),'registryPhysicalPaths':len(registry),'legacyCompatibilityPaths':sorted(legacy),'museumEditionPaths':sorted(museum),'changedPaths':changes,'keepPaths':sorted(keep),'patterns':minimal_patterns(set(T),keep)}
def main():
 # Only completed semantic decisions may request the original full verifier.
 warn=None
 try:
  phase('preflight')
  if A.out.resolve().is_relative_to(A.repo.resolve()):
   print(json.dumps({'mode':'abort','reason':'INVALID_DIAGNOSTICS_ROOT','phase':PHASE}),flush=True)
   return 1
  warn=threading.Timer(600,lambda: print('::warning::Release closure exceeds 10 min; current phase='+PHASE,flush=True))
  warn.daemon=True;warn.start()
  phase('read_tree');T=read_tree()
  phase('calculate',tracked=len(T));plan=calculate(T)
  if not plan['eligible']:
   phase('record_non_data');dump(A.out/'closure.json',plan)
   print(json.dumps({'mode':'full_fallback','reason':plan['reason'],'head':A.head,'base':A.base}))
   return FALLBACK_NONDATA
  phase('materialize_sparse',expected=len(plan['keepPaths']),patterns=len(plan['patterns']))
  g('sparse-checkout','set','--no-cone','--stdin',input=('\n'.join(plan['patterns'])+'\n').encode())
  phase('verify_physical',tracked=len(T));actual={p for p in T if present_regular(A.repo/p)}
  expected=set(plan['keepPaths'])
  if not actual==expected:raise ProofRejected(f'Physical closure mismatch missing={len(expected-actual)} extra={len(actual-expected)}')
  phase('verify_source',physical=len(actual))
  prove(g('rev-parse','HEAD').decode().strip()==A.head,'Source HEAD differs from requested commit')
  prove(not g('diff','--name-only','HEAD','--').strip(),'Source working tree differs from tracked HEAD')
  plan.update(actualMode='sparse',actualMaterializedPathCount=len(actual),prepareSeconds=time.monotonic()-START)
  phase('record_sparse');dump(A.out/'closure.json',plan)
  print(json.dumps({'mode':'sparse','head':A.head,'base':A.base,'tree':plan['tree'],'trackedTotal':len(T),'physicalCount':len(actual),'prepareSeconds':plan['prepareSeconds']}))
  return 0
 except subprocess.CalledProcessError as error:
  print(json.dumps({'mode':'abort','reason':'GIT_COMMAND_FAILED','phase':PHASE,'returncode':error.returncode}),flush=True)
  return 75
 except (OSError,MemoryError,subprocess.TimeoutExpired) as error:
  print(json.dumps({'mode':'abort','reason':'SYSTEM_OR_TIMEOUT','phase':PHASE,'errorType':type(error).__name__,'errno':getattr(error,'errno',None)}),flush=True)
  return 75
 except ProofRejected as error:
  print(json.dumps({'mode':'full_fallback','reason':str(error),'phase':PHASE,'head':A.head,'base':A.base}),flush=True)
  return FALLBACK_PROOF
 except Exception as error:
  print(json.dumps({'mode':'abort','reason':'UNEXPECTED_HELPER_ERROR','phase':PHASE,'errorType':type(error).__name__}),flush=True)
  return 1
 finally:
  if warn is not None:warn.cancel()
if __name__=='__main__':
 raise SystemExit(main())
