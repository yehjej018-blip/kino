(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ITEMS = window.KINO.items;
  const GENRES = window.KINO.genres; // [{id, name}]
  const BY_ID = new Map(ITEMS.map((m) => [m.id, m]));
  const GNAME = Object.fromEntries(GENRES.map((g) => [g.id, g.name]));
  const KEY = 'kino.v1'; // ключ прежний, чтобы старые лайки остались на месте
  const VER = 2;

  // ---------- Состояние ----------
  // votes: id -> 'l' (хочу посмотреть) | 's' (смотрел) | 'n' (мимо); at: id -> когда положили в список; ratings: id -> 1..10
  function fresh() {
    return { ver: VER, uid: (Math.random() * 2 ** 32) >>> 0, name: '', votes: {}, at: {}, ratings: {}, history: [], partner: null, matches: [], type: 'all', genres: [], seenMatches: 0, lib: { seg: 'l', sort: 'recent' } };
  }
  function migrate(old) {
    const s = Object.assign(fresh(), old);
    if (!old.ver || old.ver < 2) {
      // в v1 не было времени добавления: восстанавливаем порядок по history (новые в конце)
      const ids = Object.keys(s.votes).map(Number);
      const hist = (s.history || []).filter((id) => s.votes[id]);
      const order = [...ids.filter((id) => !hist.includes(id)), ...hist];
      const now = Date.now();
      s.at = {}; order.forEach((id, i) => { s.at[id] = now - (order.length - i) * 1000; });
      s.ratings = {}; s.lib = { seg: 'l', sort: 'recent' }; s.ver = VER;
    }
    if (!s.lib) s.lib = { seg: 'l', sort: 'recent' };
    if (!s.at) s.at = {};
    if (!s.ratings) s.ratings = {};
    return s;
  }
  let S;
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); S = raw ? migrate(raw) : fresh(); } catch (e) { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  save();

  const idsWith = (v) => Object.keys(S.votes).filter((k) => S.votes[k] === v).map(Number);
  const likes = () => idsWith('l');
  const partnerSet = () => new Set(S.partner ? S.partner.likes : []);

  // Порядок колоды: перемешан один раз по uid, лайки партнёра идут первыми
  function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const ORDER = (() => { const a = ITEMS.map((m) => m.id); const r = rng(S.uid); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })();

  function deck() {
    const ps = partnerSet();
    const ok = (m) => (S.type === 'all' || m.type === S.type) && (!S.genres.length || m.genres.some((g) => S.genres.includes(g)));
    const rest = ORDER.filter((id) => !S.votes[id] && ok(BY_ID.get(id)));
    return [...rest.filter((id) => ps.has(id)), ...rest.filter((id) => !ps.has(id))];
  }

  // ---------- Вспомогательное ----------
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2400); }
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  const big = (m) => 'img/' + m.id + '.webp';
  const small = (m) => 'img/s/' + m.id + '.webp';
  const pimg = (m, sizes, lazy = true) => `<img class="pi" src="${small(m)}" srcset="${small(m)} 360w, ${big(m)} 780w" sizes="${sizes}" alt="" ${lazy ? 'loading="lazy"' : ''} decoding="async" draggable="false">`;
  const dur = (min) => (min >= 60 ? Math.floor(min / 60) + ' ч' + (min % 60 ? ' ' + (min % 60) + ' мин' : '') : min + ' мин');
  function meta(m) {
    const len = m.type === 'series' ? m.seasons + ' ' + plural(m.seasons, 'сезон', 'сезона', 'сезонов') : (m.duration ? dur(m.duration) : '');
    return [m.type === 'series' ? 'Сериал' : null, m.year, m.country, len].filter(Boolean).join(' · ');
  }
  const genresText = (m) => m.genres.map((g, i) => (i ? GNAME[g].toLowerCase() : GNAME[g])).join(', ');
  const pname = () => (S.partner && S.partner.name) || 'Вторая половинка';
  const rateCls = (r) => (r >= 7 ? 'r-hi' : r >= 5 ? 'r-mid' : 'r-lo');
  const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const SEARCH = new Map(ITEMS.map((m) => [m.id, norm([m.title, m.original, m.year, m.country, m.genres.map((g) => GNAME[g]).join(' '), m.type === 'series' ? 'сериал' : 'фильм'].join(' '))]));

  // Снимаем скелетон с постера, когда картинка пришла
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ok', 'err'); }, true);

  // ---------- Списки и статусы ----------
  function setStatus(id, v, fromDeck) {
    const prev = S.votes[id];
    if (v) { S.votes[id] = v; if (prev !== v) S.at[id] = Date.now(); } else { delete S.votes[id]; delete S.at[id]; }
    if (v !== 's') delete S.ratings[id];
    if (prev === 'l' && v !== 'l') S.matches = S.matches.filter((x) => x.id !== id);
    let matched = false;
    if (v === 'l' && partnerSet().has(id) && !S.matches.some((x) => x.id === id)) { S.matches.unshift({ id, at: Date.now() }); matched = true; }
    if (fromDeck) { S.history.push(id); if (S.history.length > 50) S.history.shift(); }
    else S.history = S.history.filter((x) => x !== id);
    save(); renderDeck(); renderLists();
    if (matched) showMatch([id]);
    return matched;
  }

  // ---------- Фильтры ----------
  function renderFilters() {
    $$('#type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === S.type));
    $('#genre-chips').innerHTML = GENRES.map((g) => `<button type="button" class="gchip${S.genres.includes(g.id) ? ' on' : ''}" data-g="${g.id}" aria-pressed="${S.genres.includes(g.id)}">${esc(g.name)}</button>`).join('');
  }
  $('#type-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.type = b.dataset.type; save(); renderFilters(); renderDeck(); });
  $('#genre-chips').addEventListener('click', (e) => {
    const b = e.target.closest('.gchip'); if (!b) return;
    const g = b.dataset.g; S.genres = S.genres.includes(g) ? S.genres.filter((x) => x !== g) : [...S.genres, g];
    save(); renderFilters(); renderDeck();
  });
  $('#reset-filters').addEventListener('click', () => { S.type = 'all'; S.genres = []; save(); renderFilters(); renderDeck(); });

  // ---------- Колода ----------
  function cardHtml(m, top) {
    return `<article class="card${top ? ' is-top' : ''}" data-id="${m.id}">
      <img class="card-img pi" src="${big(m)}" alt="${esc(m.title)}" draggable="false" ${top ? 'fetchpriority="high"' : 'loading="lazy"'}>
      <span class="stamp s-like">Хочу</span><span class="stamp s-nope">Мимо</span><span class="stamp s-seen">Смотрел</span>
      ${m.trailer ? '<button type="button" class="card-play" data-play aria-label="Смотреть трейлер"><svg><use href="#i-play"/></svg><span>Трейлер</span></button>' : ''}
      <div class="player" hidden></div>
      <div class="card-info">
        <h3>${esc(m.title)}</h3>
        <p class="meta">${esc(meta(m))}</p>
        <p class="genres">${esc(genresText(m))}</p>
        <p class="desc">${esc(m.description)}</p>
      </div>
    </article>`;
  }
  let deckKey = '';
  function renderDeck(force) {
    const ids = deck();
    const show = ids.slice(0, 3);
    const key = show.join(',');
    if (force || key !== deckKey) {
      if (trailerBox && trailerBox.closest('#stack')) stopTrailer();
      deckKey = key;
      $('#stack').innerHTML = show.map((id, i) => cardHtml(BY_ID.get(id), i === 0)).reverse().join('');
      const top = $('#stack .card.is-top'); if (top) bindDrag(top);
      ids.slice(3, 6).forEach((id) => { const i = new Image(); i.src = big(BY_ID.get(id)); });
    }
    $('#deck-empty').hidden = ids.length > 0;
    $('#deck-empty-text').textContent = Object.keys(S.votes).length >= ITEMS.length ? 'Ты пролистал вообще всё. Позови вторую половинку и ждите совпадений.' : 'В этих жанрах всё пересмотрено. Попробуй другие или сбрось фильтр.';
    $$('.act').forEach((b) => (b.disabled = b.id === 'act-undo' ? !S.history.length : !ids.length));
  }

  function fly(card, dir, done) {
    const w = window.innerWidth;
    const to = dir === 'l' ? `translate(${w}px, -30px) rotate(18deg)` : dir === 'n' ? `translate(${-w}px, -30px) rotate(-18deg)` : `translate(0, ${-window.innerHeight}px)`;
    card.classList.add('fly', 'show-' + dir); card.style.transform = to; card.style.opacity = '0';
    setTimeout(done, 280);
  }
  function decide(v) {
    const card = $('#stack .card.is-top'); if (!card || card.dataset.busy) return;
    card.dataset.busy = '1'; stopTrailer(); buzz(12);
    fly(card, v, () => setStatus(Number(card.dataset.id), v, true));
  }
  $('#act-like').addEventListener('click', () => decide('l'));
  $('#act-nope').addEventListener('click', () => decide('n'));
  $('#act-seen').addEventListener('click', () => decide('s'));
  $('#act-undo').addEventListener('click', () => {
    const id = S.history.pop(); if (id == null) return;
    delete S.votes[id]; delete S.at[id]; delete S.ratings[id]; S.matches = S.matches.filter((x) => x.id !== id); save();
    ORDER.splice(ORDER.indexOf(id), 1); ORDER.unshift(id); // вернуть карточку наверх колоды
    renderDeck(true); renderLists();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const open = $$('.sheet-wrap.on').pop(); if (open) closeSheet(open); else if (!$('#match').hidden) hideMatch(); return; }
    if ($('#tab-swipe').hidden || $('.sheet-wrap.on') || !$('#match').hidden || e.target.matches('input, select')) return;
    if (e.key === 'ArrowRight') decide('l'); else if (e.key === 'ArrowLeft') decide('n'); else if (e.key === 'ArrowUp') decide('s');
  });

  function bindDrag(card) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, pid = null;
    const dirOf = (k) => (dy < -80 * k && Math.abs(dy) > Math.abs(dx) ? 's' : dx > 60 * k ? 'l' : dx < -60 * k ? 'n' : '');
    card.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || card.dataset.busy || e.target.closest('button, .player')) return;
      on = true; pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0;
      card.setPointerCapture(pid); card.classList.add('drag');
    });
    card.addEventListener('pointermove', (e) => {
      if (!on || e.pointerId !== pid) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 20}deg)`;
      const d = dirOf(1);
      ['l', 'n', 's'].forEach((k) => card.classList.toggle('show-' + k, d === k));
    });
    const end = () => {
      if (!on) return; on = false; card.classList.remove('drag');
      const d = dy < -110 && Math.abs(dy) > Math.abs(dx) ? 's' : dx > 100 ? 'l' : dx < -100 ? 'n' : '';
      if (d) { card.dataset.busy = '1'; stopTrailer(); buzz(12); fly(card, d, () => setStatus(Number(card.dataset.id), d, true)); return; }
      card.style.transform = ''; card.classList.remove('show-l', 'show-n', 'show-s');
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) openDetail(Number(card.dataset.id));
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }
  $('#stack').addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]'); if (!b) return;
    const card = b.closest('.card'); const m = BY_ID.get(Number(card.dataset.id));
    startTrailer(card.querySelector('.player'), m, card);
  });

  // ---------- Трейлер ----------
  // Встроенный плеер YouTube поверх постера. Видео не хранится в приложении.
  // Если YouTube не отвечает (в РФ бывает без VPN), показываем запасной экран со ссылкой.
  let trailerBox = null, trailerHost = null, trailerTimer = 0, trailerToken = 0;
  function stopTrailer() {
    clearTimeout(trailerTimer); trailerToken++;
    if (trailerBox) { trailerBox.innerHTML = ''; trailerBox.hidden = true; trailerBox.className = 'player'; }
    if (trailerHost) trailerHost.classList.remove('playing');
    $('#d-yt').hidden = true;
    trailerBox = trailerHost = null;
  }
  function startTrailer(box, m, host) {
    if (!m || !m.trailer) return;
    stopTrailer();
    const token = ++trailerToken;
    trailerBox = box; trailerHost = host; host.classList.add('playing');
    if (host.id === 'd-hero') { $('#d-yt').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(m.trailer); $('#d-yt').hidden = false; }
    const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(m.trailer)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`;
    box.hidden = false;
    box.innerHTML = `<div class="pl-load"><i></i></div>
      <iframe title="Трейлер: ${esc(m.title)}" src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      <div class="pl-fail" hidden>
        <b>Трейлер не загрузился</b>
        <p>YouTube иногда не открывается без VPN.</p>
        <div class="row"><button type="button" class="btn ghost sm" data-retry>Ещё раз</button><a class="btn sm" href="https://www.youtube.com/watch?v=${encodeURIComponent(m.trailer)}" target="_blank" rel="noopener">Открыть на YouTube</a></div>
      </div>
      <button type="button" class="round pl-close" aria-label="Закрыть трейлер"><svg><use href="#i-close"/></svg></button>`;
    const fr = $('iframe', box);
    let loaded = false;
    const fail = (force) => {
      if (token !== trailerToken || (loaded && !force)) return;
      box.classList.add('failed'); $('.pl-fail', box).hidden = false; fr.remove();
    };
    fr.addEventListener('load', () => { loaded = true; box.classList.add('loaded'); });
    $('.pl-close', box).addEventListener('click', stopTrailer);
    $('[data-retry]', box).addEventListener('click', () => startTrailer(box, m, host));
    if (navigator.onLine === false) { fail(); return; }
    // Пробный запрос: если до YouTube не достучаться, сразу показываем запасной экран
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    fetch('https://www.youtube-nocookie.com/favicon.ico?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store', signal: ac && ac.signal }).catch(() => fail(true));
    trailerTimer = setTimeout(() => { if (ac) ac.abort(); if (!loaded) fail(); }, 12000);
  }

  // ---------- Шторки ----------
  function openSheet(el) {
    if (!el.hidden && el.classList.contains('on')) return;
    el.hidden = false; document.documentElement.classList.add('lock');
    const sh = $('.sheet', el); sh.style.transform = ''; sh.style.transition = '';
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  }
  function closeSheet(el) {
    if (typeof el === 'string') el = $(el);
    if (!el || el.hidden) return;
    el.classList.remove('on');
    const sh = $('.sheet', el); sh.style.transition = ''; sh.style.transform = '';
    if (el.id === 'detail') { stopTrailer(); closeSheet('#where'); }
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; if (!$('.sheet-wrap.on')) document.documentElement.classList.remove('lock'); }, 320);
  }
  $$('.sheet-wrap').forEach((wrap) => {
    wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(wrap); });
    const sh = $('.sheet', wrap); const scroller = $('.sheet-scroll', wrap) || $('.sheet-pad', wrap);
    let y0 = 0, t0 = 0, dy = 0, drag = false, pid = null;
    const move = (y) => { dy = Math.max(0, y - y0); sh.style.transform = `translateY(${dy}px)`; };
    const release = () => {
      sh.style.transition = '';
      const v = dy / Math.max(1, Date.now() - t0);
      if (dy > 120 || (v > 0.6 && dy > 30)) closeSheet(wrap); else sh.style.transform = '';
      drag = false; dy = 0;
    };
    // мышь и палец за «ручку»
    const grab = $('.sheet-grab', wrap);
    grab.addEventListener('pointerdown', (e) => { pid = e.pointerId; grab.setPointerCapture(pid); y0 = e.clientY; t0 = Date.now(); drag = true; sh.style.transition = 'none'; });
    grab.addEventListener('pointermove', (e) => { if (drag && e.pointerId === pid) move(e.clientY); });
    grab.addEventListener('pointerup', () => { if (drag) release(); });
    grab.addEventListener('pointercancel', () => { if (drag) release(); });
    // палец по содержимому: тянем вниз, когда список уже прокручен до верха
    let ty = 0, tracking = false;
    sh.addEventListener('touchstart', (e) => { if (e.target.closest('.sheet-grab, .rail, .rate-row, .player')) { tracking = false; return; } tracking = true; ty = e.touches[0].clientY; }, { passive: true });
    sh.addEventListener('touchmove', (e) => {
      if (!tracking) return;
      const y = e.touches[0].clientY;
      if (!drag) {
        if (y - ty > 6 && (!scroller || scroller.scrollTop <= 0)) { drag = true; y0 = y; t0 = Date.now(); sh.style.transition = 'none'; }
        else if (Math.abs(y - ty) > 6) { tracking = false; return; }
      }
      if (drag) { e.preventDefault(); move(y); }
    }, { passive: false });
    sh.addEventListener('touchend', () => { if (drag) release(); tracking = false; });
  });

  // ---------- Детальный экран ----------
  const stack = [];
  function similar(m, n = 12) {
    return ITEMS.filter((x) => x.id !== m.id).map((x) => {
      const shared = x.genres.filter((g) => m.genres.includes(g)).length;
      return { x, s: shared * 3 + (x.genres[0] === m.genres[0] ? 1.5 : 0) + (x.type === m.type ? 1 : 0) - Math.abs(x.year - m.year) / 20 - (S.votes[x.id] === 'n' ? 2 : 0) + ((x.id * 7919) % 13) / 100 };
    }).filter((o) => o.s > 2).sort((a, b) => b.s - a.s).slice(0, n).map((o) => o.x);
  }
  function openDetail(id, push) {
    const m = BY_ID.get(id); if (!m) return;
    stopTrailer();
    if (!push) stack.length = 0;
    stack.push(id);
    fillDetail(m);
    openSheet($('#detail'));
    $('#d-scroll').scrollTop = 0;
  }
  function fillDetail(m) {
    const d = $('#detail'); d.dataset.id = m.id;
    $('#d-media').innerHTML = `<img class="hero-bg" src="${big(m)}" alt="" aria-hidden="true"><img class="hero-poster pi" id="d-img" src="${big(m)}" alt="${esc(m.title)}">`;
    $('#d-play').hidden = !m.trailer;
    $('#d-hero').classList.toggle('no-trailer', !m.trailer);
    $('#d-back').hidden = stack.length < 2;
    $('#d-title').textContent = m.title;
    $('#d-orig').textContent = m.original && m.original !== m.title ? m.original : '';
    $('#d-orig').hidden = !$('#d-orig').textContent;
    $('#d-meta').textContent = meta(m);
    $('#d-desc').textContent = m.description;
    $('#d-genres').innerHTML = m.genres.map((g) => `<button type="button" data-g="${g}">${esc(GNAME[g])}</button>`).join('');
    const sim = similar(m);
    $('#d-similar-wrap').hidden = !sim.length;
    $('#d-similar').innerHTML = sim.map((x) => tile(x, '120px')).join('');
    $('#d-similar').scrollLeft = 0;
    fillStatus(m);
  }
  function fillStatus(m) {
    const v = S.votes[m.id];
    $$('#d-status button').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
    $('#d-remove').hidden = !v;
    $('#d-rate').hidden = v !== 's';
    const r = S.ratings[m.id];
    $('#d-rate-val').textContent = r ? r + ' из 10' : 'нажми на цифру';
    $('#d-rate-val').className = r ? rateCls(r) : '';
    $('#d-rate-row').innerHTML = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<button type="button" role="radio" aria-checked="${r === n}" data-r="${n}" class="${r === n ? 'on ' + rateCls(n) : r && n < r ? 'fill ' + rateCls(r) : ''}">${n}</button>`).join('');
  }
  const curDetail = () => BY_ID.get(Number($('#detail').dataset.id));
  const playDetail = () => { const m = curDetail(); if (m && m.trailer) startTrailer($('#d-player'), m, $('#d-hero')); };
  $('#d-play').addEventListener('click', playDetail);
  $('#d-media').addEventListener('click', (e) => { if (e.target.closest('.hero-poster')) playDetail(); });
  $('#d-back').addEventListener('click', () => { if (stack.length < 2) return; stopTrailer(); stack.pop(); fillDetail(BY_ID.get(stack[stack.length - 1])); $('#d-scroll').scrollTop = 0; });
  $('#d-status').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const m = curDetail(); const v = b.dataset.v;
    if (S.votes[m.id] === v) return;
    buzz(10);
    const matched = setStatus(m.id, v);
    fillStatus(m);
    if (!matched) toast(v === 'l' ? 'В списке «Хочу посмотреть»' : v === 's' ? 'В списке «Смотрел». Поставь оценку' : 'Убрано в «Мимо»');
  });
  $('#d-rate-row').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const m = curDetail(); const r = Number(b.dataset.r);
    if (S.ratings[m.id] === r) delete S.ratings[m.id]; else S.ratings[m.id] = r;
    buzz(8); save(); fillStatus(m); renderLists();
  });
  $('#d-remove').addEventListener('click', () => { const m = curDetail(); setStatus(m.id, null); fillStatus(m); toast('Убрано из картотеки, карточка снова в колоде'); });
  $('#d-genres').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    S.genres = [b.dataset.g]; S.type = 'all'; save(); renderFilters(); renderDeck();
    closeSheet('#detail'); go('swipe'); toast('В колоде только: ' + GNAME[b.dataset.g]);
  });
  // ---------- Где смотреть ----------
  // Поиск по русскому названию. Год добавляем только Кинопоиску: там поиск понимает «название год»,
  // а у онлайн-кинотеатров год в запросе только мешает. Иви и START ещё раз декодируют параметр, поэтому «%» экранируем дважды.
  const enc = (q, twice) => encodeURIComponent(twice ? q.replace(/%/g, '%25') : q);
  const WHERE = [
    { id: 'kp', name: 'Кинопоиск', url: (m) => 'https://www.kinopoisk.ru/index.php?kp_query=' + enc(m.title + ' ' + m.year) },
    { id: 'ivi', name: 'Иви', url: (m) => 'https://www.ivi.ru/search/?ivi_search=' + enc(m.title, true) },
    { id: 'kion', name: 'Кион', url: (m) => 'https://kion.ru/search?searchValue=' + enc(m.title) },
    { id: 'okko', name: 'Okko', url: (m) => 'https://okko.tv/search/' + enc(m.title) },
    { id: 'start', name: 'START', url: (m) => 'https://start.ru/search?q=' + enc(m.title, true) },
  ];
  function openWhere() {
    const m = curDetail(); if (!m) return;
    stopTrailer();
    $('#where-for').textContent = `«${m.title}», ${m.type === 'series' ? 'сериал, ' : ''}${m.year}`;
    $('#where-list').innerHTML = WHERE.map((s) => `<a class="list-row where-row" data-s="${s.id}" href="${esc(s.url(m))}" target="_blank" rel="noopener noreferrer"><span>${s.name}</span><svg class="out"><use href="#i-out"/></svg></a>`).join('');
    openSheet($('#where'));
  }
  $('#d-where').addEventListener('click', openWhere);
  $('#where-list').addEventListener('click', (e) => { if (e.target.closest('a')) { buzz(8); setTimeout(() => closeSheet('#where'), 250); } });
  $('#d-similar').addEventListener('click', (e) => { const t = e.target.closest('.tile'); if (t) { stopTrailer(); openDetail(Number(t.dataset.id), true); } });

  // ---------- Совпало! ----------
  function showMatch(ids, sub) {
    const ms = ids.map((id) => BY_ID.get(id)).filter(Boolean);
    if (!ms.length) return;
    $('#match-sub').textContent = sub || 'Вам обоим хочется';
    const k = Math.min(ms.length, 3);
    $('#match-posters').innerHTML = ms.slice(0, 3).map((m, i) => `<img src="${small(m)}" alt="" style="--i:${i - (k - 1) / 2}">`).join('');
    $('#match-name').textContent = ms.length === 1 ? ms[0].title : ms.slice(0, 3).map((m) => m.title).join(', ') + (ms.length > 3 ? ' и ещё ' + (ms.length - 3) : '');
    $('#toast').classList.remove('show');
    const el = $('#match'); el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
    buzz([30, 40, 30]);
  }
  function hideMatch() { const el = $('#match'); el.classList.remove('on'); setTimeout(() => (el.hidden = true), 220); }
  $('#match-next').addEventListener('click', hideMatch);
  $('#match-open').addEventListener('click', () => { hideMatch(); closeSheet('#detail'); go('matches'); });

  // ---------- Сетки ----------
  function tile(m, sizes = '(max-width: 520px) 31vw, 150px', opts = {}) {
    const v = S.votes[m.id], r = S.ratings[m.id];
    const badge = v === 's' && r ? `<i class="rt ${rateCls(r)}">${r}</i>` : '';
    const mark = opts.matchMark ? '<i class="tile-match" title="Совпало"><svg><use href="#i-pair"/></svg></i>' : '';
    const st = !opts.noStatus && v ? `<i class="tile-st st-${v}"><svg><use href="#i-${v === 'l' ? 'want' : v === 's' ? 'seen' : 'nope'}"/></svg></i>` : '';
    return `<button type="button" class="tile" data-id="${m.id}"><span class="tile-p">${pimg(m, sizes)}${badge}${mark}${opts.noStatus ? '' : st}</span><span class="tile-t">${esc(m.title)}</span><span class="tile-m">${esc(m.type === 'series' ? m.year + ' · сериал' : m.year)}</span></button>`;
  }
  const SORTS = {
    recent: (a, b) => (S.at[b.id] || 0) - (S.at[a.id] || 0),
    title: (a, b) => a.title.localeCompare(b.title, 'ru'),
    year: (a, b) => b.year - a.year || a.title.localeCompare(b.title, 'ru'),
    rating: (a, b) => (S.ratings[b.id] || 0) - (S.ratings[a.id] || 0) || (S.at[b.id] || 0) - (S.at[a.id] || 0),
  };
  const COLLECTIONS = [
    { t: 'Короче полутора часов', f: (m) => m.type === 'film' && m.duration && m.duration <= 92 },
    { t: 'Сериалы на один сезон', f: (m) => m.type === 'series' && m.seasons === 1 },
    { t: 'Под плед', f: (m) => m.genres.includes('cz') },
    { t: 'Чтобы обсудить после', f: (m) => m.genres.includes('mb') },
    { t: 'Наше старое кино', f: (m) => /СССР|Россия/.test(m.country || '') && m.year < 2000 },
  ];
  function renderLists() {
    // Совпадения
    const ps = partnerSet();
    const ms = S.matches.map((x) => BY_ID.get(x.id)).filter(Boolean);
    $('#matches-grid').innerHTML = ms.map((m) => tile(m, undefined, { noStatus: true })).join('');
    $('#matches-lead').innerHTML = S.partner
      ? (ms.length ? `Ты и <b>${esc(pname())}</b> хотите посмотреть одно и то же: ${ms.length} ${plural(ms.length, 'совпадение', 'совпадения', 'совпадений')}.` : `<b>${esc(pname())}</b>: ${S.partner.likes.length} «хочу» уже здесь. Свайпай дальше, совпадения появятся сами.`)
      : 'Пока пусто. Совпадения появятся, когда вторая половинка откроет твою ссылку и пришлёт свою.';
    $('#pick-random').hidden = ms.length < 2;
    $('#invite-title').textContent = S.partner ? 'Отправить свою ссылку' : 'Позвать в пару';
    $('#invite-sub').textContent = S.partner
      ? `Чтобы совпадения были одинаковые у обоих. В ссылке твои «Хочу посмотреть», их ${likes().length}.`
      : 'Отправь ссылку со своими «Хочу посмотреть». Когда вторая половинка посвайпает, общее появится здесь у вас обоих.';
    const unseen = Math.max(0, ms.length - (S.seenMatches || 0));
    const badge = $('#badge'); badge.hidden = !unseen; badge.textContent = unseen;
    if (document.body.dataset.tab === 'matches') $('#title').textContent = 'Совпадения';
    renderLibrary();
  }
  function renderLibrary() {
    const seg = S.lib.seg, sort = S.lib.sort;
    ['l', 's', 'n'].forEach((v) => { $('#cnt-' + v).textContent = idsWith(v).length; });
    $$('#lib-seg button').forEach((b) => { b.classList.toggle('on', b.dataset.seg === seg); b.setAttribute('aria-selected', b.dataset.seg === seg); });
    const sel = $('#lib-sort');
    $('option[value="rating"]', sel).hidden = seg !== 's';
    const sortKey = sort === 'rating' && seg !== 's' ? 'recent' : sort;
    sel.value = sortKey; $('#lib-sort-label').textContent = sel.selectedOptions[0].textContent;
    const q = norm($('#lib-search').value);
    $('#lib-search-clear').hidden = !q;
    const words = q ? q.split(' ') : [];
    const hit = (m) => words.every((w) => SEARCH.get(m.id).includes(w));
    const ps = partnerSet();
    const all = idsWith(seg).map((id) => BY_ID.get(id)).filter(Boolean);
    const list = all.filter((m) => !q || hit(m)).sort(SORTS[sortKey]);
    $('#lib-grid').innerHTML = list.map((m) => tile(m, undefined, { noStatus: true, matchMark: seg === 'l' && ps.has(m.id) })).join('');
    const n = list.length;
    $('#lib-count').textContent = q ? `Найдено: ${n}` : n ? `${n} ${plural(n, 'карточка', 'карточки', 'карточек')}` : '';
    const empty = $('#lib-empty');
    empty.hidden = n > 0;
    empty.textContent = q ? `В этом списке нет «${$('#lib-search').value.trim()}».` : {
      l: 'Свайпни карточку вправо или нажми «Хочу», и она появится здесь.',
      s: 'Свайп вверх или «Смотрел» в карточке. Тут же можно поставить оценку от 1 до 10.',
      n: 'Сюда падает всё, что смахнул влево. Передумал? Открой карточку и перенеси.',
    }[seg];
    // поиск по всему каталогу
    const cat = q ? ITEMS.filter((m) => S.votes[m.id] !== seg && hit(m)).slice(0, 30) : [];
    $('#lib-catalog').hidden = !cat.length;
    $('#lib-catalog-grid').innerHTML = cat.map((m) => tile(m)).join('');
    // подборки
    if (q) { $('#lib-collections').innerHTML = ''; return; }
    $('#lib-collections').innerHTML = '<h2 class="sub-h top">Подборки</h2>' + COLLECTIONS.map((c) => {
      const xs = ITEMS.filter(c.f).sort((a, b) => (!!S.votes[a.id] - !!S.votes[b.id]) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).slice(0, 14);
      return xs.length < 4 ? '' : `<section class="coll"><h3>${esc(c.t)}</h3><div class="rail">${xs.map((m) => tile(m, '120px')).join('')}</div></section>`;
    }).join('');
  }
  $('#lib-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.lib.seg = b.dataset.seg; save(); renderLibrary(); });
  $('#lib-sort').addEventListener('change', (e) => { S.lib.sort = e.target.value; save(); renderLibrary(); });
  $('#lib-search').addEventListener('input', () => renderLibrary());
  $('#lib-search-clear').addEventListener('click', () => { $('#lib-search').value = ''; renderLibrary(); $('#lib-search').focus(); });
  ['#matches-grid', '#lib-grid', '#lib-catalog-grid', '#lib-collections'].forEach((s) => $(s).addEventListener('click', (e) => { const t = e.target.closest('.tile'); if (t) openDetail(Number(t.dataset.id)); }));
  $('#pick-random').addEventListener('click', () => {
    const ms = S.matches.filter((x) => BY_ID.has(x.id)); if (!ms.length) return;
    const pick = ms[Math.floor(Math.random() * ms.length)].id; buzz(15); openDetail(pick);
  });

  // ---------- Вкладки ----------
  const TITLES = { swipe: 'Кино вдвоём', matches: 'Совпадения', library: 'Картотека' };
  function go(tab) {
    if (trailerBox && trailerBox.closest('#stack')) stopTrailer();
    $$('.tab').forEach((t) => (t.hidden = t.dataset.tab !== tab));
    $$('#tabbar button').forEach((b) => { b.classList.toggle('on', b.dataset.go === tab); b.setAttribute('aria-current', b.dataset.go === tab ? 'page' : 'false'); });
    document.body.dataset.tab = tab;
    $('#title').textContent = TITLES[tab];
    if (tab === 'matches') { S.seenMatches = S.matches.length; save(); renderLists(); }
    window.scrollTo(0, 0);
  }
  $('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { buzz(6); go(b.dataset.go); } });

  // ---------- Меню ----------
  $('#open-menu').addEventListener('click', () => {
    $('#menu-main').hidden = false; $('#menu-confirm').hidden = true;
    const tr = ITEMS.filter((m) => m.trailer).length;
    $('#menu-stat').textContent = `${ITEMS.length} карточки, ${tr} с трейлером`;
    openSheet($('#menu'));
  });
  $('#menu-reset').addEventListener('click', () => { $('#menu-main').hidden = true; $('#menu-confirm').hidden = false; });
  $('#reset-cancel').addEventListener('click', () => { $('#menu-main').hidden = false; $('#menu-confirm').hidden = true; });
  $('#reset-ok').addEventListener('click', () => {
    const uid = S.uid, name = S.name; S = fresh(); S.uid = uid; S.name = name; save();
    closeSheet('#menu'); renderFilters(); renderDeck(true); renderLists(); renderPartner(); go('swipe'); toast('Всё стёрто, начинаем с чистого листа');
  });

  // ---------- Ссылка ----------
  async function myLink() {
    const code = await KinoLink.pack({ uid: S.uid, name: S.name, likes: likes() });
    return location.origin + location.pathname + '#' + code;
  }
  async function openShare() {
    if (!likes().length) { toast('Сначала отметь «Хочу» хотя бы у одного фильма'); return; }
    $('#share-name').value = S.name || '';
    const n = likes().length;
    $('#share-text').textContent = S.partner
      ? `В ссылке твои «Хочу посмотреть» (${n}). ${pname()} откроет её, и совпадения у вас будут одинаковые.`
      : `В ссылке твои «Хочу посмотреть» (${n}). Вторая половинка откроет её, посвайпает, и всё общее всплывёт само. Свою ссылку можно прислать обратно.`;
    $('#share-link').textContent = await myLink();
    openSheet($('#share'));
  }
  $('#open-share').addEventListener('click', openShare);
  $('#share-name').addEventListener('input', async (e) => { S.name = e.target.value.trim().slice(0, 20); save(); $('#share-link').textContent = await myLink(); });
  $('#share-copy').addEventListener('click', async () => {
    const t = $('#share-link').textContent;
    try { await navigator.clipboard.writeText(t); toast('Ссылка скопирована'); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('#share-link')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Выдели и скопируй ссылку'); }
  });
  $('#share-send').addEventListener('click', async () => {
    const url = $('#share-link').textContent;
    const text = (S.name ? S.name + ' зовёт' : 'Зову') + ' выбрать, что посмотреть вместе. Свайпай, совпадения всплывут сами.';
    if (navigator.share) { try { await navigator.share({ title: 'Кино вдвоём', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text + '\n' + url); toast('Ссылка скопирована, вставь её в чат'); } catch (e) { toast('Скопируй ссылку вручную'); }
  });

  function renderPartner() {
    const el = $('#partner-banner');
    if (!S.partner) { el.hidden = true; return; }
    el.hidden = false;
    const n = S.partner.likes.length;
    el.innerHTML = `<i></i><span>С тобой в паре <b>${esc(pname())}</b>: ${n} «хочу» в ссылке, они идут первыми</span>`;
  }

  async function readHash() {
    const code = location.hash.slice(1);
    if (!code || !/^[zp][A-Za-z0-9_-]+$/.test(code)) return;
    const data = await KinoLink.unpack(code);
    history.replaceState(null, '', location.pathname + location.search);
    $$('.sheet-wrap.on').forEach((w) => closeSheet(w));
    if (!data) { toast('Ссылка не читается, попроси прислать заново'); return; }
    if (data.uid === S.uid) { toast('Это твоя же ссылка, отправь её второму человеку'); return; }
    const valid = data.likes.filter((id) => BY_ID.has(id));
    S.partner = { uid: data.uid, name: data.name, likes: valid, at: Date.now() };
    const mine = new Set(likes());
    const fresh = valid.filter((id) => mine.has(id) && !S.matches.some((x) => x.id === id));
    fresh.forEach((id) => S.matches.unshift({ id, at: Date.now() }));
    save(); renderPartner(); renderDeck(); renderLists();
    if (fresh.length) showMatch(fresh, fresh.length === 1 ? 'Уже совпало' : 'Уже совпало ' + fresh.length);
    else toast(`Ссылка открыта: ${pname()}, ${valid.length} «хочу»`);
  }
  window.addEventListener('hashchange', readHash);

  // ---------- Старт ----------
  renderFilters(); renderDeck(true); renderLists(); renderPartner(); go('swipe'); readHash();
  window.__kino = { state: () => S, deck, open: openDetail, where: WHERE };
})();
