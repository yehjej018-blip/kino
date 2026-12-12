// Скриншоты мобильного вида: node tools/shots.js (сервер на 127.0.0.1:4174 должен быть запущен)
const { chromium, devices } = require('@playwright/test');
const BASE = 'http://127.0.0.1:4174/';
const OUT = __dirname + '/../shots/';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ru-RU' });
  const page = await ctx.newPage();
  // В песочнице браузер не ходит в интернет: для кадра с трейлером подставляем превью ролика (скачано curl)
  const thumbs = {};
  await page.route(/youtube-nocookie\.com/, async (route) => {
    const u = new URL(route.request().url());
    const id = (u.pathname.match(/embed\/([^/?]+)/) || [])[1];
    if (!id) return route.fulfill({ status: 200, body: '' });
    if (!thumbs[id]) { try { thumbs[id] = require('child_process').execSync(`curl -sf -m 15 https://i.ytimg.com/vi/${id}/maxresdefault.jpg || curl -s -m 15 https://i.ytimg.com/vi/${id}/hqdefault.jpg`).toString('base64'); } catch (e) { thumbs[id] = ''; } }
    route.fulfill({ status: 200, contentType: 'text/html', body: `<body style="margin:0;background:#000"><img src="data:image/jpeg;base64,${thumbs[id]}" style="width:100%;height:100%;object-fit:cover"></body>` });
  });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  const seed = {
    ver: 2, uid: 123456, name: 'Денис', type: 'all', genres: [], seenMatches: 0, history: [], lib: { seg: 'l', sort: 'recent' },
    votes: {}, at: {}, ratings: {}, partner: { uid: 7, name: 'Аня', likes: [160, 6, 30, 246, 21, 297, 14, 280, 53, 13], at: Date.now() }, matches: [],
  };
  const like = [160, 6, 30, 246, 21, 297, 50, 8, 222, 135, 170, 315];
  const seen = { 1: 9, 10: 8, 26: 7, 80: 6, 87: 9, 227: 4, 165: 10, 316: 8, 5: 7 };
  const nope = [40, 41, 42, 43];
  let t = Date.now();
  like.forEach((id) => { seed.votes[id] = 'l'; seed.at[id] = t--; });
  Object.entries(seen).forEach(([id, r]) => { seed.votes[id] = 's'; seed.at[id] = t--; seed.ratings[id] = r; });
  nope.forEach((id) => { seed.votes[id] = 'n'; seed.at[id] = t--; });
  seed.matches = [160, 6, 30, 246, 21, 297].map((id) => ({ id, at: Date.now() }));
  const mode = process.argv[2] || 'all';

  // 1. Свайп (чистое состояние)
  await page.goto(BASE);
  await page.waitForSelector('#stack .card.is-top img.ok', { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + 'v2-swipe.png' });
  if (await page.locator('#stack .card.is-top [data-play]').count()) {
    await page.locator('#stack .card.is-top [data-play]').click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + 'v2-swipe-trailer.png' });
    await page.locator('#stack .card.is-top .pl-close').click();
  }

  // состояние с данными
  await page.evaluate((s) => localStorage.setItem('kino.v1', JSON.stringify(s)), seed);
  await page.goto(BASE);
  await page.waitForSelector('#stack .card.is-top img.ok', { timeout: 15000 });

  // 2. Детальный экран
  await page.locator('#stack .card.is-top').click({ position: { x: 120, y: 200 } });
  await page.waitForSelector('#detail.on');
  await page.waitForSelector('#d-img.ok');
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + 'v2-detail.png' });
  await page.locator('#d-scroll').evaluate((el) => (el.scrollTop = 420));
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + 'v2-detail-more.png' });
  await page.locator('#d-scroll').evaluate((el) => (el.scrollTop = 0));
  if (await page.locator('#d-play').isVisible()) {
    await page.locator('#d-play').click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + 'v2-detail-trailer.png' });
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // 3. Картотека
  await page.locator('#tabbar [data-go="library"]').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'v2-library.png' });
  await page.locator('#lib-seg [data-seg="s"]').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'v2-library-seen.png' });

  // 4. Совпадения
  await page.locator('#tabbar [data-go="matches"]').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'v2-matches.png' });

  // 5. Позвать в пару, меню
  await page.locator('#open-share').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: OUT + 'v2-share.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.locator('#open-menu').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: OUT + 'v2-menu.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // 6. Совпало!
  await page.locator('#tabbar [data-go="swipe"]').click();
  const code = await page.evaluate(() => window.KinoLink.pack({ uid: 8, name: 'Аня', likes: [160, 6, 30, 246, 21, 297, 50, 8, 222] }));
  await page.goto(BASE + '#' + code);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'v2-match.png' });

  // 7. Десктоп
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('#match-next').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + 'v2-desktop.png', scale: 'css' });
  await browser.close();
})();
