/* MK IPTV for Windows: the whole UI. Plain JS, no framework.
 * Data model follows the phone apps: playlists (Xtream Codes accounts), favorites and watch progress per playlist.
 * The built-in demo playlist (public Quran TV live + NASA films) is added on first launch and can be removed. */
'use strict';

const DEMO = { server: 'https://mk-iptv-demo.mk-uz02.workers.dev', username: 'demo', password: 'demo', name: 'MK IPTV Demo' };
const ADULT = /(adult|xxx|18\s*\+|porn|for adults)/i;

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const initials = (s) => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function normalizeServer(input) {
  let s = (input || '').trim();
  if (!s) return s;
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    let p = u.pathname.replace(/\/+$/, '');
    for (const suf of ['/player_api.php', '/get.php', '/xmltv.php', '/panel_api.php']) if (p.toLowerCase().endsWith(suf)) p = p.slice(0, -suf.length);
    return `${u.protocol}//${u.host}${p}`;
  } catch { return s.replace(/\/+$/, ''); }
}

/* ---------------- state ---------------- */
const S = {
  data: { playlists: [], activeId: null, favorites: {}, progress: {}, settings: { liveFormat: 'auto' } },
  cat: null, // catalog of the active playlist
  loading: false,
  error: null,
  route: 'home',
  routeArg: null,
  live: { cat: 'all', q: '', current: null },
  movies: { cat: 'all' },
  series: { cat: 'all' },
  search: '',
  shots: false,
};
const active = () => S.data.playlists.find((p) => p.id === S.data.activeId) || null;
const save = () => window.mk.save(S.data);
const favs = () => (S.data.favorites[S.data.activeId] ||= []);
const isFav = (key) => favs().includes(key);
const toggleFav = (key) => { const f = favs(); const i = f.indexOf(key); if (i >= 0) f.splice(i, 1); else f.unshift(key); save(); };
const progressMap = () => (S.data.progress[S.data.activeId] ||= {});

async function creds(p = active()) { return { server: p.server, username: p.username, password: await window.mk.decrypt(p.passwordEnc) }; }
async function api(action, params) { const c = await creds(); return window.mk.xtream({ ...c, action, params }); }

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v) => (v === null || v === undefined ? null : String(v));
const firstOf = (v) => (Array.isArray(v) ? v.find(Boolean) : v) || null;
const cats = (arr) => (Array.isArray(arr) ? arr : []).map((c) => ({ id: str(c.category_id), name: (c.category_name || '').trim() })).filter((c) => c.id);
const objs = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter((o) => o && typeof o === 'object');
const rating = (o) => { const r = num(o.rating); if (r && r > 0) return r; const r5 = num(o.rating_5based); return r5 && r5 > 0 ? r5 * 2 : null; };

