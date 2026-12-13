// @ts-check
const { test, expect } = require('@playwright/test');

const topCard = (page) => page.locator('#stack .card.is-top');
const topId = async (page) => Number(await topCard(page).getAttribute('data-id'));
const state = (page) => page.evaluate(() => window.__kino.state());
const item = (page, id) => page.evaluate((i) => window.KINO.items.find((m) => m.id === i), id);
const STUB = '<!doctype html><body style="margin:0;background:#000;color:#fff">stub player</body>';

async function drag(page, dx, dy, loc = topCard(page)) {
  const box = await loc.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  await page.mouse.up();
}
async function act(page, which) {
  const id = await topId(page);
  await page.locator('#act-' + which).click();
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(id));
  return id;
}
const likeTop = (page) => act(page, 'like');
async function openShare(page) {
  await page.locator('#tabbar [data-go="matches"]').click();
  await page.locator('#open-share').click();
  await expect(page.locator('#share')).toHaveClass(/on/);
  await expect(page.locator('#share-link')).toContainText('#z');
}
async function fillName(page, name) {
  await page.locator('#share-name').fill(name);
  await expect.poll(async () => (await page.evaluate((l) => window.KinoLink.unpack(l.split('#')[1]), await page.locator('#share-link').textContent())).name).toBe(name);
}
async function closeSheet(page, sel) {
  await page.keyboard.press('Escape');
  await expect(page.locator(sel)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // @ts-ignore
  page.errors = errors;
  // YouTube в тестах не трогаем: отдаём заглушку плеера
  await page.route(/youtube-nocookie\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: STUB }));
  await page.goto('/');
  await expect(topCard(page)).toBeVisible();
});
test.afterEach(async ({ page }) => {
  // @ts-ignore
  const errs = page.allowNetErrors ? page.errors.filter((e) => !/net::ERR_/.test(e)) : page.errors;
  expect(errs).toEqual([]);
});

test('каталог: 250+ фильмов, 60+ сериалов, трейлеры у 85%+, без длинных тире', async ({ page }) => {
  const k = await page.evaluate(() => window.KINO);
  const films = k.items.filter((m) => m.type === 'film');
  const series = k.items.filter((m) => m.type === 'series');
  expect(films.length).toBeGreaterThanOrEqual(250);
  expect(series.length).toBeGreaterThanOrEqual(60);
  for (const g of k.genres) expect(k.items.filter((m) => m.genres.includes(g.id)).length, g.name).toBeGreaterThanOrEqual(20);
  const ids = new Set(k.items.map((m) => m.id));
  expect(ids.size).toBe(k.items.length);
  // id идут подряд с 1: старые ссылки (битовая маска id) продолжают работать
  expect(Math.max(...ids)).toBe(k.items.length);
  const withTrailer = k.items.filter((m) => m.trailer);
  expect(withTrailer.length / k.items.length).toBeGreaterThanOrEqual(0.85);
  for (const m of withTrailer) expect(m.trailer, m.title).toMatch(/^[\w-]{11}$/);
  for (const m of k.items) {
    expect(m.description, m.title).not.toContain('—');
    expect(m.genres.length).toBeGreaterThanOrEqual(1);
    expect(m.genres.length).toBeLessThanOrEqual(3);
    if (m.type === 'film') expect(m.duration).toBeGreaterThan(0); else expect(m.seasons).toBeGreaterThan(0);
  }
  // в интерфейсе тоже нет длинных тире и кнопок «Отправить девушке»
  const text = await page.evaluate(() => document.body.innerText + document.querySelector('#share').innerText);
  expect(text).not.toContain('—');
  expect(text).not.toMatch(/Отправить (лайки )?девушке|Начать заново/);
  await expect(page.locator('#reset-all, #share-from-likes')).toHaveCount(0);
});

