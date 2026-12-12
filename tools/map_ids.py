# Сопоставляет id карточек со строками rows.json (повторяет логику build.py) и берёт Q-id Wikidata
import json, os, sys
SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
rows = json.load(open(f'{SRC}/rows.json'))
DROP = {'Королевство', 'Провожающая в последний путь Фрирен'}
out = {}; nid = 0
for i, r in enumerate(rows):
    p = json.load(open(f'{SRC}/pcache/{i}.json'))
    if not p['ok'] or (r[0] == 's' and r[1] in DROP): continue
    o = json.load(open(f'{SRC}/cache/{i}.json'))
    nid += 1
    out[nid] = dict(row=i, q=o['q'], en=o.get('en'), orig=(o['orig'][0] if o['orig'] else o.get('en_label')), year=r[3], kind=r[0])
json.dump(out, open('idmap.json', 'w'), ensure_ascii=False, indent=0)
print(len(out))
