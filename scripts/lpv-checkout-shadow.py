#!/usr/bin/env python3
"""Read-only closure planner; in shadow job only, optionally expand local sparse checkout.
Receipts outside tested source. Never writes git refs/commits, deletes history, uploads or deploys."""
from pathlib import Path,PurePosixPath
import argparse,hashlib,json,os,re,stat,subprocess,time
from datetime import datetime,timezone
P=argparse.ArgumentParser()
P.add_argument('mode',choices=['plan','prepare','report','compare'])
P.add_argument('--repo',type=Path)
P.add_argument('--head');P.add_argument('--base');P.add_argument('--kind',choices=['full','sparse'])
P.add_argument('--out',type=Path,required=True);P.add_argument('--full',type=Path);P.add_argument('--sparse',type=Path)
A=P.parse_args();START=time.monotonic()
ID_SHA=re.compile(r'[0-9a-f]{40}')
SAFE=re.compile(r'[A-Za-z0-9._/-]+')
HEAVY=('production/','qa/','experiments/','assets/additions/','assets/candidates/')
def dump(path,v):
 path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n',encoding='utf-8')
def load(path):return json.loads(path.read_text(encoding='utf-8'))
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
def digest(path):
 h=hashlib.sha256();sz=0
 with path.open('rb') as r:
  while b:=r.read(1024*1024):h.update(b);sz+=len(b)
 return {'bytes':sz,'sha256':h.hexdigest()}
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
def prepare():
 T=read_tree()
 try:plan=calculate(T)
 except Exception as e:
  plan={'eligible':False,'reason':'CLOSURE_ERROR: '+str(e),'head':A.head,'base':A.base,'trackedTotal':len(T)}
 if A.mode=='plan':
  dump(A.out/'closure.json',plan);print(json.dumps({k:v for k,v in plan.items() if k not in ('keepPaths','patterns')}));return
 if A.kind=='sparse':
  if plan['eligible']:
   try:
    g('sparse-checkout','set','--no-cone','--stdin',input=('\n'.join(plan['patterns'])+'\n').encode())
    actual={p for p in T if present_regular(A.repo/p)}
    assert actual==set(plan['keepPaths']),f'Physical closure mismatch missing={len(set(plan["keepPaths"])-actual)} extra={len(actual-set(plan["keepPaths"]))}'
    plan['actualMode']='sparse'
   except Exception as e:
    plan['eligible']=False;plan['reason']='SPARSE_MATERIALIZE_MISMATCH_FULL_FALLBACK: '+str(e)
  if not plan['eligible']:
   g('sparse-checkout','disable')
   plan['actualMode']='full_fallback'
 else:plan['actualMode']='full'
 actual={p for p in T if present_regular(A.repo/p)}
 expected=set(plan['keepPaths']) if plan['actualMode']=='sparse' else set(T)
 assert actual==expected,'Expected physical source path set was not materialized'
 assert g('rev-parse','HEAD').decode().strip()==A.head
 assert not g('diff','--name-only','HEAD','--').strip(),'Source working tree differs from tracked HEAD'
 plan['actualMaterializedPathCount']=len(actual);plan['prepareSeconds']=time.monotonic()-START
 dump(A.out/'closure.json',plan)
 print(json.dumps({k:v for k,v in plan.items() if k not in ('keepPaths','patterns')}))