test('свайп вправо хочу, влево мимо, вверх смотрел, короткое движение не решение', async ({ page }) => {
  const a = await topId(page);
  await drag(page, 220, 0);
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(a));
  const b = await topId(page);
  await drag(page, -220, 0);
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(b));
  const c = await topId(page);
  await drag(page, 0, -260);
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(c));
  const s = await state(page);
  expect(s.votes[a]).toBe('l');
  expect(s.votes[b]).toBe('n');
  expect(s.votes[c]).toBe('s');
  const d = await topId(page);
  await drag(page, 30, 0);
  await expect(topCard(page)).toHaveAttribute('data-id', String(d));
  await expect(page.locator('#detail')).toBeHidden();

  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#cnt-l')).toHaveText('1');
  await expect(page.locator('#cnt-s')).toHaveText('1');
  await expect(page.locator('#cnt-n')).toHaveText('1');
  await expect(page.locator('#lib-grid .tile')).toHaveCount(1);
  await expect(page.locator(`#lib-grid .tile[data-id="${a}"]`)).toBeVisible();
});

test('кнопки и отмена', async ({ page }) => {
  const a = await likeTop(page);
  await page.locator('#act-undo').click();
  await expect(topCard(page)).toHaveAttribute('data-id', String(a));
  expect((await state(page)).votes[a]).toBeUndefined();
  await page.locator('#act-seen').click();
  await expect.poll(async () => (await state(page)).votes[a]).toBe('s');
});

test('фильтр жанров (несколько) и фильмы/сериалы', async ({ page }) => {
  await page.locator('.gchip', { hasText: 'Ужасы' }).click();
  await expect(page.locator('.gchip.on')).toHaveCount(1);
  for (let i = 0; i < 4; i++) {
    const m = await item(page, await topId(page));
    expect(m.genres).toContain('ho');
    await act(page, 'nope');
  }
  await page.locator('.gchip', { hasText: 'Анимация' }).click();
  const deck = await page.evaluate(() => window.__kino.deck().map((id) => window.KINO.items.find((m) => m.id === id)));
  expect(deck.length).toBeGreaterThan(20);
  expect(deck.every((m) => m.genres.includes('ho') || m.genres.includes('an'))).toBe(true);
  expect(deck.some((m) => m.genres.includes('an') && !m.genres.includes('ho'))).toBe(true);

  await page.locator('#type-seg [data-type="series"]').click();
  for (let i = 0; i < 3; i++) {
    const m = await item(page, await topId(page));
    expect(m.type).toBe('series');
    expect(m.genres.some((g) => g === 'ho' || g === 'an')).toBe(true);
    await expect(topCard(page).locator('.meta')).toContainText('сезон');
    await act(page, 'nope');
  }
  await page.locator('#type-seg [data-type="film"]').click();
  expect((await item(page, await topId(page))).type).toBe('film');
  await expect(topCard(page).locator('.meta')).toContainText('мин');
  await page.reload();
  await expect(page.locator('.gchip.on')).toHaveCount(2);
  await expect(page.locator('#type-seg [data-type="film"]')).toHaveClass(/on/);
});

test('детальный экран: тап по карточке, похожее с переходом, назад, жест закрытия', async ({ page }) => {
  const id = await topId(page);
  const m = await item(page, id);
  await topCard(page).click({ position: { x: 80, y: 160 } });
  const d = page.locator('#detail');
  await expect(d).toHaveClass(/on/);
  await expect(page.locator('#d-title')).toHaveText(m.title);
  await expect(page.locator('#d-meta')).toContainText(String(m.year));
  await expect(page.locator('#d-desc')).toHaveText(m.description);
  await expect(page.locator('#d-genres button')).toHaveCount(m.genres.length);
  await expect(page.locator('#d-img')).toHaveJSProperty('complete', true);
  // похожее: есть общие жанры
  const sim = page.locator('#d-similar .tile');
  expect(await sim.count()).toBeGreaterThanOrEqual(6);
  const sid = Number(await sim.first().getAttribute('data-id'));
  const sm = await item(page, sid);
  expect(sm.genres.some((g) => m.genres.includes(g))).toBe(true);
  await sim.first().click();
  await expect(page.locator('#d-title')).toHaveText(sm.title);
  await expect(page.locator('#d-back')).toBeVisible();
  await page.locator('#d-back').click();
  await expect(page.locator('#d-title')).toHaveText(m.title);
  await expect(page.locator('#d-back')).toBeHidden();
  // закрыть крестиком
  await page.locator('#detail .hero-close').click();
  await expect(d).toBeHidden();
  // открыть снова и стянуть вниз за ручку
  await topCard(page).click({ position: { x: 80, y: 160 } });
  await expect(d).toHaveClass(/on/);
  await page.waitForTimeout(500);
  await drag(page, 0, 300, page.locator('#detail .sheet-grab'));
  await expect(d).toBeHidden();
  // карточка в колоде осталась, решения нет
  await expect(topCard(page)).toHaveAttribute('data-id', String(id));
  // Esc тоже закрывает
  await topCard(page).click({ position: { x: 80, y: 160 } });
  await expect(d).toHaveClass(/on/);
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
});

