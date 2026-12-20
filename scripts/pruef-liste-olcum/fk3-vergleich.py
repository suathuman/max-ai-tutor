# Read-only comparison of two olcum-bau runs (m/<vor>-*, m/<nach>-*): foreign real block questions, questionless blocks, every
# changed block question, and every foreign row of the after-run with its hand label (FK2 labels by sub+term+question id, FK3 labels
# for rows first seen in the after-run; '?' = unlabelled).
#   python3 fk3-vergleich.py <dir> <qs.json> <fk2-labels.json> <fk3-labels.json> [vor nach]
import json,sys,re,collections
S,QS,L2,L3=sys.argv[1:5]; VOR,NACH=(sys.argv[5:7]+['once','sonra'])[:2] if len(sys.argv)<7 else sys.argv[5:7]
qs=json.load(open(QS)); norm=lambda t:re.sub(r'\s+',' ',str(t or '')).strip()
by={norm(q['question_de']):q for q in qs}
lab={}
for x in json.load(open(L2)): lab[(x['sub'],x['term'],x['frage_id'])]=x['etikett']
try:
  for x in json.load(open(L3)): lab[(x['sub'],x['term'],x['frage_id'])]=x['etikett']
except FileNotFoundError: pass
def load(tree):
  rows=[r for k in (0,1,2) for r in json.load(open(f'{S}/m/{tree}-{k}.json'))]
  B={}
  for r in rows:
    for bi,b in enumerate(r.get('bloecke') or []):
      term=(re.search(r'Prüfungsblock: ([^\n]*)',b['text']) or [None,''])[1]
      m=re.search(r'\nPRÜFUNGSFRAGE \(([^\n]*?)\): ([^\n]*)',b['text'])
      q=by.get(norm(m.group(2))) if m else None
      B[(r['sub'],bi)]=dict(term=term,quelle=m.group(1) if m else None,frage=norm(m.group(2)) if m else None,q=q,
        fremd=bool(q and q['source'] in ('sbfi_aufgabe','eth_protocol','eth_written','sbfi') and q['subtopic_id']!=r['sub']),fach=r['fach'])
  return rows,B
rb,B=load(VOR); rn,N=load(NACH)
print('subtopics',len(rb),len(rn),'| fehler',sum(1 for r in rb if r.get('lernenFehler') or r.get('pruefungFehler')),sum(1 for r in rn if r.get('lernenFehler') or r.get('pruefungFehler')))
print('bloecke',len(B),len(N),'| sorusuz',sum(1 for b in B.values() if not b['frage']),sum(1 for b in N.values() if not b['frage']))
print('fremd echt',sum(b['fremd'] for b in B.values()),sum(b['fremd'] for b in N.values()))
def L(k,b): return lab.get((k[0],b['term'],b['q']['id']),'?') if b['q'] else '-'
for name,X in (('vor',B),('nach',N)):
  c=collections.Counter(L(k,b) for k,b in X.items() if b['fremd']); print('labels fremd',name,dict(c))
print('--- changed block questions:')
for k in sorted(set(B)|set(N)):
  b,n=B.get(k),N.get(k)
  if not b or not n or b['frage']==n['frage']: continue
  print(json.dumps(dict(key=k,term=b['term'][:70],vor=(L(k,b) if b['fremd'] else 'eigen/erz',b['quelle'],(b['q'] or {}).get('subtopic_id'),(b['frage'] or '')[:140]),
    nach=(L(k,n) if n['fremd'] else 'eigen/erz',n['quelle'],(n['q'] or {}).get('subtopic_id'),(n['frage'] or '')[:180])),ensure_ascii=False))
print('--- fremd nach:')
for k,n in sorted(N.items()):
  if n['fremd']: print(k,'GLEICH' if B.get(k) and B[k]['frage']==n['frage'] else 'NEU',L(k,n),n['term'][:50],'<-',n['q']['subtopic_id'],n['q']['id'],'|',n['frage'][:150])