def candidate_report_semantics(obj):
 # Only these top-level wall-clock observations differ by runner; validate both
 # before removing them from the semantic comparison. Original raw report is retained.
 assert isinstance(obj,dict)
 times=[]
 for key in ('started_at','finished_at'):
  value=obj[key]
  assert isinstance(value,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z',value),key
  dt=datetime.fromisoformat(value.replace('Z','+00:00'))
  assert dt.tzinfo==timezone.utc,key
  times.append(dt)
 assert times[0]<=times[1],'Candidate report wall-clock order'
 assert obj.get('status')=='PASS','Candidate report did not pass'
 return {k:v for k,v in obj.items() if k not in ('started_at','finished_at')}
def report():
 proof=load(A.out/'closure.json');assert proof['head']==A.head and proof['base']==A.base
 assert g('rev-parse','HEAD').decode().strip()==A.head
 dist=A.repo/'dist';root=A.repo/'dist-cloudflare'/'lowpoly-vault'
 marker=load(dist/'release-build.json');assert marker['source_commit']==A.head and marker['models']==1000
 assert marker['gallery_path']==f'assets/gallery-{A.head}.json' and marker['catalog_path']==f'assets/catalog-{A.head}.json'
 M=load(dist/'assets/manifest.json');assert len(M['assets'])==1000
 assert set(a['id'] for a in M['assets'])==set(a['id'] for a in git_json('assets/manifest.json')['assets'])
 expected={'release-build.json','assets/manifest.json',marker['gallery_path'],marker['catalog_path']}
 for row in M['assets']:
  expected.update(row[k] for k in ('glb','blend','preview'));expected.add(row['downloads']['credits'])
  expected.update((f'models/{row["id"]}/index.html',f'zh-CN/models/{row["id"]}/index.html'))
  assert not row['downloads'].get('bundle'),'Unexpected normal static ZIP; current code is dynamic'
 files={}
 for p in sorted(root.rglob('*')):
  st=p.lstat()
  if stat.S_ISDIR(st.st_mode):continue
  assert stat.S_ISREG(st.st_mode),str(p)
  rel=p.relative_to(root).as_posix();assert pathok(rel)
  files[rel]=digest(p)
 assert expected<=files.keys(),f'Missing formal delivery paths {sorted(expected-files.keys())[:10]}'
 # build-cloudflare.mjs stages dist by hardlinking every file except these two
 # factual gate reports. Prove exact source/staged file sets and hardlink identity
 # without re-reading all multi-GB deployed files; separately hash both small reports.
 exclusions={'glb-material-gate.json','glb-byte-budget.json'}
 distpaths=set();gatefiles={}
 for p in sorted(dist.rglob('*')):
  st=p.lstat()
  if stat.S_ISDIR(st.st_mode):continue
  assert stat.S_ISREG(st.st_mode),str(p)
  rel=p.relative_to(dist).as_posix();assert pathok(rel);distpaths.add(rel)
  if rel in exclusions:
   assert rel not in files
   gatefiles[rel]=digest(p)
  else:
   assert rel in files,rel
   staged=(root/rel).lstat()
   assert (st.st_dev,st.st_ino,st.st_size)==(staged.st_dev,staged.st_ino,staged.st_size),f'Staged hardlink differs: {rel}'
   assert st.st_size==files[rel]['bytes']
 assert set(gatefiles)==exclusions and distpaths==set(files)|exclusions,'dist tree must equal deployment tree plus only both deterministic gate reports'
 # Preserve original raw candidate report and validate its two actual UTC clocks.
 candidate_report_bytes=(A.repo/'qa/candidate-delivery/report.json').read_bytes()
 rec=json.loads(candidate_report_bytes)
 candidate_report_semantics(rec)
 summary=[]
 for ln in (A.out/'code-tests.log').read_text().splitlines():
  try:v=json.loads(ln)
  except json.JSONDecodeError:continue
  if isinstance(v,dict) and all(k in v for k in ('changed','tests','model_qa')):summary.append(v)
 assert len(summary)==1,'Missing exact code gate selection receipt'
 # Real command exit checks performed by shell; reports and whole actual effective deploy root compared by next job.
 dump(A.out/'delivery-tree.json',files)
 (A.out/'candidate-delivery.json').write_bytes(candidate_report_bytes)
 dump(A.out/'checks.json',{'nonDeployedGateFiles':gatefiles,'distFileCount':len(distpaths),'distToDeployHardlinkExact':True,'head':A.head,'base':A.base,'tree':g('rev-parse',A.head+'^{tree}').decode().strip(),'sourceMarker':marker,'codeGateSelection':summary[0],'formalDownloadPaths':sorted(expected),'fileCount':len(files),'bytes':sum(x['bytes'] for x in files.values()),'reportSeconds':time.monotonic()-START})
 print(json.dumps({'fileCount':len(files),'bytes':sum(x['bytes'] for x in files.values()),'expectedFormalPaths':len(expected),'head':A.head}))
def compare():
 F=load(A.full/'closure.json');S=load(A.sparse/'closure.json')
 f=load(A.full/'checks.json');s=load(A.sparse/'checks.json')
 assert F['actualMode']=='full' and S['actualMode']=='sparse' and F['eligible'] and S['eligible'],'No genuine sparse trial; full fallback performed but not optimization accepted'
 assert F['head']==S['head']==f['head']==s['head'] and F['base']==S['base']==f['base']==s['base'] and F['tree']==S['tree']==f['tree']==s['tree']
 assert F['keepPaths']==S['keepPaths'] and S['actualMaterializedPathCount']==S['candidateMaterializedPaths']<F['actualMaterializedPathCount']
 assert F['changedPaths']==S['changedPaths']
 for k in ('sourceMarker','codeGateSelection','formalDownloadPaths','fileCount','bytes','nonDeployedGateFiles','distFileCount','distToDeployHardlinkExact'):
  assert f[k]==s[k],k
 assert f['codeGateSelection']['tests']==[],'Data-only shadow proof is not a new code-test fixture closure claim'
 a=load(A.full/'delivery-tree.json');b=load(A.sparse/'delivery-tree.json')
 assert a==b,{'missing':sorted(a.keys()-b.keys())[:20],'extra':sorted(b.keys()-a.keys())[:20],'changed':[k for k in a.keys()&b.keys() if a[k]!=b[k]][:20]}
 assert f['distToDeployHardlinkExact'] and s['distToDeployHardlinkExact']
 assert set(f['nonDeployedGateFiles'])=={'glb-material-gate.json','glb-byte-budget.json'}
 assert f['distFileCount']==f['fileCount']+2
 assert candidate_report_semantics(load(A.full/'candidate-delivery.json'))==candidate_report_semantics(load(A.sparse/'candidate-delivery.json')),'Actual candidate gate report differs beyond the two independently validated UTC wall clocks'
 result={'status':'PASS_SHADOW_EXACT_FULL_VS_SPARSE_OUTPUT_NOT_DEPLOYED','head':f['head'],'tree':f['tree'],'base':f['base'],'fullTracked':F['actualMaterializedPathCount'],'sparseTracked':S['actualMaterializedPathCount'],'deployFiles':f['fileCount'],'deployBytes':f['bytes'],'formalDownloadPaths':len(f['formalDownloadPaths']),'allOutputPathsSizeShaExact':True,'sameGateSelectionAndCandidateReportExceptValidatedTwoUTCClocks':True,'originalCandidateReportsPreserved':True,'distTreeEqualsDeployPlusExactTwoDeterministicGateReports':True,'nonDeployedGateFiles':f['nonDeployedGateFiles'],'noDeployment':True}
 dump(A.out/'comparison.json',result);print(json.dumps(result))
if A.mode in ('plan','prepare'):
 assert A.repo and A.head and A.base
 prepare()
elif A.mode=='report':report()
else:compare()