test('жанр из детального экрана включает фильтр колоды', async ({ page }) => {
  await topCard(page).click({ position: { x: 80, y: 160 } });
  const g = await page.locator('#d-genres button').first().getAttribute('data-g');
  await page.locator('#d-genres button').first().click();
  await expect(page.locator('#detail')).toBeHidden();
  await expect(page.locator(`.gchip.on[data-g="${g}"]`)).toHaveCount(1);
  expect((await item(page, await topId(page))).genres).toContain(g);
});

test('где смотреть: кнопка в шторке, лист сервисов, ссылки на поиск закодированы', async ({ page }) => {
  // «Всё везде и сразу»: пробелы и ё; «Убийства в одном здании»: сериал с пробелами
  const cases = [[50, 'Всё везде и сразу', 2022], [303, 'Убийства в одном здании', 2021]];
  for (const [id, title, year] of cases) {
    expect((await item(page, id)).title).toBe(title);
    await page.evaluate((i) => window.__kino.open(i), id);
    await expect(page.locator('#detail')).toHaveClass(/on/);
    const btn = page.locator('#d-where');
    await expect(btn).toBeVisible();
    await expect(btn).toHaveText('Где смотреть');
    await btn.click();
    const w = page.locator('#where');
    await expect(w).toHaveClass(/on/);
    await expect(page.locator('#where-for')).toContainText(title);
    await expect(w).toContainText('Откроется поиск, наличие зависит от сервиса');
    const rows = page.locator('#where-list a');
    await expect(rows).toHaveText(['Кинопоиск', 'Иви', 'Кион', 'Okko', 'START']);
    const q = encodeURIComponent(title);
    expect(q).not.toMatch(/[ ё]/);
    const want = {
      kp: 'https://www.kinopoisk.ru/index.php?kp_query=' + encodeURIComponent(title + ' ' + year),
      ivi: 'https://www.ivi.ru/search/?ivi_search=' + q,
      kion: 'https://kion.ru/search?searchValue=' + q,
      okko: 'https://okko.tv/search/' + q,
      start: 'https://start.ru/search?q=' + q,
    };
    for (const [s, href] of Object.entries(want)) {
      const a = page.locator(`#where-list a[data-s="${s}"]`);
      await expect(a).toHaveAttribute('href', href);
      await expect(a).toHaveAttribute('target', '_blank');
      await expect(a).toHaveAttribute('rel', /noopener/);
      // обратное декодирование даёт исходное название
      const u = new URL(href);
      const got = s === 'okko' ? decodeURIComponent(u.pathname.split('/').pop() || '') : [...u.searchParams.values()][0];
      expect(got).toBe(s === 'kp' ? title + ' ' + year : title);
    }
    // Esc закрывает только лист, шторка остаётся
    await page.keyboard.press('Escape');
    await expect(w).toBeHidden();
    await expect(page.locator('#detail')).toHaveClass(/on/);
    await closeSheet(page, '#detail');
  }
  // тап по сервису открывает новую вкладку с поиском (внешний сайт подменён заглушкой)
  await page.context().route(/okko\.tv/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>okko stub</title>' }));
  await page.evaluate(() => window.__kino.open(50));
  await page.locator('#d-where').click();
  await expect(page.locator('#where')).toHaveClass(/on/);
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#where-list a[data-s="okko"]').click()]);
  expect(decodeURIComponent(tab.url())).toBe('https://okko.tv/search/Всё везде и сразу');
  await tab.close();
  await expect(page.locator('#where')).toBeHidden();
  // закрытие шторки закрывает и лист
  await page.locator('#d-where').click();
  await expect(page.locator('#where')).toHaveClass(/on/);
  await page.evaluate(() => document.querySelector('#detail .hero-close').click());
  await expect(page.locator('#detail')).toBeHidden();
  await expect(page.locator('#where')).toBeHidden();
});

test('трейлер: тап играет встроенный YouTube прямо в карточке и в шторке', async ({ page }) => {
  // первая карточка с трейлером
  for (let i = 0; i < 5 && !(await topCard(page).locator('[data-play]').count()); i++) await act(page, 'nope');
  const m = await item(page, await topId(page));
  expect(m.trailer).toBeTruthy();
  await topCard(page).locator('[data-play]').click();
  const fr = topCard(page).locator('.player iframe');
  await expect(fr).toHaveCount(1);
  const src = await fr.getAttribute('src');
  expect(src).toContain('https://www.youtube-nocookie.com/embed/' + m.trailer);
  expect(src).toContain('autoplay=1');
  expect(src).toContain('playsinline=1');
  await expect(topCard(page).locator('.player')).toHaveClass(/loaded/);
  await expect(page.locator('#detail')).toBeHidden(); // тап по кнопке трейлера не открывает шторку
  await topCard(page).locator('.pl-close').click();
  await expect(topCard(page).locator('.player iframe')).toHaveCount(0);
  // свайп во время трейлера останавливает его
  await topCard(page).locator('[data-play]').click();
  await expect(fr).toHaveCount(1);
  await act(page, 'nope');
  await expect(page.locator('#stack iframe')).toHaveCount(0);

  // в шторке: тап по постеру
  await page.evaluate((id) => window.__kino.open(id), m.id);
  await expect(page.locator('#detail')).toHaveClass(/on/);
  await page.locator('#d-img').click();
  await expect(page.locator('#d-player iframe')).toHaveAttribute('src', new RegExp('embed/' + m.trailer));
  await expect(page.locator('#d-yt')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=' + m.trailer);
  await page.locator('#detail .pl-close').click();
  await expect(page.locator('#d-player iframe')).toHaveCount(0);
  await page.locator('#d-play').click();
  await expect(page.locator('#d-player iframe')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detail')).toBeHidden();
  await expect(page.locator('#d-player iframe')).toHaveCount(0);

  // у карточки без трейлера кнопки нет
  const noTrailer = await page.evaluate(() => window.KINO.items.find((x) => !x.trailer));
  if (noTrailer) {
    await page.evaluate((id) => window.__kino.open(id), noTrailer.id);
    await expect(page.locator('#d-play')).toBeHidden();
  }
});

test('трейлер: если YouTube недоступен, показывается запасной экран со ссылкой', async ({ page }) => {
  // @ts-ignore
  page.allowNetErrors = true;
  await page.route(/youtube-nocookie\.com/, (route) => route.abort());
  const m = await page.evaluate(() => window.KINO.items.find((x) => x.trailer));
  await page.evaluate((id) => window.__kino.open(id), m.id);
  await page.locator('#d-play').click();
  await expect(page.locator('#d-player .pl-fail')).toBeVisible();
  await expect(page.locator('#d-player .pl-fail')).toContainText('Трейлер не загрузился');
  await expect(page.locator('#d-player .pl-fail a')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=' + m.trailer);
});

test('картотека: перенос между списками, оценка на постере, убрать', async ({ page }) => {
  const a = await likeTop(page);
  const b = await likeTop(page);
  const c = await act(page, 'seen');
  await act(page, 'nope');
  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#cnt-l')).toHaveText('2');
  await expect(page.locator('#cnt-s')).toHaveText('1');
  await expect(page.locator('#cnt-n')).toHaveText('1');
  // недавние сверху
  await expect(page.locator('#lib-grid .tile').first()).toHaveAttribute('data-id', String(b));

  // Хочу -> Смотрел и оценка 8
  await page.locator(`#lib-grid .tile[data-id="${a}"]`).click();
  await expect(page.locator('#d-status [data-v="l"]')).toHaveClass(/on/);
  await expect(page.locator('#d-rate')).toBeHidden();
  await page.locator('#d-status [data-v="s"]').click();
  await expect(page.locator('#d-status [data-v="s"]')).toHaveClass(/on/);
  await expect(page.locator('#d-rate')).toBeVisible();
  await page.locator('#d-rate-row [data-r="8"]').click();
  await expect(page.locator('#d-rate-val')).toHaveText('8 из 10');
  await closeSheet(page, '#detail');
  await expect(page.locator('#cnt-l')).toHaveText('1');
  await expect(page.locator('#cnt-s')).toHaveText('2');
  await page.locator('#lib-seg [data-seg="s"]').click();
  const rt = page.locator(`#lib-grid .tile[data-id="${a}"] .rt`);
  await expect(rt).toHaveText('8');
  await expect(rt).toHaveClass(/r-hi/);
  expect((await state(page)).ratings[a]).toBe(8);

  // оценка 3 у второго, сортировка по оценке
  await page.locator(`#lib-grid .tile[data-id="${c}"]`).click();
  await page.locator('#d-rate-row [data-r="3"]').click();
  await closeSheet(page, '#detail');
  await expect(page.locator(`#lib-grid .tile[data-id="${c}"] .rt`)).toHaveClass(/r-lo/);
  await page.locator('#lib-sort').selectOption('rating');
  await expect(page.locator('#lib-grid .tile').first()).toHaveAttribute('data-id', String(a));
  await expect(page.locator('#lib-sort-label')).toHaveText('По моей оценке');

  // Смотрел -> Мимо: оценка сбрасывается
  await page.locator(`#lib-grid .tile[data-id="${a}"]`).click();
  await page.locator('#d-status [data-v="n"]').click();
  await closeSheet(page, '#detail');
  await expect(page.locator('#cnt-s')).toHaveText('1');
  await expect(page.locator('#cnt-n')).toHaveText('2');
  expect((await state(page)).ratings[a]).toBeUndefined();

  // убрать совсем: карточка возвращается в колоду
  await page.locator('#lib-seg [data-seg="n"]').click();
  await page.locator(`#lib-grid .tile[data-id="${a}"]`).click();
  await page.locator('#d-remove').click();
  await closeSheet(page, '#detail');
  await expect(page.locator('#cnt-n')).toHaveText('1');
  expect(await page.evaluate((id) => window.__kino.deck().includes(id), a)).toBe(true);
  // всё сохраняется после перезагрузки
  await page.reload();
  const s = await state(page);
  expect(s.votes[a]).toBeUndefined();
  expect(s.votes[b]).toBe('l');
  expect(s.ratings[c]).toBe(3);
});

test('картотека: поиск по названию и по всему каталогу, сортировка, подборки', async ({ page }) => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kino.v1'));
    [246, 160, 1, 30].forEach((id, i) => { s.votes[id] = 'l'; s.at[id] = 1000 + i; });
    localStorage.setItem('kino.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#lib-grid .tile')).toHaveCount(4);
  await expect(page.locator('#lib-collections .coll')).toHaveCount(5);
  // сортировка по названию
  await page.locator('#lib-sort').selectOption('title');
  const titles = await page.locator('#lib-grid .tile-t').allTextContents();
  expect(titles).toEqual([...titles].sort((x, y) => x.localeCompare(y, 'ru')));
  // по году
  await page.locator('#lib-sort').selectOption('year');
  const years = (await page.locator('#lib-grid .tile-m').allTextContents()).map((t) => parseInt(t, 10));
  expect(years).toEqual([...years].sort((x, y) => y - x));
  // поиск (ё = е, регистр не важен)
  await page.locator('#lib-search').fill('ПУСАН');
  await expect(page.locator('#lib-grid .tile')).toHaveCount(1);
  await expect(page.locator('#lib-grid .tile')).toHaveAttribute('data-id', '246');
  await expect(page.locator('#lib-collections .coll')).toHaveCount(0);
  // нет в списке, но есть в каталоге
  await page.locator('#lib-search').fill('сталкер');
  await expect(page.locator('#lib-grid .tile')).toHaveCount(0);
  await expect(page.locator('#lib-empty')).toBeVisible();
  await expect(page.locator('#lib-catalog-grid .tile[data-id="280"]')).toBeVisible();
  await page.locator('#lib-catalog-grid .tile[data-id="280"]').click();
  await page.locator('#d-status [data-v="l"]').click();
  await closeSheet(page, '#detail');
  await expect(page.locator('#lib-grid .tile[data-id="280"]')).toBeVisible();
  await page.locator('#lib-search-clear').click();
  await expect(page.locator('#lib-grid .tile')).toHaveCount(5);
  // поиск по году
  await page.locator('#lib-search').fill('2016');
  expect(await page.locator('#lib-grid .tile').count()).toBeGreaterThanOrEqual(2);
});

test('шаринг: одна точка во вкладке «Совпадения», лайки и имя в #, сжатие', async ({ page }) => {
  const liked = [await likeTop(page), await likeTop(page), await likeTop(page)];
  await openShare(page);
  await fillName(page, 'Денис');
  await expect(page.locator('#share-link')).toContainText('#z');
  const link = await page.locator('#share-link').textContent();
  expect(link.length).toBeLessThan(400);
  const data = await page.evaluate((l) => window.KinoLink.unpack(l.split('#')[1]), link);
  expect(data.name).toBe('Денис');
  expect(data.likes.sort((x, y) => x - y)).toEqual(liked.sort((x, y) => x - y));
  const big = await page.evaluate(async () => { const ids = window.KINO.items.slice(0, 150).map((m) => m.id); return (await window.KinoLink.pack({ uid: 1, name: 'Денис', likes: ids })).length; });
  expect(big).toBeLessThan(200);
  // старый формат ссылки (v1) читается как раньше
  const raw = await page.evaluate(() => Array.from(window.KinoLink.encodeRaw({ uid: 5, name: 'Аня', likes: [3, 17, 354] })));
  expect(raw[0]).toBe(1);
  const back = await page.evaluate((r) => window.KinoLink.decodeRaw(Uint8Array.from(r)), raw);
  expect(back).toEqual({ uid: 5, name: 'Аня', likes: [3, 17, 354] });
});

test('второй человек открывает ссылку, свайпает, «Совпало!», и ссылка обратно', async ({ page, browser }) => {
  const liked = [await likeTop(page), await likeTop(page), await likeTop(page), await likeTop(page)];
  await openShare(page);
  await fillName(page, 'Денис');
  const link = await page.locator('#share-link').textContent();
  await closeSheet(page, '#share');

  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const her = await ctx.newPage();
  const herErr = [];
  her.on('pageerror', (e) => herErr.push(e.message));
  await her.goto(link);
  await expect(her.locator('#partner-banner')).toContainText('Денис');
  await expect(her.locator('#partner-banner')).toContainText('4');
  const first = await topId(her);
  expect(liked).toContain(first);
  await her.locator('#act-like').click();
  await expect(her.locator('#match')).toBeVisible();
  await expect(her.locator('.match-title')).toHaveText('Совпало!');
  await expect(her.locator('#match-name')).toHaveText((await item(her, first)).title);
  await her.locator('#match-open').click();
  await expect(her.locator('#tab-matches')).toBeVisible();
  await expect(her.locator('#matches-grid .tile')).toHaveCount(1);
  const poster = her.locator('#matches-grid .tile img');
  await expect(poster).toHaveJSProperty('complete', true);
  expect(await poster.evaluate((i) => i.naturalWidth)).toBeGreaterThan(100);
  await expect(her.locator('#invite-title')).toHaveText('Отправить свою ссылку');

  await her.locator('#tabbar [data-go="swipe"]').click();
  await her.locator('#act-like').click();
  await her.locator('#match-next').click();
  await expect(her.locator('#match')).toBeHidden();
  await her.locator('#tabbar [data-go="matches"]').click();
  await expect(her.locator('#pick-random')).toBeVisible();
  await her.locator('#pick-random').click();
  await expect(her.locator('#detail')).toHaveClass(/on/);
  expect(liked).toContain(Number(await her.locator('#detail').getAttribute('data-id')));
  await her.keyboard.press('Escape');
  await her.locator('#open-share').click();
  await fillName(her, 'Аня');
  await expect(her.locator('#share-link')).toContainText('#z');
  const back = await her.locator('#share-link').textContent();

  await page.goto(back.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page.locator('#match')).toBeVisible();
  await expect(page.locator('#match-sub')).toContainText('Уже совпало 2');
  await page.locator('#match-open').click();
  await expect(page.locator('#matches-grid .tile')).toHaveCount(2);
  await expect(page.locator('#matches-lead')).toContainText('Аня');
  await expect(page.locator('#badge')).toBeHidden();
  expect(herErr).toEqual([]);
  await ctx.close();
});

test('после перезагрузки списки, совпадения и партнёр на месте', async ({ page }) => {
  const a = await likeTop(page);
  await likeTop(page);
  const nope = await act(page, 'nope');
  const code = await page.evaluate((id) => window.KinoLink.pack({ uid: 7, name: 'Аня', likes: [id, 9999 % 300 + 1] }), a);
  await page.goto('/#' + code);
  await expect(page.locator('#match')).toBeVisible();
  await page.locator('#match-next').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#badge')).toHaveText('1');
  await page.reload();
  await expect(page.locator('#partner-banner')).toContainText('Аня');
  const s = await state(page);
  expect(s.votes[a]).toBe('l');
  expect(s.votes[nope]).toBe('n');
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(a));
  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#lib-grid .tile')).toHaveCount(2);
  await expect(page.locator('#lib-grid .tile-match')).toHaveCount(1);
  await page.locator('#tabbar [data-go="matches"]').click();
  await expect(page.locator(`#matches-grid .tile[data-id="${a}"]`)).toBeVisible();
  // перенос из «Хочу» в «Мимо» убирает совпадение
  await page.locator(`#matches-grid .tile[data-id="${a}"]`).click();
  await page.locator('#d-status [data-v="n"]').click();
  await closeSheet(page, '#detail');
  await expect(page.locator('#matches-grid .tile')).toHaveCount(0);
});

test('своя ссылка не считается партнёром, битая ссылка не ломает приложение', async ({ page }) => {
  await likeTop(page);
  await openShare(page);
  const link = await page.locator('#share-link').textContent();
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page.locator('#toast')).toContainText('твоя');
  expect((await state(page)).partner).toBeNull();
  await page.goto('/#zAAAA');
  await expect(page.locator('#toast')).toContainText('не читается');
  await page.locator('#tabbar [data-go="swipe"]').click();
  await expect(topCard(page)).toBeVisible();
});

