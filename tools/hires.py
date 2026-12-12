# Постеры в высоком разрешении: Wikidata P345 (IMDb id) -> v3.sg.media-imdb.com/suggestion -> m.media-amazon.com оригинал.
# Сохраняет img/<id>.webp (780px) и img/s/<id>.webp (360px, для сетки). Запуск из каталога с idmap.json.
import json, os, sys, time, io, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
UA = {"User-Agent": "Mozilla/5.0 kino-app/2.0 (personal project)"}
APP = sys.argv[1]
os.makedirs('hires', exist_ok=True)
def get(url, js=True):
    for k in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
            return json.loads(d) if js else d
        except Exception as e:
            err = e; time.sleep(2 * (k + 1))
    raise err
m = json.load(open('idmap.json'))
if not os.path.exists('imdb.json'):
    qs = sorted({v['q'] for v in m.values()}); imdb = {}
    for i in range(0, len(qs), 50):
        r = get('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode(dict(action='wbgetentities', ids='|'.join(qs[i:i+50]), props='claims', format='json')))
        for q, e in r['entities'].items():
            c = e.get('claims', {})
            imdb[q] = dict(imdb=[x['mainsnak'].get('datavalue', {}).get('value') for x in c.get('P345', [])],
                           yt=[x['mainsnak'].get('datavalue', {}).get('value') for x in c.get('P1651', [])])
    json.dump(imdb, open('imdb.json', 'w'))
imdb = json.load(open('imdb.json'))
def job(kv):
    nid, v = kv
    fn = f'hires/{nid}.json'
    if os.path.exists(fn): return
    res = dict(ok=False)
    tt = [x for x in imdb.get(v['q'], {}).get('imdb', []) if x and x.startswith('tt')]
    if tt:
        r = get(f'https://v3.sg.media-imdb.com/suggestion/x/{tt[0]}.json')
        hit = [d for d in r.get('d', []) if d.get('id') == tt[0] and d.get('i')]
        if hit:
            i = hit[0]['i']
            res.update(tt=tt[0], url=i['imageUrl'], w=i['width'], h=i['height'], l=hit[0].get('l'), y=hit[0].get('y'))
            if i['width'] >= 500 and i['height'] / i['width'] > 1.25:
                url = i['imageUrl'].replace('._V1_.', '._V1_SX1000.')
                open(f'hires/{nid}.jpg', 'wb').write(get(url, js=False)); res['ok'] = True
        else: res['tt'] = tt[0]
    json.dump(res, open(fn, 'w'))
with ThreadPoolExecutor(6) as ex: list(ex.map(job, m.items()))
ok = sum(json.load(open(f'hires/{k}.json'))['ok'] for k in m); print('hires ok', ok, 'of', len(m))
