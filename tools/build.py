import json, os, re, io
from PIL import Image
rows = json.load(open('rows.json'))
lab = json.load(open('countries.json')); lab['Q884'] = 'Южная Корея'
GEN = [('dr','Драма'),('co','Комедия'),('th','Триллер'),('ho','Ужасы'),('sf','Фантастика'),('lo','Про любовь'),('de','Детектив'),('cr','Криминал'),('ad','Приключения'),('an','Анимация'),('cz','Под плед'),('mb','Мозговынос')]
RENAME = {'Оно преследует':'Оно приходит за тобой','Фрэнсис Ха':'Милая Фрэнсис','Проект Флорида':'Проект «Флорида»','Палм-Спрингс':'Зависнуть в Палм-Спрингс',
 'Граница':'На границе миров','Матушка':'Мать','Сын в отца':'Каков отец, таков и сын','Наша младшая сестра':'Наша младшая сестрёнка','Слепая мелодия':'Стреляйте в пианиста',
 'Остров на Луне':'Робинзон на Луне','Как снять кино о зомби':'Зомби одним планом!','Мигающие огни':'Мерцающие огни','Ягнёнок':'Агнец','Жизнь как сон':'Жизни матрёшки',
 'Королевство':'Королевство зомби','Любовь, смерть и роботы':'Любовь. Смерть. Роботы','Провожающая в последний путь Фрирен':'Фрирен','Отбросы':'Шершни','Возвращённые':'На зов скорби',
 'Хромые лошади':'Медленные лошади','Невероятное':'Невозможно поверить','Резервационные псы':'Псы резервации','Распад':'Отмена','Поисковая группа':'В поиске','Хитрый Пит':'Подлый Пит',
 'Байки из Петли':'Рассказы из Петли','Хакс':'Хитрости','Внешний предел':'Внешние сферы','Горничная':'Уборщица','Плохие сёстры':'Заговор сестёр Гарви'}
SEAS = {'Топи':1,'Голубоглазый самурай':1,'Станция одиннадцать':1,'Рипли':1,'Горничная':1}
DROP = {'Королевство', 'Провожающая в последний путь Фрирен'}  # постер оказался от аниме/манги, а не сериала
os.makedirs('../img', exist_ok=True)
items = []; nid = 0
for i, r in enumerate(rows):
    p = json.load(open(f'pcache/{i}.json'))
    if not p['ok'] or (r[0]=='s' and r[1] in DROP): continue
    o = json.load(open(f'cache/{i}.json'))
    kind, ru, en, year, g, d = r
    nid += 1
    im = Image.open(f'raw/{i}').convert('RGB')
    if im.width > 360: im = im.resize((360, round(im.height * 360 / im.width)), Image.LANCZOS)
    im.save(f'../img/{nid}.webp', 'WEBP', quality=74, method=6)
    title = RENAME.get(ru, ru)
    orig = (o['orig'][0] if o['orig'] else (o['en_label'] or '')).strip()
    if re.search('[а-яё]', orig.lower()) and kind == 'f' and orig.lower() == title.lower(): orig = title
    countries = [lab.get(q, q) for q in o['countries']]
    countries = list(dict.fromkeys(countries))[:2]
    it = dict(id=nid, type='film' if kind == 'f' else 'series', title=title, original=orig or title, year=year, country=', '.join(countries))
    if kind == 'f': it['duration'] = o['dur']
    else: it['seasons'] = o['seasons'] or SEAS.get(ru)
    it.update(genres=g, description=d, wiki=p['src'] if p.get('src','').startswith('https://') and False else None)
    it['wiki'] = 'https://' + p['host'] + '/wiki/' + p['title'].replace(' ', '_')
    items.append(it)
for it in items:
    assert '—' not in it['description'], it
data = dict(genres=[dict(id=a, name=b) for a, b in GEN], items=items)
js = '/* Каталог: сгенерирован kino-src/build.py. id не менять, они зашиты в ссылки. Постеры: img/<id>.webp из Википедии (см. wiki). */\nwindow.KINO = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('},{"id"', '},\n{"id"') + ';\n'
open('../js/data.js', 'w').write(js)
json.dump(items, open('../films.json', 'w'), ensure_ascii=False, indent=1)
import collections
print(len(items), collections.Counter(x['type'] for x in items))
print({b: sum(a in x['genres'] for x in items) for a, b in GEN})
print({t: {b: sum(a in x['genres'] and x['type']==t for x in items) for a, b in GEN} for t in ('film','series')})
c = collections.Counter(x['country'].split(', ')[0] for x in items); print(c.most_common())
ru = [x['title'] for x in items if re.search('СССР|Россия', x['country'])]; print(len(ru), ru)
