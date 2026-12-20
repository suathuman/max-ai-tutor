# Read-only comparison of two olcum-bau runs (m/base-*, m/neu-*): foreign real block questions, questionless blocks, per-block changes.
import json,sys,re
S=sys.argv[1]
qs=json.load(open(f'{S}/qs.json')); norm=lambda t:re.sub(r'\s+',' ',str(t or '')).strip()
by={norm(q['question_de']):q for q in qs}
def load(tree):
  rows=[r for k in (0,1,2) for r in json.load(open(f'{S}/m/{tree}-{k}.json'))]
  B={}
  for r in rows:
    for bi,b in enumerate(r.get('bloecke') or []):
      term=(re.search(r'Prüfungsblock: ([^\n]*)',b['text']) or [None,''])[1]
      m=re.search(r'\nPRÜFUNGSFRAGE \(([^\n]*?)\): ([^\n]*)',b['text'])
      q=by.get(norm(m.group(2))) if m else None
      B[(r['sub'],bi)]=dict(term=term,quelle=m.group(1) if m else None,frage=norm(m.group(2)) if m else None,q=q,
        fremd=bool(q and q['source'] not in ('generiert','realitaetsnah') and q['subtopic_id']!=r['sub']), fach=r['fach'])
  return rows,B
rb,B=load('base'); rn,N=load('neu')
print('subtopics',len(rb),len(rn),'| fehler',sum(1 for r in rb if r.get('lernenFehler') or r.get('pruefungFehler')),sum(1 for r in rn if r.get('lernenFehler') or r.get('pruefungFehler')))
print('bloecke',len(B),len(N),'| sorusuz',sum(1 for b in B.values() if not b['frage']),sum(1 for b in N.values() if not b['frage']))
print('fremd echt',sum(b['fremd'] for b in B.values()),sum(b['fremd'] for b in N.values()))
lab=json.load(open(f'{S}/etiket-base.json')); bs=json.load(open(f'{S}/base-score.json'))
key2lab={(x['sub'],x['bi']):lab[str(i)] for i,x in enumerate(bs)}
out=[]
for k in sorted(set(B)|set(N)):
  b,n=B.get(k),N.get(k)
  if not b or not n or b['frage']==n['frage']: continue
  out.append(dict(key=k,lab=key2lab.get(k),term=b['term'][:70],vor=(b['quelle'],(b['q'] or {}).get('subtopic_id'),(b['frage'] or '')[:160]),nach=(n['quelle'],(n['q'] or {}).get('subtopic_id'),(n['frage'] or '')[:200],n['fremd'])))
for o in out: print(json.dumps(o,ensure_ascii=False))
# remaining foreign after, with base label if same question
print('--- fremd nach:')
for k,n in sorted(N.items()):
  if n['fremd']:
    same=B.get(k) and B[k]['frage']==n['frage']
    print(k, 'GLEICH' if same else 'NEU', key2lab.get(k,['?'])[0] if same else '?', n['term'][:50],'<-',n['q']['subtopic_id'],'|',n['frage'][:150])
