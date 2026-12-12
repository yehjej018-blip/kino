import json, os, sys, time, io, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
UA = {"User-Agent": "kino-app/1.0 (personal project; gzed4259@gmail.com)"}
os.makedirs("pcache", exist_ok=True); os.makedirs("raw", exist_ok=True)

def fetch(url, js=True):
    for i in range(5):
        try:
            time.sleep(0.2)
            d = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
            return json.loads(d) if js else d
        except Exception as e:
            err = e; time.sleep(4 * (i + 1))
    raise err

def thumb(host, title):
    r = fetch(f"https://{host}/w/api.php?" + urllib.parse.urlencode(dict(action="query", titles=title, prop="pageimages", piprop="thumbnail|name", pithumbsize=600, pilicense="any", redirects=1, format="json")))
    for pg in r["query"]["pages"].values():
        t = pg.get("thumbnail")
        if t: return t["source"], t["width"], t["height"], pg.get("pageimage")
    return None

def job(i):
    fn = f"pcache/{i}.json"
    if os.path.exists(fn): return
    o = json.load(open(f"cache/{i}.json"))
    res = dict(i=i, ok=False)
    if o["ok"]:
        order = [("ru.wikipedia.org", o["ru"]), ("en.wikipedia.org", o["en"])] if o["row"][0] == "s" else [("en.wikipedia.org", o["en"]), ("ru.wikipedia.org", o["ru"])]
        for host, t in order:
            if not t: continue
            th = thumb(host, t)
            if not th: continue
            src, w, h, name = th
            if h / w < 1.25: res.setdefault("rejected", []).append([host, name, w, h]); continue
            data = fetch(src, js=False)
            open(f"raw/{i}", "wb").write(data)
            res.update(ok=True, host=host, title=t, file=name, w=w, h=h, src=src)
            break
    json.dump(res, open(fn, "w"), ensure_ascii=False)

n = len(json.load(open("rows.json")))
lim = int(sys.argv[1])
todo = [i for i in range(n) if not os.path.exists(f"pcache/{i}.json")][:lim]
with ThreadPoolExecutor(3) as ex:
    for _ in ex.map(lambda i: (job(i) if True else None), todo): pass
print("left", len([i for i in range(n) if not os.path.exists(f"pcache/{i}.json")]))
