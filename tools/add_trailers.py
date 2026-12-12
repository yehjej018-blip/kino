# Дописывает поле trailer (YouTube id, проверен через oEmbed) в films.json и js/data.js. id карточек не трогает.
import json, sys, os, re
APP = sys.argv[1]
items = json.load(open(f'{APP}/films.json'))
src = open(f'{APP}/js/data.js').read()
genres = json.loads(re.search(r'window\.KINO = (.*);\s*$', src, re.S).group(1))['genres']
n = 0
for it in items:
    t = json.load(open(f"trailers/{it['id']}.json"))
    it.pop('trailer', None)
    if t.get('ok') and t.get('id'): it['trailer'] = t['id']; n += 1
data = dict(genres=genres, items=items)
js = '/* Каталог: сгенерирован tools/build.py + tools/add_trailers.py. id не менять, они зашиты в ссылки. Постеры: img/<id>.webp (780 px) и img/s/<id>.webp (360 px). trailer: id ролика YouTube. */\nwindow.KINO = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('},{"id"', '},\n{"id"') + ';\n'
open(f'{APP}/js/data.js', 'w').write(js)
json.dump(items, open(f'{APP}/films.json', 'w'), ensure_ascii=False, indent=1)
print('trailers', n, 'of', len(items))
