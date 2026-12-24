#!/usr/bin/env python3
"""Exact active release checkout closure, lifted from proven shadow run 51581021700.
Eligible data-only changes only. A nonzero return means caller must materialize
the original complete checkout before running the unchanged production gates.
No commits, remote writes, deployment, authentication, or production receipts.
"""
from pathlib import Path,PurePosixPath
import argparse,json,os,re,stat,subprocess,time
P=argparse.ArgumentParser()
P.add_argument('--repo',type=Path,required=True)
P.add_argument('--head',required=True)
P.add_argument('--base',required=True)
P.add_argument('--out',type=Path,required=True)
A=P.parse_args();START=time.monotonic()
assert not A.out.resolve().is_relative_to(A.repo.resolve()),'Write closure diagnostics outside source checkout'
ID_SHA=re.compile(r'[0-9a-f]{40}')
SAFE=re.compile(r'[A-Za-z0-9._/-]+')
HEAVY=('production/','qa/','experiments/','assets/additions/','assets/candidates/')
def dump(path,v):
 path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n',encoding='utf-8')
def g(*args,input=None):
 return subprocess.check_output(['git','-C',str(A.repo),*args],input=input,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
def git_json(path):
 return json.loads(g('show',A.head+':'+path))
def pathok(p):
 return isinstance(p,str) and SAFE.fullmatch(p) and not p.startswith('/') and all(s not in ('','.','..') for s in p.split('/'))
def assetpath(p):
 assert pathok(p) and p.startswith('assets/'),p
 return p
def read_tree():
 assert ID_SHA.fullmatch(A.head) and ID_SHA.fullmatch(A.base)
 assert g('rev-parse','HEAD').decode().strip()==A.head
 d={}
 for item in g('ls-tree','-r','-z',A.head).split(b'\0'):
  if not item:continue
  meta,p=item.split(b'\t',1);mode,kind,oid=meta.decode().split();p=p.decode('utf-8','strict')
  assert p not in d;d[p]=(mode,kind,oid)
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
def calculate(T):
 # Conservative data-only path closure: never omit site/public histories, current source, optional sidecars or legacy/edition compatibility sources.
 assert all(v[0] in ('100644','100755') and v[1]=='blob' for v in T.values()),'Non-regular tracked file mode: full fallback'
 M=git_json('assets/manifest.json');R=git_json('site/public/gallery/resources.json')
 assert len(M['assets'])==1000 and len({x['id'] for x in M['assets']})==1000
 byid={a['id']:a for a in M['assets']}
 active={assetpath(a[k]) for a in M['assets'] for k in ('glb','blend','preview')}
 assert active<=T.keys()
 optional={str(PurePosixPath(a['glb']).parent/f) for a in M['assets'] for f in ('qa.json','metadata.json')} & T.keys()
 registry={'site/public/'+f['path'] for f in R['files']}
 assert all(pathok(p) for p in registry) and registry<=T.keys()
 poster={'site/public/'+p[k] for p in R['posters'].values() for k in ('wheel','detail')}
 assert poster<=T.keys()
 legacy=set()
 idx=git_json('assets/turntables/index.json')
 for row in idx.get('posters',[]):
  a=byid.get(row['id'])
  if a and not a.get('production_posters') and row['source_glb_sha256']==a['sha256']['glb']:
   legacy.add(assetpath(row['path']))
 for row in idx.get('assets',[]):
  a=byid.get(row['id'])
  if a and not a.get('production_posters') and row['source_glb_sha256']==a['sha256']['glb']:
   p=assetpath(row['manifest']);legacy.add(p)
   data=git_json(p);legacy.update(assetpath(f['path']) for f in data['frames'])
 editions=git_json('site/museum-editions.json')
 museum={assetpath(f"assets/museum-editions/{aid}/{ed['sha256']}.glb") for aid,ed in editions.items() if aid in byid}
 assert legacy|museum<=T.keys()
 keep={p for p in T if not p.startswith(HEAVY)}|active|optional|registry|poster|legacy|museum
 assert keep<=T.keys() and all(pathok(p) for p in keep)
 # The event base is the tested merge's real first parent, not shadow harness's push event.
 parents=[l.split()[1] for l in g('cat-file','-p',A.head).decode().splitlines() if l.startswith('parent ')]
 assert parents and parents[0]==A.base,'Event base is not exact source first parent'
 diff=g('diff','--name-status','-z','--no-renames',A.base,A.head,'--').decode().split('\0')
 assert not diff[-1];diff=diff[:-1];assert len(diff)%2==0
 changes=[{'status':diff[i],'path':diff[i+1]} for i in range(0,len(diff),2)]
 # Existing release paths only; no deletion, non-current candidate, code, workflow, dependency, schema or test changes.
 allowed={'assets/manifest.json','site/public/gallery/resources.json'}|active|poster
 eligible=bool(changes) and all(x['status'] in ('A','M') and x['path'] in allowed for x in changes)
 return {'eligible':eligible,'reason':'DATA_ONLY_ACTIVE_PATHS' if eligible else 'NON_DATA_OR_UNKNOWN_CHANGE_FULL_FALLBACK','head':A.head,'base':A.base,'tree':g('rev-parse',A.head+'^{tree}').decode().strip(),'trackedTotal':len(T),'candidateMaterializedPaths':len(keep),'activeModelPaths':len(active),'optionalTrackedSidecars':len(optional),'registryPhysicalPaths':len(registry),'legacyCompatibilityPaths':sorted(legacy),'museumEditionPaths':sorted(museum),'changedPaths':changes,'keepPaths':sorted(keep),'patterns':minimal_patterns(set(T),keep)}
def main():
 # Any failed proof/materialization exits nonzero; YAML performs complete fallback.
 try:
  T=read_tree()
  plan=calculate(T)
  if not plan['eligible']:
   dump(A.out/'closure.json',plan)
   print(json.dumps({'mode':'full_fallback','reason':plan['reason'],'head':A.head,'base':A.base}))
   return 2
  g('sparse-checkout','set','--no-cone','--stdin',input=('\n'.join(plan['patterns'])+'\n').encode())
  actual={p for p in T if present_regular(A.repo/p)}
  expected=set(plan['keepPaths'])
  assert actual==expected,f'Physical closure mismatch missing={len(expected-actual)} extra={len(actual-expected)}'
  assert g('rev-parse','HEAD').decode().strip()==A.head
  assert not g('diff','--name-only','HEAD','--').strip(),'Source working tree differs from tracked HEAD'
  plan.update(actualMode='sparse',actualMaterializedPathCount=len(actual),prepareSeconds=time.monotonic()-START)
  dump(A.out/'closure.json',plan)
  print(json.dumps({'mode':'sparse','head':A.head,'base':A.base,'tree':plan['tree'],'trackedTotal':len(T),'physicalCount':len(actual),'prepareSeconds':plan['prepareSeconds']}))
  return 0
 except Exception as error:
  # Do not swallow the failure: the workflow must restore and verify a full checkout.
  print(json.dumps({'mode':'full_fallback','reason':type(error).__name__+': '+str(error),'head':A.head,'base':A.base}))
  return 1
if __name__=='__main__':
 raise SystemExit(main())
