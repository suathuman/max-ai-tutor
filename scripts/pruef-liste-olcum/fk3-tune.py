# FK3 parameter search on the 33 FK2-labelled foreign rows (hard constraints: named rejects out, all fits kept, no FK2 reject
# re-admitted); the holdout is only counted. FK3_DIR=… python3 fk3-tune.py | show C sub 1.01 0.2 0 fach 0.4 1.5 2
import json,math,sys,itertools,collections
sys.argv=sys.argv  # noqa
exec(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'fk3-tune-basis.py')).read().split("def lab(x)")[0])  # reuse loaders, staemme, h, sublex, W
def lab(x): return LF[str(x['i'])][0] if x['art']=='fremd' else LH[str(x['i'])]
# precompute hits
P=[]
for x in R:
  L=lab(x)
  if x['fach']=='deutsch' or L=='de': continue
  fach=fachOf[x['sub']]; t=x['text'].lower(); cid=x['cid']; cterm=LEX[cid]['term']
  own=[(s,f) for s,f in LEX[cid]['lex'] if s in t]
  qsub=x['qsub'] if x['art']=='fremd' else x['sub']
  def hits(l): return [(s,f) for s,f in l if s in t]
  allc=[c for c in LEX if fachOf.get(LEX[c]['sub'])==fach and c!=cid and LEX[c]['term']!=cterm]
  P.append(dict(x=x,L=L,fach=fach,own=own,qsub=qsub,
    comp_sub=[hits(LEX[c]['lex']) for c in conc_by_sub.get(qsub,[]) if c!=cid and LEX[c]['term']!=cterm] if qsub else None,
    has_sub=bool(qsub and conc_by_sub.get(qsub)),
    comp_title=[hits([(s,2) for s in staemme([title[qsub]])])] if qsub else None,
    comp_fach=[hits(LEX[c]['lex']) for c in allc],
    fk2=B2[x['i']]['score'] if x['art']=='fremd' else BE[x['i']]['score']))
def ev(p,mode,capS,capP,titles,cse):
  N,df=sublex(p['fach'],titles); sc=lambda hs: sum(f*W(p['fach'],s,N,df,mode,capS,capP) for s,f in hs)
  own=sc(p['own'])
  if p['has_sub']: cs=p['comp_sub']
  elif p['qsub'] and cse=='title': cs=p['comp_title']
  else: cs=p['comp_fach']
  return own,max([sc(c) for c in cs]+[0])
NAMED={('vert-ma-14',0),('math-arith-06',0)}
def decide(form,own,ref,fk2,rv,rr,fl):
  f2=(fk2 or 0)>=3.6
  r=own/ref if ref>0 else 99
  if form=='A': return own>=fl and r>=rv
  if form=='B': return f2 and own>=fl and r>=rv
  if form=='C': return (f2 and r>=rv) or ((not f2) and r>=rr and own>=fl)
if len(sys.argv)>1 and sys.argv[1]=='show':
  form,mode,capS,capP,titles,cse,rv,rr,fl=sys.argv[2],sys.argv[3],float(sys.argv[4]),float(sys.argv[5]),sys.argv[6]=='1',sys.argv[7],float(sys.argv[8]),float(sys.argv[9]),float(sys.argv[10])
  c=collections.Counter()
  for p in sorted(P,key=lambda p:(p['x']['art'],p['L'])):
    own,ref=ev(p,mode,capS,capP,titles,cse); k=decide(form,own,ref,p['fk2'],rv,rr,fl); x=p['x']
    c[(x['art'][0],p['L'],'K' if k else 'X')]+=1
    print(x['art'][0],p['L'],'K' if k else 'X','own=%.2f ref=%.2f r=%.2f'%(own,ref,own/ref if ref else 99),'fk2=%s'%p['fk2'],x['sub'],x['bi'],x['qsub'],'sub' if p['has_sub'] else ('title' if p['qsub'] and cse=='title' else 'fach'),x['term'][:35])
  print(sorted(c.items())); sys.exit()
# precompute (own,ref) per weight config, then sweep thresholds
res=[]
for mode,capS,capP,titles,cse in itertools.product(['sub','gate','min','prod'],[0.3,0.5,1.01],[0.1,0.2,0.3],[False,True],['title','fach']):
  if mode=='sub' and capP!=0.2: continue
  V=[(p,)+ev(p,mode,capS,capP,titles,cse) for p in P]
  for form in 'ABC':
    for rv,rr,fl in itertools.product([0.3,0.4,0.5,0.6,0.7,0.8],[0.8,0.9,1.0,1.2,1.5] if form=='C' else [0],[0,1,2,3]):
      ok=True; c=collections.Counter()
      for p,own,ref in V:
        x=p['x']; k=decide(form,own,ref,p['fk2'],rv,rr,fl); f2=(p['fk2'] or 0)>=3.6
        if x['art']=='fremd':
          if p['L']=='+' and not k: ok=False
          if (x['sub'],x['bi']) in NAMED and k: ok=False
          if p['L']=='-' and not f2 and k: ok=False
        c[(x['art'][0],p['L'],'K' if k else 'X')]+=1
      if ok: res.append((c[('e','+','X')],form,mode,capS,capP,titles,cse,rv,rr,fl,c[('f','~','X')],c[('e','~','X')],c[('e','-','X')]))
print(len(res))
# NOTE: holdout figure printed for the admissible set only; selection rule fixed before: among admissible, prefer form C/A over B,
# then fewest knobs (mode sub/gate before min/prod, capS 1.01), then rho closest to 1.
for r in sorted(res,key=lambda r:(r[1]!='C',r[2] not in ('gate','sub'),r[3]!=1.01,-r[7]))[:30]: print(r)
print('--- family sub/1.01/False/fach admissible (rv,rr,fl):')
print(sorted((r[7],r[8],r[9]) for r in res if r[1]=='C' and r[2]=='sub' and r[3]==1.01 and r[5]==False and r[6]=='fach'))
print('A/B admissible any:', sorted(set((r[1],r[2]) for r in res if r[1]!='C')))