async function loadCatalog() {
  const p = active();
  if (!p) { S.cat = null; return; }
  S.loading = true; S.error = null; render();
  try {
    const c = await creds(p);
    const call = (action, params) => window.mk.xtream({ ...c, action, params });
    const auth = await call(null);
    const ui = auth && auth.user_info;
    if (!ui) throw new Error('This is not an Xtream Codes server. Check the server address.');
    if (Number(ui.auth) !== 1) throw new Error('Wrong username or password.');
    p.status = ui.status || 'Active';
    p.expiry = num(ui.exp_date) ? num(ui.exp_date) * 1000 : null;
    p.maxCons = num(ui.max_connections);
    const [lc, vc, sc, ls, vs, ss] = await Promise.all([
      call('get_live_categories'), call('get_vod_categories'), call('get_series_categories'),
      call('get_live_streams'), call('get_vod_streams'), call('get_series'),
    ]);
    const hide = p.hideAdult !== false;
    const keep = (list) => list.filter((c) => !(hide && ADULT.test(c.name)));
    const liveCats = keep(cats(lc)), vodCats = keep(cats(vc)), serCats = keep(cats(sc));
    const ok = (set, id) => !hide || id == null || set.has(String(id));
    const lset = new Set(liveCats.map((c) => c.id)), vset = new Set(vodCats.map((c) => c.id)), sset = new Set(serCats.map((c) => c.id));
    const live = objs(ls).filter((o) => num(o.stream_id) != null && ok(lset, o.category_id)).map((o) => ({
      id: num(o.stream_id), num: num(o.num) || 0, name: (o.name || '').trim(), logo: o.stream_icon || null, cat: str(o.category_id),
    }));
    const movies = objs(vs).filter((o) => num(o.stream_id) != null && ok(vset, o.category_id)).map((o) => ({
      id: num(o.stream_id), name: (o.name || '').trim(), poster: o.stream_icon || null, cat: str(o.category_id),
      rating: rating(o), added: num(o.added) || 0, ext: o.container_extension || 'mp4',
    }));
    const series = objs(ss).filter((o) => num(o.series_id) != null && ok(sset, o.category_id)).map((o) => ({
      id: num(o.series_id), name: (o.name || '').trim(), cover: o.cover || null, cat: str(o.category_id), rating: rating(o),
      plot: o.plot || '', genre: o.genre || '', year: o.releaseDate || o.release_date || '', modified: num(o.last_modified) || 0,
      backdrop: firstOf(o.backdrop_path), cast: o.cast || '',
    }));
    S.cat = { liveCats, vodCats, serCats, live, movies, series };
    p.counts = { live: live.length, movies: movies.length, series: series.length };
    p.lastSync = Date.now();
    save();
  } catch (e) {
    S.cat = null;
    S.error = String(e && e.message ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  } finally {
    S.loading = false;
    render();
  }
}

/* ---------------- routing ---------------- */
function go(route, arg = null) { S.route = route; S.routeArg = arg; render(); $('#view').scrollTop = 0; }
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

function render() {
  document.querySelectorAll('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === S.route));
  const p = active();
  $('#plName').textContent = p ? p.name : 'Playlists';
  const v = $('#view');
  if (S.route !== 'live') stopPreview();
  if (S.route === 'playlists') return renderPlaylists(v);
  if (!p) return renderWelcome(v);
  if (S.loading) { v.innerHTML = `<div class="loading"><div class="spinner"></div>Loading ${esc(p.name)}…</div>`; return; }
  if (S.error) {
    v.innerHTML = `<div class="empty"><div class="big">⚠</div><div><b>Couldn't load ${esc(p.name)}</b></div><div>${esc(S.error)}</div>
      <div class="btns"><button class="btn" id="retry">Try again</button><button class="btn ghost" data-to="playlists">Playlists</button></div></div>`;
    $('#retry').onclick = loadCatalog;
    v.querySelector('[data-to]').onclick = () => go('playlists');
    return;
  }
  if (!S.cat) { v.innerHTML = ''; return; }
  ({ home: renderHome, live: renderLive, movies: renderMovies, series: renderSeries, search: renderSearch, favorites: renderFavorites })[S.route]?.(v);
}

/* ---------------- cards ---------------- */
function posterCard(item, kind) {
  const img = kind === 'series' ? item.cover : item.poster;
  const el = h(`<button class="card"><div class="poster"${img ? ` style="background-image:url('${esc(img)}')"` : ''}>
    ${img ? '' : `<div class="ph">${esc(item.name)}</div>`}${item.rating ? `<span class="rating">★ ${item.rating.toFixed(1)}</span>` : ''}</div>
    <div class="name">${esc(item.name)}</div><div class="meta">${kind === 'series' ? 'Series' : 'Movie'}</div></button>`);
  el.onclick = () => (kind === 'series' ? openSeries(item) : openMovie(item));
  return el;
}
function progressCard(pr) {
  const el = h(`<button class="card wide"><div class="poster"${pr.image ? ` style="background-image:url('${esc(pr.image)}')"` : ''}>
    ${pr.image ? '' : `<div class="ph">${esc(pr.title)}</div>`}<div class="bar"><i style="width:${Math.round((pr.position / pr.duration) * 100)}%"></i></div></div>
    <div class="name">${esc(pr.title)}</div><div class="meta">${esc(pr.subtitle || '')} · ${fmt(pr.duration - pr.position)} left</div></button>`);
  el.onclick = () => resume(pr);
  return el;
}
function channelCard(ch) {
  const el = h(`<button class="card wide"><div class="poster" style="display:grid;place-items:center;background:linear-gradient(150deg,rgba(124,196,255,.18),rgba(178,141,255,.14))">
    ${ch.logo ? `<img src="${esc(ch.logo)}" alt="" style="max-width:55%;max-height:60%;object-fit:contain">` : `<div style="font-size:30px;font-weight:800;color:var(--sub)">${esc(initials(ch.name))}</div>`}
    <span class="badge-live" style="position:absolute;top:10px;left:10px">LIVE</span></div>
    <div class="name">${esc(ch.name)}</div><div class="meta">Live channel</div></button>`);
  el.onclick = () => { S.live.current = ch.id; go('live'); };
  return el;
}
function row(title, items, more) {
  const sec = h(`<section><h2>${esc(title)}${more ? ' <span class="more">See all</span>' : ''}</h2><div class="row"></div></section>`);
  items.forEach((i) => sec.querySelector('.row').append(i));
  if (more) sec.querySelector('.more').onclick = more;
  return sec;
}

/* ---------------- home ---------------- */
function continueList() {
  return Object.values(progressMap()).filter((p) => p.duration > 0 && p.position > 20 && !(p.position >= p.duration * 0.93)).sort((a, b) => b.updatedAt - a.updatedAt);
}
function renderHome(v) {
  const c = S.cat;
  v.innerHTML = '';
  const byAdded = [...c.movies].sort((a, b) => b.added - a.added);
  const feat = byAdded.find((m) => m.poster) || c.series.find((s) => s.cover);
  if (feat) {
    const isSeries = !!feat.cover && !feat.poster;
    const img = isSeries ? (feat.backdrop || feat.cover) : feat.poster;
    const hero = h(`<div class="hero"><div class="bg" style="background-image:url('${esc(img)}')"></div><div class="txt">
      <div class="kicker">${isSeries ? 'Series' : 'New movie'}</div><h3>${esc(feat.name)}</h3><p class="hp"></p>
      <div class="btns"><button class="btn">▶ Play</button><button class="btn ghost">More info</button></div></div></div>`);
    const [play, info] = hero.querySelectorAll('button');
    play.onclick = () => (isSeries ? openSeries(feat) : playMovie(feat));
    info.onclick = () => (isSeries ? openSeries(feat) : openMovie(feat));
    v.append(hero);
    if (isSeries) hero.querySelector('.hp').textContent = feat.plot || '';
    else api('get_vod_info', { vod_id: feat.id }).then((r) => { const t = r && r.info && (r.info.plot || r.info.description); if (t) hero.querySelector('.hp').textContent = t; }).catch(() => {});
  }
  const cont = continueList();
  if (cont.length) v.append(row('Continue watching', cont.slice(0, 20).map(progressCard)));
  if (c.live.length) v.append(row('Live TV', c.live.slice(0, 20).map(channelCard), () => go('live')));
  if (byAdded.length) v.append(row('Recently added movies', byAdded.slice(0, 24).map((m) => posterCard(m, 'movie')), () => go('movies')));
  const ser = [...c.series].sort((a, b) => b.modified - a.modified);
  if (ser.length) v.append(row('Series', ser.slice(0, 24).map((s) => posterCard(s, 'series')), () => go('series')));
  const top = [...c.movies].filter((m) => m.rating).sort((a, b) => b.rating - a.rating);
  if (top.length > 6) v.append(row('Top rated', top.slice(0, 24).map((m) => posterCard(m, 'movie'))));
  if (!c.live.length && !c.movies.length && !c.series.length) v.append(h('<div class="empty"><div class="big">📭</div>This playlist is empty.</div>'));
}

/* ---------------- live ---------------- */
let previewPlayer = null;
function stopPreview() { if (previewPlayer) { previewPlayer.destroy(); previewPlayer = null; } }
function renderLive(v) {
  const c = S.cat;
  const counts = {};
  c.live.forEach((ch) => { counts[ch.cat] = (counts[ch.cat] || 0) + 1; });
  const favKeys = favs().filter((k) => k.startsWith('live:'));
  v.innerHTML = `<h1>Live TV</h1><div class="live"><div class="pane glass" id="cats"></div>
    <div class="pane glass"><input class="search-in" id="chq" placeholder="Search channels" value="${esc(S.live.q)}"><div id="chs"></div></div>
    <div class="pane glass preview" id="pv"></div></div>`;
  const catEl = $('#cats');
  const addCat = (id, name, n) => {
    const b = h(`<button class="cat${S.live.cat === id ? ' on' : ''}"><span>${esc(name)}</span><span class="n">${n}</span></button>`);
    b.onclick = () => { S.live.cat = id; renderLive(v); };
    catEl.append(b);
  };
  addCat('all', 'All channels', c.live.length);
  if (favKeys.length) addCat('fav', 'Favorites', favKeys.length);
  c.liveCats.forEach((k) => counts[k.id] && addCat(k.id, k.name, counts[k.id]));
  const list = () => {
    const q = S.live.q.trim().toLowerCase();
    let chs = S.live.cat === 'all' ? c.live : S.live.cat === 'fav' ? c.live.filter((ch) => isFav('live:' + ch.id)) : c.live.filter((ch) => ch.cat === S.live.cat);
    if (q) chs = chs.filter((ch) => ch.name.toLowerCase().includes(q));
    return chs;
  };
  const drawList = () => {
    const el = $('#chs');
    el.innerHTML = '';
    const chs = list();
    chs.slice(0, 600).forEach((ch) => {
      const b = h(`<button class="ch${S.live.current === ch.id ? ' on' : ''}">${ch.logo ? `<img src="${esc(ch.logo)}" alt="" loading="lazy">` : `<span class="logo">${esc(initials(ch.name))}</span>`}
        <span class="t"><div>${esc(ch.name)}</div><div class="num">${ch.num ? 'Ch ' + ch.num : ''}</div></span>${isFav('live:' + ch.id) ? '<span class="fav">♥</span>' : ''}</button>`);
      b.onclick = () => { S.live.current = ch.id; drawList(); drawPreview(); };
      b.ondblclick = () => playLive(ch, chs);
      el.append(b);
    });
    if (!chs.length) el.innerHTML = '<div class="empty" style="padding:40px 10px">No channels</div>';
  };
  const drawPreview = () => {
    const pv = $('#pv');
    const chs = list();
    const ch = c.live.find((x) => x.id === S.live.current) || chs[0];
    stopPreview();
    if (!ch) { pv.innerHTML = '<div class="empty">Pick a channel</div>'; return; }
    S.live.current = ch.id;
    const cat = c.liveCats.find((k) => k.id === ch.cat);
    pv.innerHTML = `<div class="screen"><video id="pvv" muted autoplay></video><div class="over" id="pvo"><div class="spinner"></div></div></div>
      <div class="now"><span class="badge-live">LIVE</span><h3>${esc(ch.name)}</h3><div class="sub">${esc(cat ? cat.name : '')}</div></div>
      <div class="btns"><button class="btn" id="watch">⛶ Watch full screen</button><button class="btn ghost" id="fav">${isFav('live:' + ch.id) ? '♥ In favorites' : '♡ Add to favorites'}</button></div>
      <div class="faint" style="font-size:12.5px">Double-click a channel to watch it full screen. In full screen, ↑ and ↓ switch channels.</div>`;
    $('#watch').onclick = () => playLive(ch, chs);
    $('#fav').onclick = () => { toggleFav('live:' + ch.id); drawPreview(); drawList(); };
    liveUrl(ch).then((url) => {
      if (S.route !== 'live' || S.live.current !== ch.id) return;
      previewPlayer = attach($('#pvv'), url, true, (msg) => { const o = $('#pvo'); if (o) o.innerHTML = msg ? `<div>${esc(msg)}</div>` : ''; });
    });
  };
  $('#chq').oninput = (e) => { S.live.q = e.target.value; drawList(); };
  drawList();
  drawPreview();
}
async function liveUrl(ch, ext) {
  const c = await creds();
  const fmtPref = ext || (S.data.settings.liveFormat === 'ts' ? 'ts' : 'm3u8');
  return `${c.server}/live/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${ch.id}.${fmtPref}`;
}

/* ---------------- playback engine ---------------- */
// attach(video, url, live, onState) picks hls.js (.m3u8), mpegts.js (.ts live) or plain <video>, and falls back
// from HLS to MPEG-TS for live channels whose provider only serves .ts.
function attach(video, url, live, onState = () => {}) {
  let hls = null, ts = null, dead = false, triedTs = false;
  const clean = () => { if (hls) { hls.destroy(); hls = null; } if (ts) { try { ts.destroy(); } catch {} ts = null; } };
  const fail = (msg) => { if (!dead) onState(msg || "This stream can't be played right now. The provider may be offline, or the format isn't supported."); };
  const playTs = (u) => {
    clean();
    if (!window.mpegts || !mpegts.getFeatureList().mseLivePlayback) return fail();
    ts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: u }, { enableWorker: true, liveBufferLatencyChasing: true, lazyLoad: false });
    ts.attachMediaElement(video);
    ts.load();
    ts.on(mpegts.Events.ERROR, () => fail());
    video.play().catch(() => {});
  };
  const playHls = (u) => {
    clean();
    hls = new Hls({ lowLatencyMode: false, backBufferLength: live ? 30 : 90, maxBufferLength: 30 });
    hls.on(Hls.Events.ERROR, (_e, d) => {
      if (!d.fatal) return;
      if (live && !triedTs) { triedTs = true; return playTs(u.replace(/\.m3u8(\?|$)/, '.ts$1')); }
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
      fail();
    });
    hls.loadSource(u);
    hls.attachMedia(video);
    video.play().catch(() => {});
  };
  video.onplaying = () => onState(null);
  video.onwaiting = () => onState('');
  video.onerror = () => { if (!hls && !ts) fail(); };
  if (/\.m3u8(\?|$)/i.test(url) && window.Hls && Hls.isSupported()) playHls(url);
  else if (live && /\.ts(\?|$)/i.test(url)) playTs(url);
  else { video.src = url; video.play().catch(() => {}); }
  return { destroy() { dead = true; clean(); video.removeAttribute('src'); video.load(); } };
}

