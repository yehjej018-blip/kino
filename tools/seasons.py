import json, os, re, sys
sys.argv=['x','0']
exec(open('posters.py').read().split('n = len(json.load')[0])
rows=json.load(open('rows.json'))
todo=[]
for i,r in enumerate(rows):
  p=json.load(open(f'pcache/{i}.json'))
  if r[0]=='s' and not p['ok'] and not p.get('season_tried'): todo.append(i)
def sjob(i):
  o=json.load(open(f'cache/{i}.json')); p=json.load(open(f'pcache/{i}.json'))
  cands=[]
  if o.get('en'):
    b=re.sub(r' \((.*?)TV series\)$','',o['en']); b=re.sub(r' \(miniseries\)$','',b)
    cands+= [('en.wikipedia.org',f'{b} season 1'),('en.wikipedia.org',f'{b} (season 1)'),('en.wikipedia.org',f'{b} series 1')]
  if o.get('ru'):
    b=re.sub(r' \(.*\)$','',o['ru']); cands+=[('ru.wikipedia.org',f'{b} (1-й сезон)'),('ru.wikipedia.org',f'{b} (сезон 1)')]
  for h,t in cands:
    th=thumb(h,t)
    if not th: continue
    src,w,hh,name=th
    if hh/w<1.25: continue
    open(f'raw/{i}','wb').write(fetch(src,js=False))
    p.update(ok=True,host=h,title=t,file=name,w=w,h=hh,src=src,season=True); break
  p['season_tried']=True
  json.dump(p,open(f'pcache/{i}.json','w'),ensure_ascii=False)
  return i,p['ok'],p.get('title')
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(3) as ex:
  for x in ex.map(sjob,todo): print(x)
