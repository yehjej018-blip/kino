import json, re, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
UA = {"User-Agent": "kino-app/1.0 (personal project; gzed4259@gmail.com)"}

class Net(Exception): pass
def get(url, tries=5):
    for i in range(tries):
        try:
            time.sleep(0.15)
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30))
        except Exception as e:
            time.sleep(3 * (i + 1))
    raise Net(url)

def api(host, **p):
    p.setdefault("format", "json")
    return get(f"https://{host}/w/api.php?" + urllib.parse.urlencode(p))

FILM = {"Q11424", "Q20650540", "Q100269041", "Q202866", "Q24862", "Q506240", "Q29168811", "Q17517379", "Q20667187", "Q1257444", "Q226730", "Q93204", "Q24869", "Q18011172", "Q112158242", "Q130232", "Q4765080", "Q622548", "Q28968511", "Q1361932"}
SER = {"Q5398426", "Q63952888", "Q1259759", "Q117467246", "Q581714", "Q526877", "Q21191270", "Q15416", "Q7724161", "Q1366112", "Q3464665", "Q1268201", "Q100269041", "Q113671041", "Q63952889", "Q74262765", "Q24856"}

def ent(q):
    r = get("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode(dict(action="wbgetentities", ids=q, props="claims|labels|sitelinks", languages="ru|en", format="json")))
    return r and r["entities"].get(q)

def claims(e, p):
    return [c["mainsnak"].get("datavalue", {}).get("value") for c in e.get("claims", {}).get(p, []) if c["mainsnak"].get("datavalue")]

def years(e):
    ys = set()
    for p in ("P577", "P580", "P571"):
        for v in claims(e, p):
            m = re.match(r"[+-](\d{4})", v["time"]); ys.add(int(m.group(1)))
    return ys

def page_q(host, title):
    r = api(host, action="query", titles=title, prop="pageprops|pageimages", piprop="thumbnail|name", pithumbsize=400, pilicense="any", redirects=1)
    if not r: return None
    for pid, pg in r["query"]["pages"].items():
        if "missing" in pg: return None
        pp = pg.get("pageprops", {})
        if "disambiguation" in pp: return None
        return dict(title=pg["title"], q=pp.get("wikibase_item"), thumb=pg.get("thumbnail", {}).get("source"), host=host)

def check(info, kind, year):
    if not info or not info.get("q"): return None
    e = ent(info["q"])
    if not e: return None
    inst = {v["id"] for v in claims(e, "P31")}
    ok_kind = inst & (FILM if kind == "f" else SER)
    ys = years(e)
    ok_year = any(abs(y - year) <= 1 for y in ys)
    if not ok_kind or not ok_year:
        return dict(bad=True, inst=sorted(inst), years=sorted(ys), title=info["title"])
    return e

def thumb_for(host, title):
    i = page_q(host, title); return i and i.get("thumb")

def resolve(row):
    kind, ru, en, year, g, d = row
    host = "ru.wikipedia.org" if re.search("[а-яА-Я]", en) else "en.wikipedia.org"
    base = re.sub(r" \(.*\)$", "", en)
    cands = [en]
    if host.startswith("en"):
        suf = "film" if kind == "f" else "TV series"
        cands += [f"{base} ({year} {suf})", f"{base} ({suf})", base]
    else:
        suf = "фильм" if kind == "f" else "телесериал"
        cands += [f"{base} ({suf}, {year})", f"{base} ({suf})", base]
    tried = []
    for t in dict.fromkeys(cands):
        info = page_q(host, t)
        e = check(info, kind, year)
        if isinstance(e, dict) and e.get("bad"): tried.append(e); continue
        if e: break
    else:
        # search fallback
        sr = api(host, action="query", list="search", srsearch=f"{base} {year} " + ("film" if kind == "f" else "series"), srlimit=5)
        e = None
        for hit in (sr or {}).get("query", {}).get("search", []):
            nb = lambda x: re.sub(r"[^a-zа-я0-9]", "", re.sub(r" \(.*\)$", "", x.lower()))
            if nb(hit["title"]) != nb(base): continue
            info = page_q(host, hit["title"]); e = check(info, kind, year)
            if e and not e.get("bad"): break
            e = None
        if not e:
            return dict(row=row, ok=False, tried=tried)
    sl = e.get("sitelinks", {})
    en_t = sl.get("enwiki", {}).get("title"); ru_t = sl.get("ruwiki", {}).get("title")
    thumb = None; src = None
    for h, t in (("en.wikipedia.org", en_t), ("ru.wikipedia.org", ru_t)):
        if t:
            th = thumb_for(h, t)
            if th: thumb, src = th, f"https://{h}/wiki/" + urllib.parse.quote(t.replace(" ", "_")); break
    dur = None
    for v in claims(e, "P2047"):
        try:
            a = float(v["amount"]); u = v.get("unit", "")
            if u.endswith("Q7727"): dur = round(a)
            elif u.endswith("Q11574"): dur = round(a / 60)
            elif u.endswith("Q25235"): dur = round(a * 60)
            if dur: break
        except Exception: pass
    seasons = None
    for v in claims(e, "P2437"):
        try: seasons = int(float(v["amount"])); break
        except Exception: pass
    countries = [v["id"] for v in claims(e, "P495")]
    orig = [v["text"] for v in claims(e, "P1476")]
    return dict(row=row, ok=True, q=e["id"], en=en_t, ru=ru_t, ru_label=e.get("labels", {}).get("ru", {}).get("value"),
                en_label=e.get("labels", {}).get("en", {}).get("value"), orig=orig, years=sorted(years(e)), dur=dur, seasons=seasons,
                countries=countries, thumb=thumb, src=src)

import os
rows = json.load(open("rows.json"))
def job(ir):
    i, r = ir; fn = f"cache/{i}.json"
    if os.path.exists(fn): return json.load(open(fn))
    try: o = resolve(r)
    except Net: return None
    json.dump(o, open(fn, "w"), ensure_ascii=False); return o
lim = int(sys.argv[1]) if len(sys.argv) > 1 else 10**9
todo = [(i, r) for i, r in enumerate(rows) if not os.path.exists(f"cache/{i}.json")][:lim]
with ThreadPoolExecutor(3) as ex: list(ex.map(job, todo))
print("left", len([1 for i in range(len(rows)) if not os.path.exists(f"cache/{i}.json")]))
if len(sys.argv) > 1: sys.exit()
out = [json.load(open(f"cache/{i}.json")) for i in range(len(rows))]
json.dump(out, open("resolved.json", "w"), ensure_ascii=False, indent=1)
print("ok", sum(o["ok"] for o in out), "thumb", sum(bool(o.get("thumb")) for o in out))
for o in out:
    if not o["ok"]: print("FAIL", o["row"][1], o["row"][2], o.get("tried"))
    elif not o.get("thumb"): print("NOTHUMB", o["row"][1], o["en"], o["ru"])