/* ---------------- player ---------------- */
const P = { el: $('#player'), v: $('#video'), eng: null, item: null, live: false, list: null, idle: null, saveT: 0 };
function openPlayer({ url, title, sub, live, item, start = 0, list = null }) {
  stopPreview();
  P.item = item; P.live = live; P.list = list;
  P.el.classList.remove('hidden');
  P.el.classList.toggle('is-live', live);
  $('#pLive').classList.toggle('hidden', !live);
  $('#pTitle').textContent = title;
  $('#pSub').textContent = sub || '';
  const msg = $('#pMsg');
  if (P.eng) P.eng.destroy();
  P.v.muted = false;
  P.eng = attach(P.v, url, live, (m) => { msg.classList.toggle('hidden', !m); msg.textContent = m || ''; });
  if (start > 5) P.v.addEventListener('loadedmetadata', () => { P.v.currentTime = start; }, { once: true });
  wake();
  P.el.focus();
}
function closePlayer() {
  saveProgress(true);
  if (P.eng) { P.eng.destroy(); P.eng = null; }
  P.el.classList.add('hidden');
  window.mk.fullscreen(false);
  render();
}
function saveProgress(force) {
  if (P.live || !P.item || !P.v.duration || !isFinite(P.v.duration)) return;
  const now = Date.now();
  if (!force && now - P.saveT < 5000) return;
  P.saveT = now;
  const it = P.item;
  progressMap()[it.key] = { ...it, position: P.v.currentTime, duration: P.v.duration, updatedAt: now };
  save();
}
function wake() {
  P.el.classList.remove('idle');
  clearTimeout(P.idle);
  P.idle = setTimeout(() => { if (!P.v.paused) P.el.classList.add('idle'); }, 2800);
}
P.el.tabIndex = -1;
P.el.addEventListener('mousemove', wake);
P.v.addEventListener('click', () => (P.v.paused ? P.v.play() : P.v.pause()));
P.v.addEventListener('dblclick', () => window.mk.fullscreen());
P.v.addEventListener('play', () => { $('#pPlay').textContent = '❚❚'; wake(); });
P.v.addEventListener('pause', () => { $('#pPlay').textContent = '▶'; wake(); saveProgress(true); });
P.v.addEventListener('timeupdate', () => {
  if (P.live) return;
  const d = P.v.duration || 0;
  $('#pCur').textContent = fmt(P.v.currentTime);
  $('#pDur').textContent = fmt(d);
  if (d && !P.seeking) $('#pSeek').value = Math.round((P.v.currentTime / d) * 1000);
  saveProgress(false);
});
P.v.addEventListener('ended', () => { saveProgress(true); if (P.item && P.item.next) playEpisode(P.item.series, P.item.next, P.item.allEps); });
$('#pBack').onclick = closePlayer;
$('#pPlay').onclick = () => (P.v.paused ? P.v.play() : P.v.pause());
$('#pRew').onclick = () => { P.v.currentTime = Math.max(0, P.v.currentTime - 10); };
$('#pFwd').onclick = () => { P.v.currentTime = Math.min(P.v.duration || 0, P.v.currentTime + 10); };
$('#pFull').onclick = () => window.mk.fullscreen();
$('#pSeek').oninput = (e) => { P.seeking = true; if (P.v.duration) $('#pCur').textContent = fmt((e.target.value / 1000) * P.v.duration); };
$('#pSeek').onchange = (e) => { P.seeking = false; if (P.v.duration) P.v.currentTime = (e.target.value / 1000) * P.v.duration; };
$('#pVol').oninput = (e) => { P.v.volume = e.target.value / 100; };
document.addEventListener('keydown', (e) => {
  if (P.el.classList.contains('hidden')) {
    if (e.key === 'Escape' && !$('#sheet').classList.contains('hidden')) closeSheet();
    return;
  }
  wake();
  if (e.key === 'Escape') { e.preventDefault(); closePlayer(); }
  else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); P.v.paused ? P.v.play() : P.v.pause(); }
  else if (e.key === 'f' || e.key === 'F11') { e.preventDefault(); window.mk.fullscreen(); }
  else if (e.key === 'm') P.v.muted = !P.v.muted;
  else if (!P.live && e.key === 'ArrowLeft') P.v.currentTime = Math.max(0, P.v.currentTime - 10);
  else if (!P.live && e.key === 'ArrowRight') P.v.currentTime += 10;
  else if (P.live && P.list && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown')) {
    e.preventDefault();
    const i = P.list.findIndex((c) => c.id === P.item.id);
    const n = P.list[(i + (e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 1) + P.list.length) % P.list.length];
    if (n) playLive(n, P.list);
  }
});

