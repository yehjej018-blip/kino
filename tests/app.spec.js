// @ts-check
const { test, expect } = require('@playwright/test');

const topCard = (page) => page.locator('#stack .card.is-top');
const topId = async (page) => Number(await topCard(page).getAttribute('data-id'));
const state = (page) => page.evaluate(() => window.__kino.state());
const item = (page, id) => page.evaluate((i) => window.KINO.items.find((m) => m.id === i), id);

async function drag(page, dx, dy) {
  const box = await topCard(page).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  await page.mouse.up();
}
async function likeTop(page) {
  const id = await topId(page);
  await page.locator('#act-like').click();
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(id));
  return id;
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // @ts-ignore
  page.errors = errors;
  await page.goto('/');
  await expect(topCard(page)).toBeVisible();
});
test.afterEach(async ({ page }) => {
  // @ts-ignore
  expect(page.errors).toEqual([]);
});

test('каталог: 250+ фильмов, 60+ сериалов, жанры не меньше 20, описания без длинных тире', async ({ page }) => {
  const k = await page.evaluate(() => window.KINO);
  const films = k.items.filter((m) => m.type === 'film');
  const series = k.items.filter((m) => m.type === 'series');
  expect(films.length).toBeGreaterThanOrEqual(250);
  expect(series.length).toBeGreaterThanOrEqual(60);
  for (const g of k.genres) expect(k.items.filter((m) => m.genres.includes(g.id)).length, g.name).toBeGreaterThanOrEqual(20);
  const ids = new Set(k.items.map((m) => m.id));
  expect(ids.size).toBe(k.items.length);
  for (const m of k.items) {
    expect(m.description, m.title).not.toContain('—');
    expect(m.genres.length).toBeGreaterThanOrEqual(1);
    expect(m.genres.length).toBeLessThanOrEqual(3);
    if (m.type === 'film') expect(m.duration).toBeGreaterThan(0); else expect(m.seasons).toBeGreaterThan(0);
  }
});

test('свайп вправо лайкает, влево мимо, вверх уже смотрел', async ({ page }) => {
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
  // короткое движение не считается решением
  const d = await topId(page);
  await drag(page, 30, 0);
  await expect(topCard(page)).toHaveAttribute('data-id', String(d));

  await page.locator('#tabbar [data-go="likes"]').click();
  await expect(page.locator('#likes-grid .tile')).toHaveCount(1);
  await expect(page.locator(`#likes-grid .tile[data-id="${a}"]`)).toBeVisible();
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
    await page.locator('#act-nope').click();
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
    await page.locator('#act-nope').click();
  }
  await page.locator('#type-seg [data-type="film"]').click();
  expect((await item(page, await topId(page))).type).toBe('film');
  await expect(topCard(page).locator('.meta')).toContainText('мин');
  // фильтр запоминается
  await page.reload();
  await expect(page.locator('.gchip.on')).toHaveCount(2);
  await expect(page.locator('#type-seg [data-type="film"]')).toHaveClass(/on/);
});

test('ссылка: лайки и имя кодируются в #, сжатие deflate', async ({ page }) => {
  const liked = [await likeTop(page), await likeTop(page), await likeTop(page)];
  await page.locator('#open-share').click();
  await expect(page.locator('#share')).toBeVisible();
  await page.locator('#share-name').fill('Денис');
  await expect(page.locator('#share-link')).toContainText('#z');
  const link = await page.locator('#share-link').textContent();
  expect(link.length).toBeLessThan(400);
  const data = await page.evaluate((l) => window.KinoLink.unpack(l.split('#')[1]), link);
  expect(data.name).toBe('Денис');
  expect(data.likes.sort((x, y) => x - y)).toEqual(liked.sort((x, y) => x - y));
  // 150 лайков всё ещё короткая ссылка
  const big = await page.evaluate(async () => { const ids = window.KINO.items.slice(0, 150).map((m) => m.id); return (await window.KinoLink.pack({ uid: 1, name: 'Денис', likes: ids })).length; });
  expect(big).toBeLessThan(200);
});

