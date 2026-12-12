# Ищет официальный трейлер на YouTube для каждой карточки и проверяет его через oEmbed.
# Источники: Wikidata P1651 (если есть), затем поиск youtube.com/results. Результат: trailers/<id>.json
import json, os, re, sys, time, urllib.request, urllib.parse, unicodedata
from concurrent.futures import ThreadPoolExecutor
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept-Language": "en-US,en;q=0.8"}
os.makedirs('trailers', exist_ok=True)
items = {x['id']: x for x in json.load(open(sys.argv[1] + '/films.json'))}
m = json.load(open('idmap.json')); imdb = json.load(open('imdb.json'))
def get(url):
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode('utf8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404): return None
            err = e; time.sleep(3)
        except Exception as e: err = e; time.sleep(3)
    return None
def oembed(vid):
    t = get('https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote(f'https://www.youtube.com/watch?v={vid}'))
    try: o = json.loads(t) if t else None
    except Exception: return None
    return o if o and o.get('title') else None
def norm(s): s = unicodedata.normalize('NFKD', s.lower()); s = ''.join(c for c in s if not unicodedata.combining(c)); return re.sub(r'[^\w]+', ' ', s).strip()
BAD = re.compile(r'reaction|review|explained|ending|fan ?made|concept|recap|breakdown|honest|full movie|parody|reacts|analysis|scene|clip|behind the|featurette|interview|обзор|реакция|разбор|music video|soundtrack|ost\b|edit\b|tribute|vs\b|deleted|cast|теория|фанат|amv', re.I)
TRL = re.compile(r'trailer|трейлер|teaser|тизер|予告|예고|bande|tráiler|trailer', re.I)
def search(q):
    h = get('https://www.youtube.com/results?' + urllib.parse.urlencode({'search_query': q, 'sp': 'EgIQAQ%3D%3D'.replace('%3D', '=')}))
    if not h: return []
    mm = re.search(r'var ytInitialData = (\{.*?\});</script>', h)
    if not mm: return []
    data = json.loads(mm.group(1)); out = []
    def walk(o):
        if isinstance(o, dict):
            if 'videoRenderer' in o:
                v = o['videoRenderer']
                try: out.append(dict(id=v['videoId'], t=v['title']['runs'][0]['text'], ch=v.get('ownerText', {}).get('runs', [{}])[0].get('text', ''), len=v.get('lengthText', {}).get('simpleText', ''), badge=json.dumps(v.get('ownerBadges', []))))
                except Exception: pass
            for x in o.values(): walk(x)
        elif isinstance(o, list):
            for x in o: walk(x)
    walk(data); return out[:15]
def secs(s):
    p = [int(x) for x in s.split(':') if x.isdigit()]; n = 0
    for x in p: n = n * 60 + x
    return n
def pick(cands, names, year):
    best = None
    for i, c in enumerate(cands):
        t = norm(c['t'])
        if not TRL.search(c['t']) or BAD.search(c['t']): continue
        if c['len'] and not (20 <= secs(c['len']) <= 330): continue
        ok = False
        for n in names:
            toks = [w for w in norm(n).split() if len(w) > 1 or w.isdigit()] or norm(n).split()
            if toks and sum(w in t.split() for w in toks) / len(toks) >= 0.75: ok = True
        if not ok: continue
        sc = 10 - i
        if 'official' in t or 'официальный' in t: sc += 4
        if str(year) in c['t']: sc += 2
        if 'CHECK' in c['badge'] or 'VERIFIED' in c['badge']: sc += 3
        if re.search(r'season [2-9]|сезон [2-9]|final season|part 2', c['t'], re.I): sc -= 4
        if best is None or sc > best[0]: best = (sc, c)
    return best[1] if best else None
def job(nid):
    fn = f'trailers/{nid}.json'
    if os.path.exists(fn): return
    it = items[nid]; v = m[str(nid)]
    hj = json.load(open(f'hires/{nid}.json')) if os.path.exists(f'hires/{nid}.json') else {}
    en = hj.get('l') or it['original']
    names = list(dict.fromkeys([en, it['original'], it['title']]))
    res = dict(ok=False, names=names)
    for vid in imdb.get(v['q'], {}).get('yt', []) or []:
        if not vid: continue
        o = oembed(vid)
        if o and TRL.search(o['title']) and not BAD.search(o['title']):
            res.update(ok=True, id=vid, title=o['title'], ch=o.get('author_name'), src='wikidata'); break
    if not res['ok']:
        ru = re.search('СССР|Россия', it['country'] or '')
        qs = ([f"{it['title']} {it['year']} трейлер"] if ru else []) + [f"{en} {it['year']} official trailer", f"{it['title']} трейлер {it['year']}"]
        for q in qs:
            c = pick(search(q), names, it['year'])
            if c:
                o = oembed(c['id'])
                if o: res.update(ok=True, id=c['id'], title=o['title'], ch=o.get('author_name'), src='search', q=q); break
            time.sleep(0.5)
    json.dump(res, open(fn, 'w'), ensure_ascii=False)
todo = [n for n in items if not os.path.exists(f'trailers/{n}.json')][:int(sys.argv[2])]
with ThreadPoolExecutor(5) as ex: list(ex.map(job, todo))
done = [json.load(open(f'trailers/{n}.json')) for n in items if os.path.exists(f'trailers/{n}.json')]
print('done', len(done), 'ok', sum(d['ok'] for d in done), 'left', len(items) - len(done))