async function playLive(ch, list) {
  S.live.current = ch.id;
  const cat = S.cat.liveCats.find((k) => k.id === ch.cat);
  openPlayer({ url: await liveUrl(ch), title: ch.name, sub: cat ? cat.name : 'Live TV', live: true, item: ch, list });
  window.mk.fullscreen(true);
}
async function playMovie(m, start = 0) {
  const c = await creds();
  const url = `${c.server}/movie/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${m.id}.${m.ext || 'mp4'}`;
  const pr = progressMap()['movie:' + m.id];
  openPlayer({ url, title: m.name, sub: 'Movie', live: false, start: start || (pr ? pr.position : 0),
    item: { key: 'movie:' + m.id, kind: 'movie', itemId: m.id, title: m.name, image: m.poster, subtitle: 'Movie', ext: m.ext } });
}
async function playEpisode(s, ep, allEps, start = 0) {
  const c = await creds();
  const url = `${c.server}/series/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${ep.id}.${ep.ext || 'mp4'}`;
  const i = allEps ? allEps.findIndex((e) => e.id === ep.id) : -1;
  const next = i >= 0 ? allEps[i + 1] : null;
  const label = `S${ep.season} · E${ep.num}${ep.title ? ' · ' + ep.title : ''}`;
  const pr = progressMap()['ep:' + ep.id];
  openPlayer({ url, title: s.name, sub: label, live: false, start: start || (pr ? pr.position : 0),
    item: { key: 'ep:' + ep.id, kind: 'episode', itemId: ep.id, seriesId: s.id, title: s.name, subtitle: label, image: ep.image || s.cover, ext: ep.ext,
      series: s, next, allEps } });
}
function resume(pr) {
  if (pr.kind === 'movie') {
    const m = S.cat.movies.find((x) => x.id === pr.itemId) || { id: pr.itemId, name: pr.title, poster: pr.image, ext: pr.ext };
    return playMovie(m, pr.position);
  }
  const s = S.cat.series.find((x) => x.id === pr.seriesId);
  if (s) return openSeries(s);
}