test('сброс всего только через меню с подтверждением', async ({ page }) => {
  await likeTop(page);
  await act(page, 'seen');
  const uid = (await state(page)).uid;
  await page.locator('#open-menu').click();
  await expect(page.locator('#menu')).toHaveClass(/on/);
  await expect(page.locator('#menu-stat')).toContainText('354');
  await page.locator('#menu-reset').click();
  await expect(page.locator('#menu-confirm')).toBeVisible();
  await page.locator('#reset-cancel').click();
  await expect(page.locator('#menu-main')).toBeVisible();
  expect(Object.keys((await state(page)).votes).length).toBe(2);
  await page.locator('#menu-reset').click();
  await page.locator('#reset-ok').click();
  await expect(page.locator('#menu')).toBeHidden();
  const s = await state(page);
  expect(s.votes).toEqual({});
  expect(s.ratings).toEqual({});
  expect(s.uid).toBe(uid); // ссылки, уже отправленные второй половинке, продолжают узнаваться
  await page.reload();
  expect(Object.keys((await state(page)).votes).length).toBe(0);
});

test('миграция: данные старой версии сохраняются', async ({ page }) => {
  const old = {
    uid: 4242, name: 'Денис', votes: { 1: 'l', 2: 'l', 3: 's', 4: 'n', 5: 'l' }, history: [4, 1, 2, 3, 5],
    partner: { uid: 5, name: 'Аня', likes: [2, 7], at: 1 }, matches: [{ id: 2, at: 1 }], type: 'film', genres: ['dr'], seenMatches: 1,
  };
  await page.evaluate((o) => localStorage.setItem('kino.v1', JSON.stringify(o)), old);
  await page.reload();
  const s = await state(page);
  expect(s.ver).toBe(2);
  expect(s.uid).toBe(4242);
  expect(s.votes).toEqual(old.votes);
  expect(Object.keys(s.at).sort()).toEqual(['1', '2', '3', '4', '5']);
  expect(s.at[5]).toBeGreaterThan(s.at[1]); // порядок из history: последние сверху
  expect(s.ratings).toEqual({});
  await expect(page.locator('#type-seg [data-type="film"]')).toHaveClass(/on/);
  await expect(page.locator('#partner-banner')).toContainText('Аня');
  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#cnt-l')).toHaveText('3');
  await expect(page.locator('#cnt-s')).toHaveText('1');
  await expect(page.locator('#cnt-n')).toHaveText('1');
  await expect(page.locator('#lib-grid .tile').first()).toHaveAttribute('data-id', '5');
  await expect(page.locator('#lib-grid .tile[data-id="2"] .tile-match')).toHaveCount(1);
  await page.locator('#tabbar [data-go="matches"]').click();
  await expect(page.locator('#matches-grid .tile')).toHaveCount(1);
  // после миграции сохранено в новом виде, повторная загрузка ничего не меняет
  const at1 = (await state(page)).at;
  await page.reload();
  expect((await state(page)).at).toEqual(at1);
});