test('второй человек открывает ссылку, свайпает, всплывает «Совпало!», и ссылка обратно', async ({ page, browser }) => {
  const liked = [await likeTop(page), await likeTop(page), await likeTop(page), await likeTop(page)];
  await page.locator('#open-share').click();
  await page.locator('#share-name').fill('Денис');
  await expect(page.locator('#share-link')).toContainText('#z');
  const link = await page.locator('#share-link').textContent();
  await page.locator('#share .close').click();

  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const her = await ctx.newPage();
  const herErr = [];
  her.on('pageerror', (e) => herErr.push(e.message));
  await her.goto(link);
  await expect(her.locator('#partner-banner')).toContainText('Денис');
  await expect(her.locator('#partner-banner')).toContainText('4');
  // её колода начинается с его лайков, первый же лайк даёт совпадение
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

  // ещё один его лайк и один свой
  await her.locator('#tabbar [data-go="swipe"]').click();
  await her.locator('#act-like').click();
  await her.locator('#match-next').click();
  await expect(her.locator('#match')).toBeHidden();
  // она отправляет свою ссылку обратно
  await her.locator('#open-share').click();
  await her.locator('#share-name').fill('Аня');
  await expect(her.locator('#share-link')).toContainText('#z');
  const back = await her.locator('#share-link').textContent();

  await page.goto(back.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page.locator('#match')).toBeVisible();
  await expect(page.locator('#match-kicker')).toContainText('Уже совпало 2');
  await page.locator('#match-open').click();
  await expect(page.locator('#matches-grid .tile')).toHaveCount(2);
  await expect(page.locator('#matches-lead')).toContainText('Аня');
  expect(herErr).toEqual([]);
  await ctx.close();
});

test('после перезагрузки лайки, совпадения и партнёр на месте', async ({ page, browser }) => {
  const a = await likeTop(page);
  await likeTop(page);
  const nope = await topId(page);
  await page.locator('#act-nope').click();
  // ссылка от «неё» с одним общим лайком
  const code = await page.evaluate((id) => window.KinoLink.pack({ uid: 7, name: 'Аня', likes: [id, 9999 % 300 + 1] }), a);
  await page.goto('/#' + code);
  await expect(page.locator('#match')).toBeVisible();
  await page.locator('#match-next').click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.locator('#partner-banner')).toContainText('Аня');
  const s = await state(page);
  expect(s.votes[a]).toBe('l');
  expect(s.votes[nope]).toBe('n');
  await expect(topCard(page)).not.toHaveAttribute('data-id', String(a));
  await page.locator('#tabbar [data-go="likes"]').click();
  await expect(page.locator('#likes-grid .tile')).toHaveCount(2);
  await expect(page.locator('#likes-grid .tile-match')).toHaveCount(1);
  await page.locator('#tabbar [data-go="matches"]').click();
  await expect(page.locator(`#matches-grid .tile[data-id="${a}"]`)).toBeVisible();
  // убрать из лайков через карточку
  await page.locator(`#matches-grid .tile[data-id="${a}"]`).click();
  await page.locator('#info-unlike').click();
  await expect(page.locator('#matches-grid .tile')).toHaveCount(0);
});

test('своя ссылка не считается партнёром, битая ссылка не ломает приложение', async ({ page }) => {
  await likeTop(page);
  await page.locator('#open-share').click();
  await expect(page.locator('#share-link')).toContainText('#z');
  const link = await page.locator('#share-link').textContent();
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page.locator('#toast')).toContainText('твоя');
  expect((await state(page)).partner).toBeNull();
  await page.goto('/#zAAAA');
  await expect(page.locator('#toast')).toContainText('не читается');
  await expect(topCard(page)).toBeVisible();
});

test('все постеры на месте и картинками открываются', async ({ page, request }) => {
  const ids = await page.evaluate(() => window.KINO.items.map((m) => m.id));
  for (const id of ids) {
    const r = await request.get(`/img/${id}.webp`);
    expect(r.status(), `img/${id}.webp`).toBe(200);
    const b = await r.body();
    expect(b.length, `img/${id}.webp`).toBeGreaterThan(3000);
    expect(b.slice(8, 12).toString(), `img/${id}.webp`).toBe('WEBP');
  }
  const broken = await page.evaluate(async (list) => {
    const bad = [];
    await Promise.all(list.map((id) => new Promise((ok) => { const i = new Image(); i.onload = () => { if (i.naturalWidth < 150 || i.naturalHeight <= i.naturalWidth) bad.push(id); ok(); }; i.onerror = () => { bad.push(id); ok(); }; i.src = `img/${id}.webp`; })));
    return bad;
  }, ids);
  expect(broken).toEqual([]);
});

test('PWA: манифест, иконки и service worker', async ({ page, request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const i of m.icons) expect((await request.get('/' + i.src)).status()).toBe(200);
  expect((await request.get('/icons/apple-touch-icon.png')).status()).toBe(200);
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), { timeout: 10000 }).toBe(true);
});