/* ---------------- details ---------------- */
function sheet(html) { const el = $('#sheet'); el.innerHTML = html; el.classList.remove('hidden'); el.onclick = (e) => { if (e.target === el) closeSheet(); }; return el; }
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet').innerHTML = ''; render(); }
async function openMovie(m) {
  const el = sheet(`<div class="box"><div class="top" style="background-image:url('${esc(m.poster || '')}')"><button class="round close">✕</button></div>
    <div class="body"><h3>${esc(m.name)}</h3><div class="facts" id="facts">${m.rating ? `<span class="gold">★ ${m.rating.toFixed(1)}</span>` : ''}</div>
    <div class="btns"><button class="btn" id="play">▶ Play</button><button class="btn ghost" id="fav"></button></div>
    <p class="plot" id="plot"><span class="faint">Loading details…</span></p></div></div>`);
  el.querySelector('.close').onclick = closeSheet;
  const favBtn = $('#fav');
  const drawFav = () => { favBtn.textContent = isFav('movie:' + m.id) ? '♥ In favorites' : '♡ Add to favorites'; };
  drawFav();
  favBtn.onclick = () => { toggleFav('movie:' + m.id); drawFav(); };
  const pr = progressMap()['movie:' + m.id];
  if (pr && pr.position > 20 && pr.position < pr.duration * 0.93) $('#play').textContent = `▶ Resume from ${fmt(pr.position)}`;
  $('#play').onclick = () => { closeSheet(); playMovie(m); };
  try {
    const r = await api('get_vod_info', { vod_id: m.id });
    const info = (r && r.info) || {};
    const back = firstOf(info.backdrop_path);
    if (back) el.querySelector('.top').style.backgroundImage = `url('${back.replace(/'/g, '%27')}')`;
    if (r && r.movie_data && r.movie_data.container_extension) m.ext = r.movie_data.container_extension;
    const facts = [info.releasedate || info.release_date || info.year, info.duration, info.genre, info.mpaa_rating || info.age].filter(Boolean);
    $('#facts').innerHTML += facts.map((f) => `<span>${esc(f)}</span>`).join('');
    $('#plot').innerHTML = esc(info.plot || info.description || '') + (info.cast || info.actors ? `<br><br><span class="faint">Cast: ${esc(info.cast || info.actors)}</span>` : '') + (info.director ? `<br><span class="faint">Director: ${esc(info.director)}</span>` : '');
  } catch { $('#plot').textContent = ''; }
}
async function openSeries(s) {
  const el = sheet(`<div class="box"><div class="top" style="background-image:url('${esc(s.backdrop || s.cover || '')}')"><button class="round close">✕</button></div>
    <div class="body"><h3>${esc(s.name)}</h3><div class="facts">${s.rating ? `<span class="gold">★ ${s.rating.toFixed(1)}</span>` : ''}${[s.year, s.genre].filter(Boolean).map((f) => `<span>${esc(f)}</span>`).join('')}</div>
    <div class="btns"><button class="btn" id="play" disabled>▶ Play</button><button class="btn ghost" id="fav"></button></div>
    <p class="plot">${esc(s.plot)}</p><div class="seasons" id="seasons"></div><div id="eps"><div class="loading" style="padding:30px"><div class="spinner"></div></div></div></div></div>`);
  el.querySelector('.close').onclick = closeSheet;
  const favBtn = $('#fav');
  const drawFav = () => { favBtn.textContent = isFav('series:' + s.id) ? '♥ In favorites' : '♡ Add to favorites'; };
  drawFav();
  favBtn.onclick = () => { toggleFav('series:' + s.id); drawFav(); };
  let r;
  try { r = await api('get_series_info', { series_id: s.id }); } catch (e) { $('#eps').innerHTML = `<div class="err">${esc(e.message || e)}</div>`; return; }
  const seasons = {};
  const parse = (o, key) => ({ id: str(o.id), num: num(o.episode_num) || 0, season: num(o.season) || key || 1, title: (o.title || '').trim(),
    plot: o.info && o.info.plot, image: o.info && (o.info.movie_image || o.info.cover_big), duration: o.info && (o.info.duration || (o.info.duration_secs ? fmt(o.info.duration_secs) : null)), ext: o.container_extension || 'mp4' });
  const eps = r && r.episodes;
  if (Array.isArray(eps)) eps.forEach((arr) => (Array.isArray(arr) ? arr : []).forEach((o) => { const e = parse(o); (seasons[e.season] ||= []).push(e); }));
  else if (eps && typeof eps === 'object') Object.entries(eps).forEach(([k, arr]) => (Array.isArray(arr) ? arr : []).forEach((o) => { const e = parse(o, num(k)); (seasons[e.season] ||= []).push(e); }));
  const keys = Object.keys(seasons).map(Number).sort((a, b) => a - b);
  keys.forEach((k) => seasons[k].sort((a, b) => a.num - b.num));
  const all = keys.flatMap((k) => seasons[k]);
  if (!all.length) { $('#eps').innerHTML = '<div class="faint">No episodes yet.</div>'; return; }
  const pm = progressMap();
  const lastWatched = all.filter((e) => pm['ep:' + e.id]).sort((a, b) => pm['ep:' + b.id].updatedAt - pm['ep:' + a.id].updatedAt)[0];
  let startEp = all[0];
  if (lastWatched) { const p = pm['ep:' + lastWatched.id]; startEp = p.position < p.duration * 0.93 ? lastWatched : all[all.indexOf(lastWatched) + 1] || lastWatched; }
  const play = $('#play');
  play.disabled = false;
  play.textContent = lastWatched ? `▶ Continue S${startEp.season} E${startEp.num}` : '▶ Play S1 E1'.replace('S1', 'S' + startEp.season);
  play.onclick = () => { closeSheet(); playEpisode(s, startEp, all); };
  let cur = startEp.season;
  const draw = () => {
    $('#seasons').innerHTML = '';
    if (keys.length > 1) keys.forEach((k) => { const b = h(`<button class="chip${k === cur ? ' on' : ''}">Season ${k}</button>`); b.onclick = () => { cur = k; draw(); }; $('#seasons').append(b); });
    const box = $('#eps');
    box.innerHTML = '';
    seasons[cur].forEach((e) => {
      const p = pm['ep:' + e.id];
      const b = h(`<button class="ep"><div class="th" style="background-image:url('${esc(e.image || s.cover || '')}')">${p ? `<div class="bar"><i style="width:${Math.min(100, Math.round((p.position / p.duration) * 100))}%"></i></div>` : ''}</div>
        <div><div class="tt">${e.num}. ${esc(e.title || 'Episode ' + e.num)}</div><div class="pp">${esc(e.plot || '')}</div></div><div class="faint">${esc(e.duration || '')}</div></button>`);
      b.onclick = () => { closeSheet(); playEpisode(s, e, all); };
      box.append(b);
    });
  };
  draw();
}

