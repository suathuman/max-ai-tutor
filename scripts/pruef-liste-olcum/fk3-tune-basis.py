import json,math,re,sys,itertools,collections
import os; S=os.environ['FK3_DIR']  # dir with fk2/ (qs.json, base-score2.json, base-eigen-score.json, etiket-base.json) and fk3/ (dump2.json, topics.json)
d=json.load(open(f'{S}/fk3/dump2.json')); LEX=d['lex']; R=d['rows']
T=json.load(open(f'{S}/fk3/topics.json')); fachOf={t['subtopic_id']:t['subject_code'] for t in T}; title={t['subtopic_id']:t['title_de'] for t in T}
LF=json.load(open(f'{S}/fk2/etiket-base.json')); LH=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'fk3-holdout-etiketten-2026-11-22.json'))); B2=json.load(open(f'{S}/fk2/base-score2.json')); BE=json.load(open(f'{S}/fk2/base-eigen-score.json'))
qs=json.load(open(f'{S}/fk2/qs.json'))
pool=collections.defaultdict(list)
for q in qs:
  if q['source'] in ('sbfi_aufgabe','eth_protocol','eth_written'): pool[q['subject_code']].append(q['question_de'].lower())
def staemme(ts):
  out=[]
  for t in ts:
    t=re.sub(r'^(der|die|das)\s+','',str(t or ''),flags=re.I)
    for w in re.split(r'[\s(),—–:-]+',t):
      w=re.sub(r'[^\w]|[\d_]','',w.lower())
      if len(w)>=5 and w[:7] not in out: out.append(w[:7])
  return out
conc_by_sub=collections.defaultdict(list)
for cid,c in LEX.items(): conc_by_sub[c['sub']].append(cid)
memo={}
def h(fach,st):
  k=(fach,st)
  if k not in memo:
    p=pool[fach]; memo[k]=0 if len(p)<50 else sum(1 for t in p if st in t)/len(p)
  return memo[k]
sublex_cache={}
def sublex(fach,titles):
  k=(fach,titles)
  if k in sublex_cache: return sublex_cache[k]
  subs=[s for s in fachOf if fachOf[s]==fach and (titles or conc_by_sub.get(s))]
  L={}
  for s in subs:
    st=set()
    for cid in conc_by_sub.get(s,[]): st|={x for x,_ in LEX[cid]['lex']}
    if titles: st|=set(staemme([title[s]]))
    L[s]=st
  df=collections.Counter(x for st in L.values() for x in st)
  sublex_cache[k]=(len(L),df); return sublex_cache[k]
def W(fach,st,N,df,mode,capS,capP):
  ds=df.get(st,0)
  ws=0 if ds/N>=capS else math.log(N/max(ds,1))/math.log(N)
  if mode=='sub': return ws
  hp=h(fach,st); n=max(2,len(pool[fach]))
  wp=1.0 if len(pool[fach])<50 else (0 if hp>=capP else math.log(capP/max(hp,1/n))/math.log(capP*n))
  if mode=='gate': return ws if (len(pool[fach])<50 or hp<capP) else 0
  if mode=='min': return min(ws,wp)
  if mode=='prod': return ws*wp
def score(text,lex,fach,N,df,mode,capS,capP):
  t=text.lower(); return sum(f*W(fach,st,N,df,mode,capS,capP) for st,f in lex if st in t)
def lab(x): return LF[str(x['i'])][0] if x['art']=='fremd' else LH[str(x['i'])]
def evaluate(rho,mn,mode,capS,capP,titles,cmp_sub_empty):
  out=[]
  for x in R:
    L=lab(x)
    if x['fach']=='deutsch' or L=='de': continue
    fach=fachOf[x['sub']]; N,df=sublex(fach,titles)
    own=score(x['text'],LEX[x['cid']]['lex'],fach,N,df,mode,capS,capP)
    cSub=LEX[x['cid']]['sub']; qsub=x['qsub'] if x['art']=='fremd' else x['sub']
    if qsub and conc_by_sub.get(qsub):
      comps=[LEX[c]['lex'] for c in conc_by_sub[qsub] if c!=x['cid']]
    elif qsub and cmp_sub_empty=='title':
      comps=[[(s,2) for s in staemme([title[qsub]])]]
    else:
      comps=[LEX[c]['lex'] for c in LEX if fachOf.get(LEX[c]['sub'])==fach and c!=x['cid']]
    ref=max([score(x['text'],l,fach,N,df,mode,capS,capP) for l in comps]+[0])
    keep=own>=mn and own>=rho*ref
    fk2=B2[x['i']]['score'] if x['art']=='fremd' else BE[x['i']]['score']
    out.append(dict(x=x,L=L,own=own,ref=ref,keep=keep,fk2=fk2))
  return out
def summ(out,withfk2=False):
  c=collections.Counter()
  for o in out:
    k=o['keep'] and (not withfk2 or (o['fk2'] or 0)>=3.6)
    c[(o['x']['art'][0],o['L'],'K' if k else 'X')]+=1
  return c
if __name__=='__main__' and len(sys.argv)>1 and sys.argv[1]=='show':
  rho,mn=float(sys.argv[2]),float(sys.argv[3]); mode=sys.argv[4]; capS=float(sys.argv[5]); capP=float(sys.argv[6]); titles=sys.argv[7]=='1'; cse=sys.argv[8]
  out=evaluate(rho,mn,mode,capS,capP,titles,cse)
  for o in sorted(out,key=lambda o:(o['x']['art'],o['L'],o['keep'])):
    x=o['x']; print(x['art'][0],o['L'],'K' if o['keep'] else 'X','%.2f %.2f r=%.2f'%(o['own'],o['ref'],o['own']/o['ref'] if o['ref'] else 99),'fk2=%s'%o['fk2'],x['sub'],x['bi'],x['qsub'],x['term'][:40])
  print(sorted(summ(out).items()))
  sys.exit()
res=[]
for mode,capS,capP,titles,cse in itertools.product(['sub','gate','min','prod'],[0.3,0.5,1.01],[0.2,0.3],[False,True],['title','fach']):
  if mode=='sub' and capP!=0.2: continue
  base=None
  for rho in [0.5,0.6,0.7,0.8,0.9,1.0]:
    for mn in [0,1,2,3]:
      out=evaluate(rho,mn,mode,capS,capP,titles,cse); c=summ(out)
      fpl=c[('f','+','X')]; fmr=c[('f','-','X')]; fqr=c[('f','~','X')]; hpr=c[('e','+','X')]; hmr=c[('e','-','X')]
      res.append((fpl,-fmr,hpr,mode,capS,capP,titles,cse,rho,mn,fqr,hmr))
res.sort()
for r in res[:40]: print('F+lost',r[0],'F-rej',-r[1],'/10 H+rej',r[2],'/23 |',r[3:10],'F~rej',r[10],'H-rej',r[11],'/9')
