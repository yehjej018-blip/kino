(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ITEMS = window.KINO.items;
  const GENRES = window.KINO.genres; // [{id, name}]
  const BY_ID = new Map(ITEMS.map((m) => [m.id, m]));
  const GNAME = Object.fromEntries(GENRES.map((g) => [g.id, g.name]));
  const KEY = 'kino.v1';

  // ---------- Состояние ----------
  function fresh() {
    return { uid: (Math.random() * 2 ** 32) >>> 0, name: '', votes: {}, history: [], partner: null, matches: [], type: 'all', genres: [], seenMatches: 0 };
  }
  let S;
  try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  save();

  const likes = () => Object.keys(S.votes).filter((k) => S.votes[k] === 'l').map(Number);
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
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  const img = (m) => 'img/' + m.id + '.webp';
  function meta(m) {
    const len = m.type === 'series' ? m.seasons + ' ' + plural(m.seasons, 'сезон', 'сезона', 'сезонов') : (m.duration ? m.duration + ' мин' : '');
    return [m.type === 'series' ? 'Сериал' : null, m.year, m.country, len].filter(Boolean).join(' · ');
  }
  const pname = () => (S.partner && S.partner.name) || 'Вторая половинка';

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
      <img src="${img(m)}" alt="${esc(m.title)}" draggable="false" ${top ? '' : 'loading="lazy"'}>
      <span class="stamp s-like">Хочу</span><span class="stamp s-nope">Мимо</span><span class="stamp s-seen">Смотрел</span>
      <div class="card-info">
        <div class="tags">${m.genres.map((g) => `<i>${esc(GNAME[g])}</i>`).join('')}</div>
        <h3>${esc(m.title)}</h3>
        <p class="orig">${esc(m.original !== m.title ? m.original : '')}</p>
        <p class="meta">${esc(meta(m))}</p>
        <p class="desc">${esc(m.description)}</p>
      </div>
    </article>`;
  }
  function renderDeck() {
    const ids = deck();
    const show = ids.slice(0, 3);
    $('#stack').innerHTML = show.map((id, i) => cardHtml(BY_ID.get(id), i === 0)).reverse().join('');
    $('#deck-empty').hidden = ids.length > 0;
    $('#deck-empty-text').textContent = Object.keys(S.votes).length >= ITEMS.length ? 'Ты пролистал вообще всё. Отправь лайки и ждите совпадений.' : 'В этих жанрах всё пересмотрено. Попробуй другие или сбрось фильтр.';
    $$('.act').forEach((b) => (b.disabled = b.id === 'act-undo' ? !S.history.length : !ids.length));
    const top = $('#stack .card.is-top'); if (top) bindDrag(top);
    // подгружаем следующие постеры заранее
    ids.slice(3, 6).forEach((id) => { const i = new Image(); i.src = img(BY_ID.get(id)); });
  }

  function vote(id, v) {
    S.votes[id] = v; S.history.push(id); if (S.history.length > 50) S.history.shift();
    let matched = false;
    if (v === 'l' && partnerSet().has(id) && !S.matches.some((x) => x.id === id)) { S.matches.unshift({ id, at: Date.now() }); matched = true; }
    save(); renderDeck(); renderLists();
    if (matched) showMatch([id]);
  }
  function fly(card, dir, done) {
    const w = window.innerWidth;
    const to = dir === 'l' ? `translate(${w}px, -40px) rotate(24deg)` : dir === 'n' ? `translate(${-w}px, -40px) rotate(-24deg)` : `translate(0, ${-window.innerHeight}px)`;
    card.classList.add('fly', 'show-' + dir); card.style.transform = to; card.style.opacity = '0';
    setTimeout(done, 260);
  }
  function decide(v) {
    const card = $('#stack .card.is-top'); if (!card || card.dataset.busy) return;
    card.dataset.busy = '1';
    fly(card, v, () => vote(Number(card.dataset.id), v));
  }
  $('#act-like').addEventListener('click', () => decide('l'));
  $('#act-nope').addEventListener('click', () => decide('n'));
  $('#act-seen').addEventListener('click', () => decide('s'));
  $('#act-undo').addEventListener('click', () => {
    const id = S.history.pop(); if (id == null) return;
    delete S.votes[id]; S.matches = S.matches.filter((x) => x.id !== id); save();
    // вернуть карточку наверх колоды
    ORDER.splice(ORDER.indexOf(id), 1); ORDER.unshift(id);
    renderDeck(); renderLists();
  });
  document.addEventListener('keydown', (e) => {
    if ($('#tab-swipe').hidden || document.querySelector('dialog[open]') || !$('#match').hidden) return;
    if (e.key === 'ArrowRight') decide('l'); else if (e.key === 'ArrowLeft') decide('n'); else if (e.key === 'ArrowUp') decide('s');
  });

  function bindDrag(card) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false, pid = null;
    const setDir = () => {
      const d = dy < -80 && Math.abs(dy) > Math.abs(dx) ? 's' : dx > 60 ? 'l' : dx < -60 ? 'n' : '';
      card.classList.toggle('show-l', d === 'l'); card.classList.toggle('show-n', d === 'n'); card.classList.toggle('show-s', d === 's');
      return d;
    };
    card.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || card.dataset.busy) return;
      on = true; pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0;
      card.setPointerCapture(pid); card.classList.add('drag');
    });
    card.addEventListener('pointermove', (e) => {
      if (!on || e.pointerId !== pid) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
      setDir();
    });
    const end = () => {
      if (!on) return; on = false; card.classList.remove('drag');
      const d = dy < -110 && Math.abs(dy) > Math.abs(dx) ? 's' : dx > 100 ? 'l' : dx < -100 ? 'n' : '';
      if (d) { card.dataset.busy = '1'; fly(card, d, () => vote(Number(card.dataset.id), d)); }
      else { card.style.transform = ''; card.classList.remove('show-l', 'show-n', 'show-s'); if (Math.abs(dx) < 6 && Math.abs(dy) < 6) card.classList.toggle('more'); }
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }

  // ---------- Совпало! ----------
  function showMatch(ids, kicker) {
    const ms = ids.map((id) => BY_ID.get(id)).filter(Boolean);
    if (!ms.length) return;
    $('#match-kicker').textContent = kicker || 'Вам обоим хочется';
    $('#match-posters').innerHTML = ms.slice(0, 3).map((m, i) => `<img src="${img(m)}" alt="" style="--i:${i - (Math.min(ms.length, 3) - 1) / 2}">`).join('');
    $('#match-name').textContent = ms.length === 1 ? ms[0].title : ms.slice(0, 3).map((m) => m.title).join(', ') + (ms.length > 3 ? ' и ещё ' + (ms.length - 3) : '');
    $('#toast').classList.remove('show');
    const el = $('#match'); el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
    if (navigator.vibrate) try { navigator.vibrate([30, 40, 30]); } catch (e) {}
  }
  function hideMatch() { const el = $('#match'); el.classList.remove('on'); setTimeout(() => (el.hidden = true), 200); }
  $('#match-next').addEventListener('click', hideMatch);
  $('#match-open').addEventListener('click', () => { hideMatch(); go('matches'); });

  // ---------- Списки ----------
  function tile(m, extra = '') {
    return `<button type="button" class="tile" data-id="${m.id}"><img src="${img(m)}" alt="" loading="lazy"><span class="tile-t">${esc(m.title)}</span><span class="tile-m">${esc(m.type === 'series' ? 'Сериал · ' + m.year : m.year)}</span>${extra}</button>`;
  }
  function renderLists() {
    const ps = partnerSet();
    const ms = S.matches.map((x) => BY_ID.get(x.id)).filter(Boolean);
    $('#matches-count').textContent = ms.length;
    $('#matches-grid').innerHTML = ms.map((m) => tile(m)).join('');
    $('#matches-lead').innerHTML = S.partner
      ? (ms.length ? `Это хотите посмотреть вы оба: ты и ${esc(pname())}. Выбирайте и включайте.` : `${esc(pname())}: ${S.partner.likes.length} ${plural(S.partner.likes.length, 'лайк', 'лайка', 'лайков')} уже здесь. Свайпай дальше, совпадения появятся сами.`)
      : 'Пока пусто. Полайкай карточки, нажми «Отправить девушке» и скинь ей ссылку. Когда она пришлёт свою в ответ, совпадения появятся тут.';
    const unseen = Math.max(0, ms.length - (S.seenMatches || 0));
    const badge = $('#badge'); badge.hidden = !unseen; badge.textContent = unseen;

    const ls = likes().map((id) => BY_ID.get(id)).filter(Boolean).reverse();
    $('#likes-count').textContent = ls.length;
    $('#likes-grid').innerHTML = ls.map((m) => tile(m, ps.has(m.id) ? '<i class="tile-match">♥ совпало</i>' : '')).join('');
    $('#likes-lead').textContent = ls.length ? 'Тапни карточку, чтобы прочитать описание или убрать из лайков.' : 'Свайпни вправо то, что хочется посмотреть, и оно появится здесь.';
    $('#share-from-likes').hidden = !ls.length;
  }
  function openInfo(id) {
    const m = BY_ID.get(id); if (!m) return;
    $('#info-img').src = img(m);
    $('#info-title').textContent = m.title;
    $('#info-orig').textContent = m.original !== m.title ? m.original : '';
    $('#info-meta').textContent = meta(m);
    $('#info-tags').innerHTML = m.genres.map((g) => `<i>${esc(GNAME[g])}</i>`).join('');
    $('#info-desc').textContent = m.description;
    $('#info-unlike').hidden = S.votes[id] !== 'l';
    $('#info').dataset.id = id;
    $('#info').showModal();
  }
  ['#matches-grid', '#likes-grid'].forEach((s) => $(s).addEventListener('click', (e) => { const t = e.target.closest('.tile'); if (t) openInfo(Number(t.dataset.id)); }));
  $('#info').addEventListener('close', () => {
    if ($('#info').returnValue !== 'unlike') return;
    const id = Number($('#info').dataset.id);
    S.votes[id] = 'n'; S.matches = S.matches.filter((x) => x.id !== id); save(); renderLists(); renderDeck(); toast('Убрано из лайков');
  });
  $('#reset-all').addEventListener('click', () => {
    if (!confirm('Стереть все лайки, совпадения и ссылку от второго человека?')) return;
    const uid = S.uid, name = S.name; S = fresh(); S.uid = uid; S.name = name; save(); renderFilters(); renderDeck(); renderLists(); renderPartner(); toast('Начинаем с чистого листа');
  });

  // ---------- Вкладки ----------
  function go(tab) {
    $$('.tab').forEach((t) => (t.hidden = t.dataset.tab !== tab));
    $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.go === tab));
    document.body.dataset.tab = tab;
    if (tab === 'matches') { S.seenMatches = S.matches.length; save(); renderLists(); }
    window.scrollTo(0, 0);
  }
  $('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.go); });

  // ---------- Ссылка ----------
  async function myLink() {
    const code = await KinoLink.pack({ uid: S.uid, name: S.name, likes: likes() });
    return location.origin + location.pathname + '#' + code;
  }
  async function openShare() {
    if (!likes().length) { toast('Сначала полайкай хотя бы один фильм'); return; }
    $('#share-name').value = S.name || '';
    $('#share-text').textContent = S.partner
      ? `Ссылка с твоими лайками (${likes().length}). ${pname()} откроет её, и у вас обоих будут одни и те же совпадения.`
      : `В ссылке твои лайки (${likes().length}). Она откроет, посвайпает, и всё, что вы оба лайкнули, всплывёт само. Свою ссылку она может отправить обратно.`;
    $('#share-link').textContent = await myLink();
    $('#share').showModal();
  }
  $('#open-share').addEventListener('click', openShare);
  $('#share-from-likes').addEventListener('click', openShare);
  $('#share-name').addEventListener('input', async (e) => { S.name = e.target.value.trim().slice(0, 20); save(); $('#share-link').textContent = await myLink(); });
  $('#share-copy').addEventListener('click', async () => {
    const t = $('#share-link').textContent;
    try { await navigator.clipboard.writeText(t); toast('Ссылка скопирована'); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('#share-link')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Выдели и скопируй ссылку'); }
  });
  $('#share-send').addEventListener('click', async () => {
    const url = $('#share-link').textContent;
    const text = (S.name ? S.name + ' зовёт' : 'Зову') + ' выбрать, что посмотреть вместе. Свайпай, совпадения всплывут сами 🍿';
    if (navigator.share) { try { await navigator.share({ title: 'Кино вдвоём', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text + '\n' + url); toast('Ссылка скопирована, вставь её в чат'); } catch (e) { toast('Скопируй ссылку вручную'); }
  });

  function renderPartner() {
    const el = $('#partner-banner');
    if (!S.partner) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<b>${esc(pname())}</b> · ${S.partner.likes.length} ${plural(S.partner.likes.length, 'лайк', 'лайка', 'лайков')} в ссылке. Совпадения всплывут сами.`;
  }

  async function readHash() {
    const code = location.hash.slice(1);
    if (!code || !/^[zp][A-Za-z0-9_-]+$/.test(code)) return;
    const data = await KinoLink.unpack(code);
    history.replaceState(null, '', location.pathname + location.search);
    if (!data) { toast('Ссылка не читается, попроси прислать заново'); return; }
    if (data.uid === S.uid) { toast('Это твоя же ссылка, отправь её второму человеку'); return; }
    const valid = data.likes.filter((id) => BY_ID.has(id));
    S.partner = { uid: data.uid, name: data.name, likes: valid, at: Date.now() };
    const mine = new Set(likes());
    const fresh = valid.filter((id) => mine.has(id) && !S.matches.some((x) => x.id === id));
    fresh.forEach((id) => S.matches.unshift({ id, at: Date.now() }));
    save(); renderPartner(); renderDeck(); renderLists();
    if (fresh.length) showMatch(fresh, fresh.length === 1 ? 'Уже совпало' : 'Уже совпало ' + fresh.length);
    else toast(`Ссылка открыта: ${pname()}, ${valid.length} ${plural(valid.length, 'лайк', 'лайка', 'лайков')}`);
  }
  window.addEventListener('hashchange', readHash);

  // ---------- Старт ----------
  renderFilters(); renderDeck(); renderLists(); renderPartner(); go('swipe'); readHash();
  window.__kino = { state: () => S, deck };
})();