/* ---------------- movies / series / search / favorites ---------------- */
function catalogPage(v, title, kind) {
  const c = S.cat;
  const st = kind === 'movie' ? S.movies : S.series;
  const items = kind === 'movie' ? c.movies : c.series;
  const catList = kind === 'movie' ? c.vodCats : c.serCats;
  const counts = {};
  items.forEach((i) => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
  v.innerHTML = `<h1>${title}</h1><div class="chips" id="chips"></div><div class="grid" id="grid"></div>`;
  const chip = (id, name, n) => { const b = h(`<button class="chip${st.cat === id ? ' on' : ''}">${esc(name)}<span class="n">${n}</span></button>`); b.onclick = () => { st.cat = id; catalogPage(v, title, kind); }; $('#chips').append(b); };
  chip('all', 'All', items.length);
  catList.forEach((k) => counts[k.id] && chip(k.id, k.name, counts[k.id]));
  const list = st.cat === 'all' ? [...items].sort((a, b) => (b.added || b.modified || 0) - (a.added || a.modified || 0)) : items.filter((i) => i.cat === st.cat);
  const grid = $('#grid');
  let shown = 0;
  const more = () => { list.slice(shown, shown + 120).forEach((i) => grid.append(posterCard(i, kind))); shown += 120; };
  more();
  v.onscroll = () => { if (shown < list.length && v.scrollTop + v.clientHeight > v.scrollHeight - 600) more(); };
  if (!list.length) grid.innerHTML = '<div class="faint">Nothing here yet.</div>';
}
const renderMovies = (v) => catalogPage(v, 'Movies', 'movie');
const renderSeries = (v) => catalogPage(v, 'Series', 'series');
function renderSearch(v) {
  v.innerHTML = `<h1>Search</h1><input class="search-in" id="q" placeholder="Channels, movies and series" value="${esc(S.search)}" style="max-width:560px;font-size:16px;padding:14px 18px"><div id="res"></div>`;
  const draw = () => {
    const q = S.search.trim().toLowerCase();
    const res = $('#res');
    res.innerHTML = '';
    if (q.length < 2) { res.innerHTML = '<div class="empty" style="padding:50px 0">Type at least 2 letters.</div>'; return; }
    const m = (x) => x.name.toLowerCase().includes(q);
    const live = S.cat.live.filter(m).slice(0, 30), mov = S.cat.movies.filter(m).slice(0, 60), ser = S.cat.series.filter(m).slice(0, 60);
    if (live.length) res.append(row('Live TV', live.map(channelCard)));
    if (mov.length) res.append(row('Movies', mov.map((x) => posterCard(x, 'movie'))));
    if (ser.length) res.append(row('Series', ser.map((x) => posterCard(x, 'series'))));
    if (!live.length && !mov.length && !ser.length) res.innerHTML = '<div class="empty" style="padding:50px 0">No results.</div>';
  };
  const q = $('#q');
  q.oninput = (e) => { S.search = e.target.value; draw(); };
  q.focus();
  draw();
}
function renderFavorites(v) {
  const f = favs();
  v.innerHTML = '<h1>Favorites</h1>';
  const live = f.filter((k) => k.startsWith('live:')).map((k) => S.cat.live.find((c) => 'live:' + c.id === k)).filter(Boolean);
  const mov = f.filter((k) => k.startsWith('movie:')).map((k) => S.cat.movies.find((c) => 'movie:' + c.id === k)).filter(Boolean);
  const ser = f.filter((k) => k.startsWith('series:')).map((k) => S.cat.series.find((c) => 'series:' + c.id === k)).filter(Boolean);
  if (live.length) v.append(row('Channels', live.map(channelCard)));
  if (mov.length) v.append(row('Movies', mov.map((x) => posterCard(x, 'movie'))));
  if (ser.length) v.append(row('Series', ser.map((x) => posterCard(x, 'series'))));
  if (!live.length && !mov.length && !ser.length) v.append(h('<div class="empty"><div class="big">♡</div>Nothing saved yet. Use "Add to favorites" on any channel, movie or series.</div>'));
}

/* ---------------- playlists ---------------- */
function renderWelcome(v) {
  v.innerHTML = `<div class="empty" style="padding-top:110px"><img src="icon.png" alt="" style="width:96px;height:96px;border-radius:24px">
    <h1 style="margin:6px 0 0">Welcome to MK IPTV</h1><div style="max-width:520px;line-height:1.6">Add your own Xtream Codes playlist from your TV provider.
    MK IPTV doesn't sell or include any channels: it plays what your provider gives you. Or try the free demo playlist first.</div>
    <div class="btns"><button class="btn" id="add">＋ Add a playlist</button><button class="btn ghost" id="demo">Try the demo</button></div></div>`;
  $('#add').onclick = () => go('playlists', 'add');
  $('#demo').onclick = addDemo;
}
async function addDemo() {
  if (S.data.playlists.some((p) => p.server === DEMO.server)) { S.data.activeId = S.data.playlists.find((p) => p.server === DEMO.server).id; }
  else {
    const p = { id: uid(), name: DEMO.name, server: DEMO.server, username: DEMO.username, passwordEnc: await window.mk.encrypt(DEMO.password), hideAdult: true, createdAt: Date.now() };
    S.data.playlists.push(p);
    S.data.activeId = p.id;
  }
  await save();
  go('live');
  loadCatalog();
}
function renderPlaylists(v) {
  v.innerHTML = '<h1>Playlists</h1><div id="pls"></div><h2>Add a playlist</h2><div id="addf"></div>';
  const box = $('#pls');
  S.data.playlists.forEach((p) => {
    const exp = p.expiry ? new Date(p.expiry).toLocaleDateString() : null;
    const counts = p.counts ? `${p.counts.live} channels · ${p.counts.movies} movies · ${p.counts.series} series` : 'Not loaded yet';
    const el = h(`<div class="pl glass${p.id === S.data.activeId ? ' active' : ''}"><div class="av">${esc(initials(p.name))}</div>
      <div class="info"><b>${esc(p.name)}</b><div>${esc(counts)}</div><div>${esc(p.status || '')}${exp ? ' · expires ' + esc(exp) : ''}${p.maxCons ? ' · ' + p.maxCons + ' connection' + (p.maxCons > 1 ? 's' : '') : ''}</div></div>
      <div class="btns"><button class="btn ghost use">${p.id === S.data.activeId ? 'Reload' : 'Use'}</button><button class="btn danger del">Remove</button></div></div>`);
    el.querySelector('.use').onclick = () => { S.data.activeId = p.id; save(); go('home'); loadCatalog(); };
    el.querySelector('.del').onclick = () => {
      if (!el.dataset.sure) { el.dataset.sure = 1; el.querySelector('.del').textContent = 'Click again to remove'; return; }
      S.data.playlists = S.data.playlists.filter((x) => x.id !== p.id);
      delete S.data.favorites[p.id]; delete S.data.progress[p.id];
      if (S.data.activeId === p.id) { S.data.activeId = S.data.playlists[0]?.id || null; S.cat = null; if (S.data.activeId) loadCatalog(); }
      save(); renderPlaylists(v);
    };
    box.append(el);
  });
  if (!S.data.playlists.length) box.append(h('<div class="faint" style="margin-bottom:8px">No playlists yet.</div>'));
  const f = h(`<form class="form glass" autocomplete="off">
    <label>Name<input type="text" name="name" placeholder="My TV" maxlength="60"></label>
    <label>Server address<input type="text" name="server" placeholder="http://example.com:8080" required spellcheck="false"></label>
    <label>Username<input type="text" name="username" required spellcheck="false"></label>
    <label>Password<input type="password" name="password" required></label>
    <label class="check"><input type="checkbox" name="hideAdult" checked> Hide adult categories</label>
    <div class="err" id="ferr"></div>
    <div class="btns"><button class="btn" type="submit">Add playlist</button>${S.data.playlists.some((p) => p.server === DEMO.server) ? '' : '<button class="btn ghost" type="button" id="demo2">Add the demo playlist</button>'}</div>
    <div class="faint" style="font-size:12.5px;line-height:1.5">Use the Xtream Codes details from your provider. Your password is encrypted on this PC with Windows' own data protection and is only sent to your provider's server.</div></form>`);
  $('#addf').append(f);
  if ($('#demo2')) $('#demo2').onclick = addDemo;
  if (S.routeArg === 'add') f.server.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#ferr');
    const server = normalizeServer(f.server.value);
    const username = f.username.value.trim(), password = f.password.value;
    if (!server || !username || !password) { err.textContent = 'Fill in the server, username and password.'; return; }
    err.textContent = 'Checking…';
    try {
      const r = await window.mk.xtream({ server, username, password, action: null });
      if (!r || !r.user_info) throw new Error('This is not an Xtream Codes server. Check the server address.');
      if (Number(r.user_info.auth) !== 1) throw new Error('Wrong username or password.');
      let host = server; try { host = new URL(server).hostname; } catch {}
      const p = { id: uid(), name: f.name.value.trim() || host, server, username, passwordEnc: await window.mk.encrypt(password), hideAdult: f.hideAdult.checked, createdAt: Date.now() };
      S.data.playlists.push(p);
      S.data.activeId = p.id;
      await save();
      go('home');
      loadCatalog();
    } catch (e2) {
      err.textContent = String(e2.message || e2).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
  };
}

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600); }