test('все постеры на месте в двух размерах', async ({ page, request }) => {
  const ids = await page.evaluate(() => window.KINO.items.map((m) => m.id));
  for (const id of ids) {
    for (const path of [`/img/${id}.webp`, `/img/s/${id}.webp`]) {
      const r = await request.get(path);
      expect(r.status(), path).toBe(200);
      const b = await r.body();
      expect(b.length, path).toBeGreaterThan(3000);
      expect(b.slice(8, 12).toString(), path).toBe('WEBP');
    }
  }
  const res = await page.evaluate(async (list) => {
    const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok([0, 0]); i.src = src; });
    const out = [];
    for (let k = 0; k < list.length; k += 40) out.push(...(await Promise.all(list.slice(k, k + 40).map(async (id) => [id, await load(`img/${id}.webp`), await load(`img/s/${id}.webp`)]))));
    return out;
  }, ids);
  const bad = res.filter(([, b, s]) => b[0] < 250 || b[1] <= b[0] || s[0] < 250 || s[0] > 360);
  expect(bad).toEqual([]);
  const hiRes = res.filter(([, b]) => b[0] >= 700).length;
  expect(hiRes / ids.length).toBeGreaterThanOrEqual(0.85);
  // в сетке грузится маленькая версия
  await page.locator('#tabbar [data-go="library"]').click();
  await expect(page.locator('#lib-collections .tile img').first()).toHaveAttribute('src', /img\/s\//);
});

test('PWA: манифест, иконки и service worker новой версии', async ({ page, request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const i of m.icons) expect((await request.get('/' + i.src)).status()).toBe(200);
  expect((await request.get('/icons/apple-touch-icon.png')).status()).toBe(200);
  const sw = await (await request.get('/sw.js')).text();
  expect(sw).toContain("'kino-v3'");
  expect(sw).toContain("'kino-img-v2'");
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), { timeout: 10000 }).toBe(true);
});
