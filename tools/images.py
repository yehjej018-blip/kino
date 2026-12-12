# Собирает постеры: img/<id>.webp (до 780 px, q80, для карточки и шторки) и img/s/<id>.webp (360 px, q76, для сетки).
# Источник: hires/<id>.jpg (IMDb через hires.py), если его нет, остаётся прежний постер из Википедии.
import json, os, sys
from PIL import Image
APP = sys.argv[1]
os.makedirs(f'{APP}/img/s', exist_ok=True)
items = json.load(open(f'{APP}/films.json')); stat = []
for it in items:
    n = it['id']; src = f'hires/{n}.jpg'
    if os.path.exists(src) and json.load(open(f'hires/{n}.json')).get('ok'):
        im = Image.open(src).convert('RGB')
    else:
        im = Image.open(f'{APP}/img/{n}.webp').convert('RGB')  # старый постер
    big = im.resize((780, round(im.height * 780 / im.width)), Image.LANCZOS) if im.width > 780 else im
    big.save(f'{APP}/img/{n}.webp', 'WEBP', quality=80, method=6)
    sm = im.resize((360, round(im.height * 360 / im.width)), Image.LANCZOS) if im.width > 360 else im
    sm.save(f'{APP}/img/s/{n}.webp', 'WEBP', quality=76, method=6)
    stat.append((n, big.width, big.height))
ws = sorted(w for _, w, _ in stat)
print('count', len(stat), 'min w', ws[:5], 'median', ws[len(ws)//2], 'small(<500):', [(n, w) for n, w, h in stat if w < 500])