/* ---------------- store screenshots (CI only) ---------------- */
async function shotsTour() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(250); } return false; };
  await until(() => S.cat);
  const imgsLoaded = () => [...document.images].every((i) => i.complete);
  const snap = async (name) => { await until(imgsLoaded, 15000); await wait(2500); await window.mk.capture(name); };
  go('home'); await snap('home');
  go('live'); await until(() => { const v = $('#pvv'); return v && v.readyState >= 3 && v.currentTime > 1; }, 40000); await snap('live');
  go('movies'); await snap('movies');
  const m = S.cat.movies.find((x) => x.id === 101) || S.cat.movies[0];
  openMovie(m); await until(() => !$('#plot').querySelector('.faint')); await snap('movie');
  closeSheet();
  const s = S.cat.series[0];
  openSeries(s); await until(() => document.querySelectorAll('.ep').length > 0); await snap('series');
  closeSheet();
  playMovie(m, 60); await until(() => P.v.readyState >= 3 && P.v.currentTime > 62, 60000); P.v.pause(); wake(); await snap('player');
  closePlayer();
  go('playlists'); await snap('playlists');
  window.mk.quit();
}

/* ---------------- start ---------------- */
(async () => {
  window.mk.onFullscreen(() => {});
  const d = await window.mk.load();
  if (d && d.playlists) S.data = { ...S.data, ...d, settings: { ...S.data.settings, ...(d.settings || {}) } };
  S.shots = await window.mk.shotsMode();
  if (!d) await addDemo(); // first launch: the demo playlist, like the phone apps
  else { render(); if (active()) loadCatalog(); }
  if (S.shots) shotsTour();
})();
