/* MK IPTV for Samsung TV (Tizen): the Apple TV app's 10-foot screens (ios/MKIPTVTV) for the Samsung remote.
 * Plain JS, no framework, written for the browser of Tizen 4 (2018 TVs, Chromium 56): no CSS grid or flex gap,
 * no padStart, no optional catch-less syntax at run time (build.js brings the syntax down with esbuild).
 * Data model as the other apps: Xtream Codes playlists, favourites and watch progress per playlist, kept on the TV
 * (localStorage, private to the app). Video: Samsung's AVPlay (webapis.avplay: HLS, MPEG-TS, MP4, MKV) on the TV,
 * the <video> element in a browser (tests and screenshots).
 * Remote: arrows move the focus, OK presses, Back goes back (on the first screen: the exit popup), Play/Pause/Stop/
 * FF/REW in the player, Channel Up/Down change the channel while watching live TV. */
(function () {
  'use strict';

  var DEMO = { server: 'https://mk-iptv-demo.mk-uz02.workers.dev', username: 'demo', password: 'demo', name: 'MK IPTV Demo' };
  var ADULT = /(adult|xxx|18\s*\+|porn|for adults)/i;
  var VERSION = (window.MKIPTV_BUILD && window.MKIPTV_BUILD.version) || 'dev';
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, ESC: 27, BACKSPACE: 8, PLAY: 415, PAUSE: 19,
    PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412, CH_UP: 427, CH_DOWN: 428, PAGE_UP: 33, PAGE_DOWN: 34, IME_DONE: 65376, IME_CANCEL: 65385 };

  // ───────────── helpers ─────────────
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cssUrl = function (u) { return "url('" + String(u).replace(/'/g, '%27').replace(/\)/g, '%29') + "')"; };
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); };
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  var fmt = function (s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + two(m) : m) + ':' + two(x); };
  var clock = function (t) { var d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); };
  var uid = function () { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : null; };
  var str = function (v) { return v == null ? null : String(v); };
  var firstOf = function (v) { return (Array.isArray(v) ? v.filter(Boolean)[0] : v) || null; };
  var objs = function (v) { return (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).map(function (k) { return v[k]; }) : []).filter(function (o) { return o && typeof o === 'object'; }); };
  var cats = function (a) { return (Array.isArray(a) ? a : []).map(function (c) { return { id: str(c.category_id), name: String(c.category_name || '').trim() }; }).filter(function (c) { return c.id; }); };
  var rating = function (o) { var r = num(o.rating); if (r && r > 0) return r; var r5 = num(o.rating_5based); return r5 && r5 > 0 ? r5 * 2 : null; };
  var initials = function (s) { return String(s || '?').replace(/[^A-Za-z0-9\u00C0-\u024F\u0600-\u06FF ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase() || '?'; };
  var hue = function (s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };
  var b64 = function (s) { try { return decodeURIComponent(escape(atob(s || ''))); } catch (e) { return s || ''; } };
  function normalizeServer(input) {
    var s = String(input || '').trim();
    if (!s) return s;
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    try {
      var u = new URL(s), p = u.pathname.replace(/\/+$/, '');
      ['/player_api.php', '/get.php', '/xmltv.php', '/panel_api.php'].forEach(function (suf) { if (p.toLowerCase().slice(-suf.length) === suf) p = p.slice(0, -suf.length); });
      return u.protocol + '//' + u.host + p;
    } catch (e) { return s.replace(/\/+$/, ''); }
  }

  // ───────────── storage ─────────────
  var STORE_KEY = 'mkiptv.tv.v1';
  var D = (function () { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || null; } catch (e) { return null; } })() ||
    { playlists: [], activeId: null, favorites: {}, progress: {} };
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(D)); } catch (e) { /* storage full: keep going */ } }
  var active = function () { return D.playlists.filter(function (p) { return p.id === D.activeId; })[0] || null; };
  var favs = function () { return D.favorites[D.activeId] || (D.favorites[D.activeId] = []); };
  var isFav = function (k) { return favs().indexOf(k) >= 0; };
  function toggleFav(k) { var f = favs(), i = f.indexOf(k); if (i >= 0) f.splice(i, 1); else f.unshift(k); save(); toast(i >= 0 ? 'Removed from My List' : 'Added to My List'); }
  var progressMap = function () { return D.progress[D.activeId] || (D.progress[D.activeId] = {}); };
  var finished = function (p) { return p && p.duration > 0 && p.position >= p.duration * 0.93; };

  // ───────────── Xtream API ─────────────
  function timeout(ms) { return new Promise(function (_, no) { setTimeout(function () { no(new Error('The server took too long to answer.')); }, ms); }); }
  function xtream(p, action, params) {
    var u = p.server.replace(/\/+$/, '') + '/player_api.php?username=' + encodeURIComponent(p.username) + '&password=' + encodeURIComponent(p.password);
    if (action) u += '&action=' + action;
    Object.keys(params || {}).forEach(function (k) { u += '&' + k + '=' + encodeURIComponent(params[k]); });
    var attempt = function () {
      return Promise.race([fetch(u, { cache: 'no-store' }), timeout(30000)]).then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error('Wrong username or password (HTTP ' + r.status + ').');
        if (r.status === 404) throw new Error('Server not found at this address (HTTP 404). Check the server URL.');
        if (!r.ok) throw new Error('The server answered HTTP ' + r.status + '.');
        return r.text();
      }, function (e) { throw new Error(/took too long/.test(e.message) ? e.message : 'Could not reach the server. Check the address and the TV\'s internet connection.'); });
    };
    return attempt().catch(function (e) { if (/HTTP 5|reach/.test(e.message)) return new Promise(function (r) { setTimeout(r, 800); }).then(attempt); throw e; })
      .then(function (t) { t = String(t || '').trim(); if (!t) return []; try { return JSON.parse(t); } catch (e) { throw new Error('The server did not return Xtream data. Check the URL.'); } });
  }
  var api = function (action, params) { return xtream(active(), action, params); };
  var streamUrl = function (kind, id, ext) { var p = active(); return p.server + '/' + kind + '/' + encodeURIComponent(p.username) + '/' + encodeURIComponent(p.password) + '/' + id + '.' + ext; };

  // ───────────── state ─────────────
  var TABS = [['live', 'Live TV'], ['movies', 'Movies'], ['series', 'Series'], ['favorites', 'Favorites'], ['search', 'Search'], ['settings', 'Settings']];
  var U = { tab: 'live', stack: [], cat: null, loading: false, error: null, liveCat: 'all', liveShown: 150, query: '', exitAsk: false, shelves: 10,
    form: { name: '', server: '', username: '', password: '' }, formError: null, busy: false };
  var focusMemory = {};
  var epgCache = {};
  var infoCache = {};
  var cur = function () { return U.stack.length ? U.stack[U.stack.length - 1] : { type: U.tab }; };
  var screenId = function (r) { return r.type + ':' + (r.id || ''); };

  function loadCatalog(force) {
    var p = active();
    if (!p) { U.cat = null; render(); return Promise.resolve(); }
    if (U.cat && !force) return Promise.resolve();
    U.loading = true; U.error = null; render();
    var call = function (a, x) { return xtream(p, a, x); };
    return call(null).then(function (auth) {
      var ui = auth && auth.user_info;
      if (!ui) throw new Error('This is not an Xtream Codes server. Check the server address.');
      if (Number(ui.auth) !== 1) throw new Error('Wrong username or password.');
      p.expiry = num(ui.exp_date) ? num(ui.exp_date) * 1000 : null;
      return Promise.all(['get_live_categories', 'get_vod_categories', 'get_series_categories', 'get_live_streams', 'get_vod_streams', 'get_series'].map(function (a) { return call(a); }));
    }).then(function (r) {
      var hide = p.hideAdult !== false;
      var keep = function (l) { return l.filter(function (c) { return !(hide && ADULT.test(c.name)); }); };
      var liveCats = keep(cats(r[0])), vodCats = keep(cats(r[1])), serCats = keep(cats(r[2]));
      var set = function (l) { var s = {}; l.forEach(function (c) { s[c.id] = 1; }); return s; };
      var ls = set(liveCats), vs = set(vodCats), ss = set(serCats);
      var ok = function (s, id) { return !hide || id == null || s[String(id)]; };
      var live = objs(r[3]).filter(function (o) { return num(o.stream_id) != null && ok(ls, o.category_id); }).map(function (o) {
        return { id: num(o.stream_id), num: num(o.num) || 0, name: String(o.name || '').trim(), logo: o.stream_icon || null, cat: str(o.category_id) };
      });
      var movies = objs(r[4]).filter(function (o) { return num(o.stream_id) != null && ok(vs, o.category_id); }).map(function (o) {
        return { id: num(o.stream_id), name: String(o.name || '').trim(), poster: o.stream_icon || null, cat: str(o.category_id), rating: rating(o), added: num(o.added) || 0, ext: o.container_extension || 'mp4' };
      });
      var series = objs(r[5]).filter(function (o) { return num(o.series_id) != null && ok(ss, o.category_id); }).map(function (o) {
        return { id: num(o.series_id), name: String(o.name || '').trim(), cover: o.cover || null, cat: str(o.category_id), rating: rating(o), plot: o.plot || '',
          genre: o.genre || '', year: o.releaseDate || o.release_date || '', modified: num(o.last_modified) || 0, backdrop: firstOf(o.backdrop_path) };
      });
      U.cat = { liveCats: liveCats, vodCats: vodCats, serCats: serCats, live: live, movies: movies, series: series };
      p.counts = { live: live.length, movies: movies.length, series: series.length };
      p.lastSync = Date.now();
      save();
    }).catch(function (e) { U.cat = null; U.error = String(e && e.message || e); })
      .then(function () { U.loading = false; render(); });
  }

  // ───────────── focus and remote ─────────────
  var app = document.getElementById('app');
  var focusables = function () {
    var scope = U.exitAsk ? $('.exit') : P.open ? $('#player') : app;
    return $$('.f', scope).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
  };
  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    reveal(el);
    if (el.dataset.epg) loadEpg(+el.dataset.epg, el);
  }
  // Keeps the focused item on screen: its shelf scrolls sideways, the page up and down.
  function reveal(el) {
    var row = el.closest('.row');
    if (row) {
      var l = el.offsetLeft - 80, r = el.offsetLeft + el.offsetWidth + 80;
      if (l < row.scrollLeft) row.scrollLeft = Math.max(0, l);
      else if (r > row.scrollLeft + row.clientWidth) row.scrollLeft = r - row.clientWidth;
    }
    var box = el.closest('.scroll');
    if (box) {
      var bt = box.getBoundingClientRect(), et = (row ? row.closest('section') || el : el).getBoundingClientRect();
      if (et.top < bt.top + 20) box.scrollTop -= bt.top + 20 - et.top;
      else if (et.bottom > bt.bottom - 20) box.scrollTop += et.bottom - (bt.bottom - 20);
    }
  }
  // The nearest item in that direction, preferring items in line (by centres), as the LG and Apple TV apps do.
  function move(dir) {
    var a = document.activeElement, list = focusables();
    if (!a || list.indexOf(a) < 0) { focusEl(list[0]); return; }
    var r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var best = null, bestScore = Infinity;
    list.forEach(function (el) {
      if (el === a) return;
      var q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
      var dx = x - cx, dy = y - cy, main, cross;
      if (dir === 'left') { if (q.right > r.left + 4 && dx > -4) return; main = -dx; cross = Math.abs(dy); }
      else if (dir === 'right') { if (q.left < r.right - 4 && dx < 4) return; main = dx; cross = Math.abs(dy); }
      else if (dir === 'up') { if (q.bottom > r.top + 4 && dy > -4) return; main = -dy; cross = Math.abs(dx); }
      else { if (q.top < r.bottom - 4 && dy < 4) return; main = dy; cross = Math.abs(dx); }
      if (main <= 0) return;
      var overlap = dir === 'left' || dir === 'right' ? Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) : Math.min(q.right, r.right) - Math.max(q.left, r.left);
      var score = overlap > 0 ? main + cross * 0.4 : 1e5 + main + cross * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) focusEl(best);
    else if (dir === 'down' && cur().type === 'live' && a.closest('#channels')) moreChannels();
  }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, a = document.activeElement;
    var typing = a && a.tagName === 'INPUT';
    if (k === KEY.IME_DONE || k === KEY.IME_CANCEL) { if (typing) { a.blur(); inputDone(a); focusEl(a); } return; }
    if (k === KEY.BACK || k === KEY.ESC || (k === KEY.BACKSPACE && !typing)) { e.preventDefault(); back(); return; }
    if (P.open) { playerKey(e); return; }
    if (typing) {
      if (k === KEY.OK) { e.preventDefault(); a.blur(); inputDone(a); move('down'); }
      else if (k === KEY.UP || k === KEY.DOWN) { e.preventDefault(); a.blur(); inputDone(a); move(k === KEY.UP ? 'up' : 'down'); }
      return;
    }
    var dirs = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
    if (dirs[k]) { e.preventDefault(); move(dirs[k]); return; }
    if (k === KEY.OK && a && a.classList.contains('f')) {
      e.preventDefault();
      if (a.tagName === 'INPUT') { a.readOnly = false; a.focus(); return; }
      if (a.dataset.act) act(a.dataset.act);
    }
  });
  // A pointer (the Samsung Smart Remote's, or a mouse in a browser): hover focuses, click presses.
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('.f');
    if (el && el !== document.activeElement && focusables().indexOf(el) >= 0) focusEl(el);
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('.f');
    if (!el || focusables().indexOf(el) < 0) return;
    if (el.tagName === 'INPUT') { el.readOnly = false; el.focus(); return; }
    if (el.dataset.act) act(el.dataset.act);
  });
  document.addEventListener('focusout', function (e) { if (e.target.tagName === 'INPUT') { e.target.readOnly = true; inputDone(e.target); } });
  function inputDone(el) {
    if (el.dataset.field) U.form[el.dataset.field] = el.value;
    if (el.id === 'q' && U.query !== el.value) { U.query = el.value; render('q'); }
  }

  // ───────────── navigation ─────────────
  function remember() { var a = document.activeElement; if (a && a.dataset && a.dataset.k) focusMemory[screenId(cur())] = a.dataset.k; }
  function push(r) { remember(); U.stack.push(r); render(); }
  function setTab(t) { remember(); U.tab = t; U.stack = []; U.shelves = 10; render('tab-' + t); }
  function back() {
    if (U.exitAsk) { U.exitAsk = false; render(); return; }
    if (P.open) { closePlayer(); return; }
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT' && !a.readOnly) { a.blur(); return; }
    remember();
    if (U.stack.length) { U.stack.pop(); render(); return; }
    if (a && a.dataset && a.dataset.k && a.dataset.k.indexOf('tab-') !== 0 && active()) { render('tab-' + U.tab); return; }   // first Back: up to the tab bar
    U.exitAsk = true; render();
  }

  // ───────────── screens ─────────────
  var btn = function (k, act, inner, cls, extra) { return '<button class="f ' + (cls || 'btn') + '" data-k="' + esc(k) + '" data-act="' + esc(act) + '" ' + (extra || '') + '>' + inner + '</button>'; };
  function poster(url, title, cls) {
    var h = hue(title);
    return '<div class="' + (cls || 'poster') + '" style="background-image:linear-gradient(150deg,hsl(' + h + ',45%,40%),hsl(' + h + ',55%,16%))">' +
      '<span class="ph">' + esc(title) + '</span>' + (url ? '<i class="img" style="background-image:' + cssUrl(url) + '"></i>' : '') + '</div>';
  }
  var bar = function (f) { return '<div class="bar"><i style="width:' + Math.round(Math.min(1, Math.max(0, f)) * 100) + '%"></i></div>'; };
  function posterCard(kind, item, progress, label) {
    var k = (kind === 'movie' ? 'm' : 's') + item.id;
    return '<div class="card">' + btn(k, kind + ':' + item.id, poster(kind === 'movie' ? item.poster : item.cover, item.name) +
      (progress != null ? bar(progress) : '') + (item.rating ? '<span class="rating">★ ' + item.rating.toFixed(1) + '</span>' : ''), 'f-card') +
      '<div class="cap">' + esc(label || item.name) + '</div></div>';
  }
  var shelf = function (title, cards) { return cards.length ? '<section><h2>' + esc(title) + '</h2><div class="row">' + cards.join('') + '</div></section>' : ''; };

  function tabBar() {
    var p = active();
    return '<header class="top"><div class="brand"><img src="icon.png" alt=""><span>MK IPTV</span></div><nav class="tabs">' +
      TABS.map(function (t) { return btn('tab-' + t[0], 'tab:' + t[0], esc(t[1]), 'tab' + (t[0] === U.tab ? ' on' : '')); }).join('') +
      '</nav><div class="pl">' + (p ? esc(p.name) : '') + '</div></header>';
  }

  function gate(fn) {
    var p = active();
    if (U.loading) return '<div class="center"><div class="spinner"></div><p class="sub">Loading channels, movies &amp; series…</p></div>';
    if (U.error) return '<div class="center"><div class="big">!</div><h2>Couldn\'t load ' + esc(p ? p.name : 'playlist') + '</h2><p class="sub wide">' + esc(U.error) + '</p>' +
      '<div class="btns">' + btn('retry', 'retry', 'Try again') + btn('to-settings', 'tab:settings', 'Playlists', 'btn ghost') + '</div></div>';
    if (!U.cat) return '';
    return fn(U.cat);
  }

  function welcome() {
    return '<div class="welcome"><div class="kicker">MK IPTV</div><h1>Live TV, movies &amp; series.<br>All in one place.</h1>' +
      '<p class="sub">Add your Xtream Codes playlist from your IPTV provider, or try the demo playlist (a live Quran channel and NASA films) to see how it works.</p>' +
      '<div class="btns">' + btn('add', 'add', '＋ Add Xtream playlist') + btn('demo', 'demo', 'Try the demo playlist', 'btn ghost') + '</div>' +
      '<p class="faint small">MK IPTV is a player: it does not provide any channels or content.</p></div>';
  }

  function liveScreen(c) {
    var counts = {}, favN = 0;
    c.live.forEach(function (ch) { counts[ch.cat] = (counts[ch.cat] || 0) + 1; if (isFav('live:' + ch.id)) favN++; });
    var catBtn = function (id, name, n) {
      return btn('lc-' + id, 'lcat:' + id, (id === 'fav' ? '<span class="heart">♥</span>' : '') + '<span class="nm">' + esc(name) + '</span><span class="n">' + n + '</span>', 'cat' + (U.liveCat === id ? ' on' : ''));
    };
    var list = channels(c);
    var rows = list.slice(0, U.liveShown).map(function (ch, i) {
      return '<div class="chrow">' + btn('ch' + ch.id, 'play-live:' + i, '<div class="logo">' + (ch.logo ? '<img src="' + esc(ch.logo) + '" alt="" onerror="this.remove()">' : '') + '<b>' + esc(initials(ch.name)) + '</b></div>' +
        '<div class="chtx"><div class="chname">' + (ch.num ? '<span class="sub">' + ch.num + '</span> ' : '') + esc(ch.name) + (isFav('live:' + ch.id) ? ' <span class="heart">♥</span>' : '') + '</div>' +
        '<div class="epg" id="epg' + ch.id + '">' + epgHtml(ch.id) + '</div></div>', 'f-ch', 'data-epg="' + ch.id + '"') +
        btn('fv' + ch.id, 'fav:live:' + ch.id, isFav('live:' + ch.id) ? '♥' : '♡', 'round fav' + (isFav('live:' + ch.id) ? ' on' : ''), 'aria-label="Favourite"') + '</div>';
    }).join('');
    var empty = '<div class="center"><p class="sub">' + (U.liveCat === 'fav' ? 'Press ♡ beside a channel to add it to Favorites.' : 'No channels') + '</p></div>';
    return '<div class="live"><div class="cats scroll">' + catBtn('all', 'All channels', c.live.length) + catBtn('fav', 'Favorites', favN) +
      c.liveCats.map(function (k) { return catBtn(k.id, k.name, counts[k.id] || 0); }).join('') + '</div>' +
      '<div class="scroll" id="channels">' + (list.length ? rows : empty) + '</div></div>';
  }
  function channels(c) {
    if (U.liveCat === 'all') return c.live;
    if (U.liveCat === 'fav') return c.live.filter(function (ch) { return isFav('live:' + ch.id); });
    return c.live.filter(function (ch) { return ch.cat === U.liveCat; });
  }
  function moreChannels() {
    var list = U.cat ? channels(U.cat) : [];
    if (U.liveShown >= list.length) return;
    var a = document.activeElement && document.activeElement.dataset.k;
    U.liveShown += 150; render(a); move('down');
  }
  function epgHtml(id) {
    var e = epgCache[id];
    if (!e || !e.length) return '';
    var now = e[0], f = (Date.now() - now.start) / Math.max(1, now.end - now.start);
    return '<div class="sub one">Now: ' + esc(now.title) + ' <span class="faint">' + clock(now.start) + '–' + clock(now.end) + '</span></div>' + bar(f) +
      (e[1] ? '<div class="faint one">Next: ' + esc(e[1].title) + '</div>' : '');
  }
  function loadEpg(id, el) {
    if (epgCache[id] !== undefined) return;
    epgCache[id] = null;
    api('get_short_epg', { stream_id: id, limit: 2 }).then(function (r) {
      var l = (r && r.epg_listings || []).map(function (x) {
        return { title: b64(x.title), start: (num(x.start_timestamp) || 0) * 1000, end: (num(x.stop_timestamp) || 0) * 1000 };
      }).filter(function (x) { return x.end > Date.now(); });
      epgCache[id] = l;
      var box = document.getElementById('epg' + id);
      if (box) box.innerHTML = epgHtml(id);
    }).catch(function () { epgCache[id] = []; });
  }

  function continueList(kind) {
    var pm = progressMap();
    return Object.keys(pm).map(function (k) { return pm[k]; }).filter(function (p) { return p.kind === kind && p.duration > 0 && p.position > 20 && !finished(p); })
      .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }
  function browseScreen(c, movies) {
    var out = [], pm = progressMap();
    var mCard = function (m) { var p = pm['movie:' + m.id]; return posterCard('movie', m, p && !finished(p) && p.position > 20 ? p.position / p.duration : null); };
    var sCard = function (s) { return posterCard('series', s); };
    if (movies) {
      out.push(shelf('Continue Watching', continueList('movie').map(function (p) { var m = c.movies.filter(function (x) { return x.id === p.itemId; })[0]; return m ? posterCard('movie', m, p.position / p.duration) : ''; }).filter(Boolean)));
      out.push(shelf('My List', c.movies.filter(function (m) { return isFav('movie:' + m.id); }).map(mCard)));
      out.push(shelf('Recently Added', c.movies.slice().sort(function (a, b) { return b.added - a.added; }).slice(0, 30).map(mCard)));
      out.push(shelf('Top Rated', c.movies.filter(function (m) { return m.rating; }).sort(function (a, b) { return b.rating - a.rating; }).slice(0, 30).map(mCard)));
      c.vodCats.forEach(function (k) { out.push(function () { return shelf(k.name, c.movies.filter(function (m) { return m.cat === k.id; }).slice(0, 40).map(mCard)); }); });
    } else {
      var seen = {};
      out.push(shelf('Continue Watching', continueList('episode').filter(function (p) { if (seen[p.seriesId]) return false; seen[p.seriesId] = 1; return true; })
        .map(function (p) { var s = c.series.filter(function (x) { return x.id === p.seriesId; })[0]; return s ? posterCard('series', s, p.position / p.duration, s.name + ' · ' + (p.subtitle || '').split(' · ')[0]) : ''; }).filter(Boolean)));
      out.push(shelf('My List', c.series.filter(function (s) { return isFav('series:' + s.id); }).map(sCard)));
      out.push(shelf('Recently Updated', c.series.slice().sort(function (a, b) { return b.modified - a.modified; }).slice(0, 30).map(sCard)));
      c.serCats.forEach(function (k) { out.push(function () { return shelf(k.name, c.series.filter(function (s) { return s.cat === k.id; }).slice(0, 40).map(sCard)); }); });
    }
    // Long catalogues: the first shelves now, more as the focus goes down (TVs have little memory).
    var html = '', shown = 0;
    for (var i = 0; i < out.length && shown < U.shelves; i++) { var s = typeof out[i] === 'function' ? out[i]() : out[i]; if (s) { html += s; shown++; } }
    if (!html) html = '<div class="center"><p class="sub">Nothing here in this playlist.</p></div>';
    var more = i < out.length ? btn('more', 'more-shelves', 'More categories', 'btn ghost more') : '';
    return '<div class="scroll shelves">' + html + more + '</div>';
  }

  function movieScreen(r) {
    var m = findMovie(r.id) || { id: r.id, name: '', ext: 'mp4' };
    var info = infoCache['vod' + m.id];
    if (info === undefined) {
      infoCache['vod' + m.id] = null;
      api('get_vod_info', { vod_id: m.id }).then(function (x) {
        var i = (x && x.info) || {};
        if (x && x.movie_data && x.movie_data.container_extension) m.ext = x.movie_data.container_extension;
        infoCache['vod' + m.id] = { plot: i.plot || i.description || '', cast: i.cast || i.actors || '', backdrop: firstOf(i.backdrop_path) || i.cover_big || null,
          meta: [String(i.releasedate || i.release_date || i.year || '').slice(0, 4), i.duration, i.genre].filter(Boolean) };
        if (cur().type === 'movie' && cur().id === m.id) render();
      }).catch(function () { infoCache['vod' + m.id] = { plot: '', cast: '', backdrop: null, meta: [] }; });
    }
    info = info || { plot: '', cast: '', backdrop: null, meta: [] };
    var p = progressMap()['movie:' + m.id], resumable = p && !finished(p) && p.position > 10;
    var meta = info.meta.concat(m.rating ? ['★ ' + m.rating.toFixed(1)] : []).map(esc).join('  ·  ');
    return backdrop(info.backdrop || m.poster) + '<div class="detail">' + poster(m.poster, m.name, 'poster big') + '<div class="dtx">' +
      '<h1>' + esc(m.name) + '</h1><div class="sub meta">' + meta + '</div>' + (info.plot ? '<p class="plot">' + esc(info.plot) + '</p>' : '<p class="plot faint">' + (infoCache['vod' + m.id] === null ? 'Loading details…' : '') + '</p>') +
      (info.cast ? '<p class="sub small one">Cast: ' + esc(info.cast) + '</p>' : '') + (resumable ? '<div class="pbar">' + bar(p.position / p.duration) + '</div>' : '') +
      '<div class="btns">' + btn('play', 'play-movie:' + m.id, '▶ ' + (resumable ? 'Resume ' + fmt(p.position) : 'Play')) +
      btn('fav', 'fav:movie:' + m.id, isFav('movie:' + m.id) ? '✓ In My List' : '＋ My List', 'btn ghost') +
      (p ? btn('watched', 'watched:movie:' + m.id, finished(p) ? 'Mark unwatched' : 'Mark watched', 'btn ghost') : '') + '</div></div></div>';
  }
  var backdrop = function (u) { return '<div class="backdrop">' + (u ? '<i style="background-image:' + cssUrl(u) + '"></i>' : '') + '</div>'; };
  var findMovie = function (id) { return U.cat && U.cat.movies.filter(function (x) { return x.id === id; })[0]; };
  var findSeries = function (id) { return U.cat && U.cat.series.filter(function (x) { return x.id === id; })[0]; };

  function seriesInfo(s) {
    var key = 'ser' + s.id;
    if (infoCache[key] !== undefined) return infoCache[key];
    infoCache[key] = null;
    api('get_series_info', { series_id: s.id }).then(function (r) {
      var seasons = {};
      var parse = function (o, k) {
        var i = o.info || {};
        return { id: str(o.id), num: num(o.episode_num) || 0, season: num(o.season) || k || 1, title: String(o.title || '').trim(), plot: i.plot || '',
          image: i.movie_image || i.cover_big || null, duration: i.duration || (i.duration_secs ? fmt(i.duration_secs) : ''), ext: o.container_extension || 'mp4' };
      };
      var eps = r && r.episodes;
      if (Array.isArray(eps)) eps.forEach(function (l) { (Array.isArray(l) ? l : []).forEach(function (o) { var e = parse(o); (seasons[e.season] = seasons[e.season] || []).push(e); }); });
      else if (eps && typeof eps === 'object') Object.keys(eps).forEach(function (k) { (Array.isArray(eps[k]) ? eps[k] : []).forEach(function (o) { var e = parse(o, num(k)); (seasons[e.season] = seasons[e.season] || []).push(e); }); });
      var keys = Object.keys(seasons).map(Number).sort(function (a, b) { return a - b; });
      keys.forEach(function (k) { seasons[k].sort(function (a, b) { return a.num - b.num; }); });
      var all = [];
      keys.forEach(function (k) { all = all.concat(seasons[k]); });
      var i = (r && r.info) || {};
      infoCache[key] = { seasons: seasons, keys: keys, all: all, plot: i.plot || s.plot || '', backdrop: firstOf(i.backdrop_path) || s.backdrop || s.cover, genre: i.genre || s.genre || '' };
      var c = cur(); if (c.type === 'show' && c.id === s.id) { if (c.season == null) c.season = resumeTarget(s, infoCache[key]).season; render(); }
    }).catch(function (e) { infoCache[key] = { error: e.message || String(e) }; render(); });
    return null;
  }
  function resumeTarget(s, info) {
    var pm = progressMap(), last = null;
    info.all.forEach(function (e) { var p = pm['ep:' + e.id]; if (p && (!last || p.updatedAt > pm['ep:' + last.id].updatedAt)) last = e; });
    if (!last) return { ep: info.all[0], label: 'Play', season: info.all[0] ? info.all[0].season : null };
    var i = info.all.indexOf(last);
    if (!finished(pm['ep:' + last.id])) return { ep: last, label: 'Resume S' + last.season + ' E' + last.num, season: last.season };
    if (info.all[i + 1]) return { ep: info.all[i + 1], label: 'Play next: S' + info.all[i + 1].season + ' E' + info.all[i + 1].num, season: info.all[i + 1].season };
    return { ep: info.all[0], label: 'Play from the start', season: info.all[0].season };
  }
  function seriesScreen(r) {
    var s = findSeries(r.id);
    if (!s) return '';
    var info = seriesInfo(s), pm = progressMap();
    var head = '<div class="detail small-poster">' + poster(s.cover, s.name, 'poster mid') + '<div class="dtx"><h1>' + esc(s.name) + '</h1>' +
      '<div class="sub meta">' + [String(s.year || '').slice(0, 4), info && !info.error ? info.genre : s.genre, info && info.keys ? info.keys.length + ' season' + (info.keys.length === 1 ? '' : 's') : '', s.rating ? '★ ' + s.rating.toFixed(1) : '']
        .filter(Boolean).map(esc).join('  ·  ') + '</div><p class="plot">' + esc(info && info.plot || s.plot) + '</p>';
    if (!info) return backdrop(s.backdrop || s.cover) + '<div class="scroll page">' + head + '<div class="btns">' + btn('fav', 'fav:series:' + s.id, isFav('series:' + s.id) ? '✓ In My List' : '＋ My List', 'btn ghost') + '</div></div></div><div class="center"><div class="spinner"></div></div></div>';
    if (info.error) return '<div class="scroll page">' + head + '</div></div><p class="sub">' + esc(info.error) + '</p></div>';
    if (!info.all.length) return '<div class="scroll page">' + head + '<p class="sub">No episodes yet.</p></div></div></div>';
    var t = resumeTarget(s, info);
    if (r.season == null) r.season = t.season;
    var eps = info.seasons[r.season] || [];
    var watched = eps.filter(function (e) { return finished(pm['ep:' + e.id]); }).length;
    return backdrop(info.backdrop) + '<div class="scroll page">' + head + '<div class="btns">' + btn('play', 'play-ep:' + t.ep.id, '▶ ' + esc(t.label)) +
      btn('fav', 'fav:series:' + s.id, isFav('series:' + s.id) ? '✓ In My List' : '＋ My List', 'btn ghost') + '</div></div></div>' +
      '<div class="seasons">' + info.keys.map(function (k) { return btn('season' + k, 'season:' + k, 'Season ' + k, 'chip' + (k === r.season ? ' on' : '')); }).join('') + '</div>' +
      '<p class="sub small">' + plural(eps.length, 'episode') + ' · ' + watched + ' watched</p><div class="eps">' +
      eps.map(function (e) {
        var p = pm['ep:' + e.id];
        return '<div class="eprow">' + btn('ep' + e.id, 'play-ep:' + e.id, poster(e.image || s.cover, 'E' + e.num, 'thumb') + (p && !finished(p) ? bar(p.position / Math.max(1, p.duration)) : '') +
          '<div class="eptx"><div class="eptt">' + e.num + '. ' + esc(e.title || 'Episode ' + e.num) + (finished(p) ? ' <span class="pill">✓ WATCHED</span>' : '') + '</div>' +
          (e.duration ? '<div class="faint small">' + esc(e.duration) + '</div>' : '') + (e.plot ? '<div class="sub small two">' + esc(e.plot) + '</div>' : '') + '</div>', 'f-ep') +
          btn('w' + e.id, 'watched:ep:' + e.id, finished(p) ? '↺' : '✓', 'round', 'aria-label="Watched"') + '</div>';
      }).join('') + '</div></div>';
  }

  function favoritesScreen(c) {
    var live = c.live.filter(function (ch) { return isFav('live:' + ch.id); });
    var movies = c.movies.filter(function (m) { return isFav('movie:' + m.id); });
    var series = c.series.filter(function (s) { return isFav('series:' + s.id); });
    if (!live.length && !movies.length && !series.length) return '<div class="center"><div class="big">♡</div><h2>Nothing here yet</h2><p class="sub">Add movies and series with My List, and press ♡ beside a channel to favorite it.</p></div>';
    U.favLive = live;
    return '<div class="scroll shelves">' + shelf('Channels', live.map(function (ch, i) {
      return '<div class="card wcard">' + btn('fc' + ch.id, 'play-fav:' + i, '<div class="logo big">' + (ch.logo ? '<img src="' + esc(ch.logo) + '" alt="" onerror="this.remove()">' : '') + '<b>' + esc(initials(ch.name)) + '</b></div>', 'f-card wide') + '<div class="cap">' + esc(ch.name) + '</div></div>';
    })) + shelf('Movies', movies.map(function (m) { return posterCard('movie', m); })) + shelf('Series', series.map(function (s) { return posterCard('series', s); })) + '</div>';
  }

  function rank(list, q) {
    var hits = list.filter(function (x) { return x.name.toLowerCase().indexOf(q) >= 0; });
    return hits.filter(function (x) { return x.name.toLowerCase().indexOf(q) === 0; }).concat(hits.filter(function (x) { return x.name.toLowerCase().indexOf(q) !== 0; }));
  }
  function searchScreen(c) {
    var q = U.query.trim().toLowerCase(), res = '';
    if (q.length < 2) res = '<div class="center"><p class="sub">Search movies, series and channels</p></div>';
    else {
      var movies = rank(c.movies, q).slice(0, 40), series = rank(c.series, q).slice(0, 40), live = rank(c.live, q).slice(0, 40);
      U.searchLive = live;
      res = shelf('Channels', live.map(function (ch, i) { return '<div class="card wcard">' + btn('sc' + ch.id, 'play-search:' + i, '<div class="logo big">' + (ch.logo ? '<img src="' + esc(ch.logo) + '" alt="" onerror="this.remove()">' : '') + '<b>' + esc(initials(ch.name)) + '</b></div>', 'f-card wide') + '<div class="cap">' + esc(ch.name) + '</div></div>'; })) +
        shelf('Movies', movies.map(function (m) { return posterCard('movie', m); })) + shelf('Series', series.map(function (s) { return posterCard('series', s); }));
      if (!movies.length && !series.length && !live.length) res = '<div class="center"><p class="sub">No results for “' + esc(U.query) + '”</p></div>';
    }
    return '<div class="search"><input id="q" class="f input" data-k="q" type="search" readonly placeholder="Movies, series, channels" value="' + esc(U.query) + '"></div><div class="scroll shelves">' + res + '</div>';
  }

  function settingsScreen() {
    var c = U.cat;
    return '<div class="scroll page settings"><h2>Playlists</h2>' + D.playlists.map(function (p) {
      var host = p.server.replace(/^https?:\/\//, '').split('/')[0];
      return '<div class="setrow">' + btn('pl' + p.id, 'select:' + p.id, '<div><div>' + esc(p.name) + '</div><div class="sub small">' + esc(host) + ' · ' + esc(p.username) +
        (p.counts ? ' · ' + plural(p.counts.live, 'channel') + ', ' + plural(p.counts.movies, 'movie') + ', ' + plural(p.counts.series, 'series', 'series') : '') + '</div></div>' + (p.id === D.activeId ? '<span class="check">✓</span>' : ''), 'item') +
        btn('rm' + p.id, 'remove:' + p.id, 'Remove', 'btn ghost small-btn') + '</div>';
    }).join('') + '<div class="setrow">' + btn('add', 'add', '＋ Add Xtream playlist', 'item') + '</div>' +
      (D.playlists.filter(function (p) { return p.server === DEMO.server; }).length ? '' : '<div class="setrow">' + btn('demo', 'demo', '＋ Add the demo playlist', 'item') + '</div>') +
      '<h2>Library</h2><div class="setrow">' + btn('refresh', 'refresh', '↻ Refresh library', 'item') + '</div>' +
      (c ? '<p class="sub small">' + plural(c.live.length, 'channel') + ' · ' + plural(c.movies.length, 'movie') + ' · ' + plural(c.series.length, 'series', 'series') + '</p>' : '') +
      (active() ? '<div class="setrow">' + btn('adult', 'adult', '<span>Hide adult categories</span><span class="check">' + (active().hideAdult !== false ? 'On' : 'Off') + '</span>', 'item') + '</div>' : '') +
      '<h2>About</h2><p>MK IPTV ' + esc(VERSION) + ' for Samsung TV</p><p class="sub small">MK IPTV plays your own IPTV service; it does not provide any channels or content. Playlists, favorites and progress stay on this TV.</p></div>';
  }

  function addScreen() {
    var f = U.form, field = function (k, label, ph, type) {
      return '<label class="lbl">' + esc(label) + '</label><input class="f input" data-k="in-' + k + '" data-field="' + k + '" type="' + (type || 'text') + '" readonly autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(ph) + '" value="' + esc(f[k]) + '">';
    };
    return '<div class="scroll page form"><h1>Add playlist</h1><p class="sub">Xtream Codes: the details your IPTV provider sent you. OK on a field opens the TV keyboard.</p>' +
      field('name', 'Name (optional)', 'My IPTV') + field('server', 'Server URL', 'http://example.com:8080', 'url') + field('username', 'Username', 'username') + field('password', 'Password', 'password', 'password') +
      (U.formError ? '<p class="err">' + esc(U.formError) + '</p>' : '') +
      '<div class="btns">' + btn('save', 'save', U.busy ? 'Signing in…' : '✓ Add playlist', 'btn', U.busy ? 'disabled' : '') + btn('cancel', 'cancel', 'Cancel', 'btn ghost') + '</div></div>';
  }

  function exitPopup() {
    return '<div class="exit"><div class="exit-box"><img src="icon.png" alt=""><h2>Exit MK IPTV?</h2><div class="btns">' +
      btn('exit-yes', 'exit', 'Exit') + btn('exit-no', 'stay', 'Stay', 'btn ghost') + '</div></div></div>';
  }

  function render(want) {
    var r = cur(), body;
    if (!active() && r.type !== 'add') body = welcome();
    else if (r.type === 'add') body = addScreen();
    else if (r.type === 'movie') body = movieScreen(r);
    else if (r.type === 'show') body = seriesScreen(r);
    else if (r.type === 'settings') body = settingsScreen();
    else body = gate(function (c) {
      if (r.type === 'live') return liveScreen(c);
      if (r.type === 'movies') return browseScreen(c, true);
      if (r.type === 'series') return browseScreen(c, false);
      if (r.type === 'favorites') return favoritesScreen(c);
      if (r.type === 'search') return searchScreen(c);
      return '';
    });
    var keep = {};
    $$('.scroll', app).forEach(function (el, i) { keep[i] = el.scrollTop; });
    var rowsKeep = $$('.row', app).map(function (el) { return el.scrollLeft; });
    var top = active() && !U.stack.length;
    app.innerHTML = '<div class="ambient"><i></i><i></i><i></i></div>' + (top ? tabBar() : '') + '<main class="' + (top ? 'with-tabs ' : '') + r.type + '">' + body + '</main>' +
      (U.exitAsk ? exitPopup() : '') + '<div id="toast" class="toast hidden"></div>';
    if (want !== false) {
      $$('.scroll', app).forEach(function (el, i) { if (keep[i] != null && want !== 'reset') el.scrollTop = keep[i]; });
      $$('.row', app).forEach(function (el, i) { if (rowsKeep[i] != null) el.scrollLeft = rowsKeep[i]; });
    }
    var k = U.exitAsk ? 'exit-no' : typeof want === 'string' ? want : focusMemory[screenId(r)];
    var el = k && app.querySelector('[data-k="' + k + '"]');
    if (!el || el.disabled) el = (r.type === 'live' && app.querySelector('#channels .f')) || app.querySelector('main .f:not([disabled])') || app.querySelector('.f');
    if (el && !P.open) focusEl(el);
    $$('.img', app).forEach(lazyImage);
  }
  // Posters load when they come near the screen, and a broken one leaves the generated cover.
  function lazyImage(el) {
    var m = /url\('([^']*)'\)/.exec(el.style.backgroundImage || '');
    if (!m) return;
    var im = new Image();
    im.onerror = function () { el.style.backgroundImage = 'none'; };
    im.src = m[1].replace(/%27/g, "'").replace(/%29/g, ')');
  }

  var toastT = 0;
  function toast(msg) { var t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add('hidden'); }, 2600); }

  // ───────────── actions ─────────────
  function act(a) {
    var i = a.indexOf(':'), name = i < 0 ? a : a.slice(0, i), arg = i < 0 ? '' : a.slice(i + 1), r = cur();
    switch (name) {
      case 'tab': setTab(arg); break;
      case 'retry': loadCatalog(true); break;
      case 'exit': if (window.TV_EXIT) window.TV_EXIT(); else window.close(); break;
      case 'stay': U.exitAsk = false; render(); break;
      case 'lcat': U.liveCat = arg; U.liveShown = 150; render('lc-' + arg); var first = $('#channels .f'); if (first) { $('#channels').scrollTop = 0; } break;
      case 'play-live': playLive(channels(U.cat), +arg); break;
      case 'play-fav': playLive(U.favLive, +arg); break;
      case 'play-search': playLive(U.searchLive, +arg); break;
      case 'fav': toggleFav(arg); render(document.activeElement && document.activeElement.dataset.k); break;
      case 'movie': push({ type: 'movie', id: +arg }); break;
      case 'series': push({ type: 'show', id: +arg, season: null }); break;
      case 'season': r.season = +arg; render('season' + arg); break;
      case 'play-movie': playMovie(findMovie(+arg)); break;
      case 'play-ep': playEpisode(findSeries(r.id), arg); break;
      case 'watched': markWatched(arg); break;
      case 'more-shelves': U.shelves += 10; render('more'); move('down'); break;
      case 'add': U.form = { name: '', server: '', username: '', password: '' }; U.formError = null; push({ type: 'add' }); break;
      case 'demo': addPlaylist(DEMO.name, DEMO.server, DEMO.username, DEMO.password, true); break;
      case 'cancel': U.stack.pop(); render(); break;
      case 'save': $$('input[data-field]').forEach(function (el) { U.form[el.dataset.field] = el.value; }); addPlaylist(U.form.name, U.form.server, U.form.username, U.form.password); break;
      case 'select': if (D.activeId !== arg) { D.activeId = arg; save(); U.cat = null; epgCache = {}; infoCache = {}; U.liveCat = 'all'; loadCatalog(true); } toast('Playing from ' + active().name); break;
      case 'remove': removePlaylist(arg); break;
      case 'refresh': loadCatalog(true).then(function () { if (!U.error) toast('Library refreshed'); }); break;
      case 'adult': var p = active(); p.hideAdult = p.hideAdult === false; save(); loadCatalog(true); break;
    }
  }
  function markWatched(arg) {
    var j = arg.indexOf(':'), kind = arg.slice(0, j), id = arg.slice(j + 1), pm = progressMap(), key = (kind === 'movie' ? 'movie:' : 'ep:') + id;
    var p = pm[key];
    if (finished(p)) delete pm[key];
    else if (kind === 'movie') { var m = findMovie(+id); pm[key] = { key: key, kind: 'movie', itemId: +id, title: m ? m.name : '', image: m ? m.poster : null, position: 1, duration: 1, updatedAt: Date.now() }; }
    else {
      var s = findSeries(cur().id), info = s && infoCache['ser' + s.id], e = info && info.all.filter(function (x) { return x.id === id; })[0];
      pm[key] = { key: key, kind: 'episode', itemId: id, seriesId: s ? s.id : null, title: s ? s.name : '', subtitle: e ? 'S' + e.season + ' · E' + e.num : '', image: e && e.image || (s && s.cover), position: 1, duration: 1, updatedAt: Date.now() };
    }
    save(); render(document.activeElement && document.activeElement.dataset.k);
  }
  function addPlaylist(name, server, username, password, demo) {
    server = normalizeServer(server); username = String(username || '').trim(); password = String(password || '');
    if (!server || !username || !password) { U.formError = 'Fill in the server URL, the username and the password.'; render('save'); return; }
    var dup = D.playlists.filter(function (p) { return p.server === server && p.username === username; })[0];
    if (dup) { D.activeId = dup.id; save(); U.stack = []; U.tab = 'live'; U.cat = null; loadCatalog(true); return; }
    U.busy = true; U.formError = null; if (!demo) render('save');
    xtream({ server: server, username: username, password: password }, null).then(function (auth) {
      var ui = auth && auth.user_info;
      if (!ui) throw new Error('This is not an Xtream Codes server. Check the server address.');
      if (Number(ui.auth) !== 1) throw new Error('Wrong username or password.');
      var host = server.replace(/^https?:\/\//, '').split(/[/:]/)[0];
      var p = { id: uid(), name: String(name || '').trim() || host, server: server, username: username, password: password, hideAdult: true };
      D.playlists.push(p); D.activeId = p.id; save();
      U.busy = false; U.stack = []; U.tab = 'live'; U.cat = null; epgCache = {}; infoCache = {};
      loadCatalog(true);
    }).catch(function (e) {
      U.busy = false; U.formError = e.message || String(e);
      if (demo) { toast(U.formError); render('demo'); } else render('save');
    });
  }
  function removePlaylist(id) {
    D.playlists = D.playlists.filter(function (p) { return p.id !== id; });
    delete D.favorites[id]; delete D.progress[id];
    if (D.activeId === id) { D.activeId = D.playlists.length ? D.playlists[0].id : null; U.cat = null; epgCache = {}; infoCache = {}; }
    save();
    if (active() && !U.cat) loadCatalog(true); else { U.stack = []; render(); }
  }

  // ───────────── player ─────────────
  // One player screen for both engines: Samsung's AVPlay on the TV, <video> in a browser.
  var P = { open: false, item: null, list: null, index: 0, live: false, pos: 0, dur: 0, paused: false, idleT: 0, saveT: 0, tries: [], failed: null, started: false };
  var playerEl = document.getElementById('player');
  var AV = window.webapis && window.webapis.avplay ? window.webapis.avplay : null;
  var video = null;
  var engine = AV ? {
    open: function (url, start) {
      try { AV.stop(); AV.close(); } catch (e) { /* nothing open */ }
      AV.open(url);
      AV.setDisplayRect(0, 0, 1920, 1080);
      try { AV.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) { /* older models */ }
      AV.setListener({
        onbufferingstart: function () { setMsg('Buffering…'); },
        onbufferingcomplete: function () { setMsg(null); },
        oncurrentplaytime: function (ms) { P.pos = ms / 1000; tick(); },
        onstreamcompleted: function () { ended(); },
        onerror: function () { failed(); },
      });
      AV.prepareAsync(function () {
        P.dur = (AV.getDuration() || 0) / 1000;
        if (start > 5 && !P.live) { try { AV.seekTo(Math.floor(start * 1000)); } catch (e) { /* not seekable */ } }
        AV.play(); P.started = true; setMsg(null); drawControls();
      }, function () { failed(); });
    },
    play: function () { try { AV.play(); } catch (e) { /* not ready */ } },
    pause: function () { try { AV.pause(); } catch (e) { /* not ready */ } },
    seek: function (s) { try { AV.seekTo(Math.max(0, Math.floor(s * 1000))); } catch (e) { /* not seekable */ } },
    close: function () { try { AV.stop(); AV.close(); } catch (e) { /* closed */ } },
    suspend: function () { try { AV.suspend(); } catch (e) { /* state */ } },
    restore: function () { try { AV.restore(); } catch (e) { /* state */ } },
  } : {
    open: function (url, start) {
      if (!video) {
        video = document.createElement('video');
        video.id = 'video';
        playerEl.insertBefore(video, playerEl.firstChild);
        video.addEventListener('timeupdate', function () { P.pos = video.currentTime; P.dur = isFinite(video.duration) ? video.duration : 0; tick(); });
        video.addEventListener('waiting', function () { setMsg('Buffering…'); });
        video.addEventListener('playing', function () { setMsg(null); P.started = true; drawControls(); });
        video.addEventListener('ended', function () { ended(); });
        video.addEventListener('error', function () { failed(); });
      }
      video.src = url;
      if (start > 5 && !P.live) video.addEventListener('loadedmetadata', function () { video.currentTime = start; }, { once: true });
      var pr = video.play(); if (pr && pr.catch) pr.catch(function () { /* autoplay or format: the error event explains */ });
    },
    play: function () { var pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); },
    pause: function () { video.pause(); },
    seek: function (s) { video.currentTime = Math.max(0, s); },
    close: function () { if (video) { video.pause(); video.removeAttribute('src'); try { video.load(); } catch (e) { /* nothing */ } } },
    suspend: function () { if (video) video.pause(); },
    restore: function () {},
  };
  window.MKIPTV_PLAYER = P;   // tests read the player state

  function urlsFor(item) {
    // Live: HLS first (every provider has it), MPEG-TS if that fails. Films and episodes: their own container.
    if (item.kind === 'live') return [streamUrl('live', item.itemId, 'm3u8'), streamUrl('live', item.itemId, 'ts')];
    return [streamUrl(item.kind === 'movie' ? 'movie' : 'series', item.itemId, item.ext || 'mp4')];
  }
  function openPlayer(list, index) {
    P.list = list; P.index = index; P.open = true;
    playerEl.classList.remove('hidden');
    document.body.classList.add('playing');
    start();
  }
  function start() {
    var it = P.list[P.index];
    P.item = it; P.live = it.kind === 'live'; P.pos = 0; P.dur = 0; P.paused = false; P.started = false; P.failed = null; P.tries = urlsFor(it);
    var pr = progressMap()[it.key], from = !P.live && pr && !finished(pr) ? pr.position : 0;
    setMsg('Loading…');
    drawControls(); wake();
    engine.open(P.tries.shift(), from);
    if (P.live) { U.liveCurrent = it.itemId; }
  }
  function failed() {
    if (!P.open) return;
    if (P.tries.length) { engine.open(P.tries.shift(), 0); return; }
    P.failed = "This stream can't be played right now. The provider may be offline, or the format isn't supported.";
    setMsg(P.failed); drawControls(); wake(true);
  }
  function ended() {
    saveProgress(true);
    var next = !P.live && P.item.kind === 'episode' && P.list[P.index + 1];
    if (next) { P.index++; start(); toast('Next episode'); } else closePlayer();
  }
  function closePlayer() {
    saveProgress(true);
    engine.close();
    P.open = false;
    playerEl.classList.add('hidden');
    document.body.classList.remove('playing');
    render(false);
    var a = document.activeElement && document.activeElement.dataset.k;
    if (!a) render();
  }
  function saveProgress(force) {
    if (!P.item || P.live || !P.dur || P.pos < 1) return;
    var now = Date.now();
    if (!force && now - P.saveT < 5000) return;
    P.saveT = now;
    var it = P.item, pm = progressMap();
    pm[it.key] = { key: it.key, kind: it.kind, itemId: it.itemId, seriesId: it.seriesId || null, title: it.title, subtitle: it.subtitle || '', image: it.image || null, ext: it.ext,
      position: P.pos, duration: P.dur, updatedAt: now };
    save();
  }
  function setMsg(m) { var el = $('#pMsg'); el.textContent = m || ''; el.classList.toggle('hidden', !m); }
  function tick() {
    if (!P.open) return;
    var cur = $('#pCur'), dur = $('#pDur'), fill = $('#pFill');
    if (cur) cur.textContent = fmt(P.pos);
    if (dur) dur.textContent = fmt(P.dur);
    if (fill && P.dur) fill.style.width = Math.min(100, P.pos / P.dur * 100) + '%';
    saveProgress(false);
  }
  function drawControls() {
    var it = P.item, hasNext = !P.live && it.kind === 'episode' && P.list[P.index + 1];
    var k = document.activeElement && playerEl.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    $('#pTitle').textContent = it.title;
    $('#pSub').textContent = it.subtitle || '';
    $('#pLive').classList.toggle('hidden', !P.live);
    $('#pControls').innerHTML = P.live
      ? btn('p-prev', 'p:prev', '▲', 'round') + btn('p-play', 'p:play', P.paused ? '▶' : '❚❚', 'round big') + btn('p-next', 'p:next', '▼', 'round') +
        '<span class="hint">▲ ▼ or CH +/−: change channel · ' + (P.index + 1) + ' / ' + P.list.length + '</span>'
      : btn('p-rew', 'p:rew', '↺ 10', 'round') + btn('p-play', 'p:play', P.paused ? '▶' : '❚❚', 'round big') + btn('p-fwd', 'p:fwd', '10 ↻', 'round') +
        '<span class="time" id="pCur">' + fmt(P.pos) + '</span>' + btn('p-seek', 'p:none', '<i id="pFill" style="width:' + (P.dur ? Math.min(100, P.pos / P.dur * 100) : 0) + '%"></i>', 'seek') +
        '<span class="time" id="pDur">' + fmt(P.dur) + '</span>' + (hasNext ? btn('p-nextep', 'p:nextep', 'Next episode ▶▶', 'btn') : '');
    var el = (k && $('[data-k="' + k + '"]', playerEl)) || $('[data-k="p-play"]', playerEl);
    if (el && P.open && !U.exitAsk) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  }
  function wake(stay) {
    playerEl.classList.remove('idle');
    clearTimeout(P.idleT);
    if (!stay) P.idleT = setTimeout(function () { if (!P.paused && !P.failed) playerEl.classList.add('idle'); }, 4000);
  }
  function togglePlay() { if (P.paused) { engine.play(); P.paused = false; } else { engine.pause(); P.paused = true; saveProgress(true); } drawControls(); wake(P.paused); }
  function seekBy(s) { if (P.live || !P.started) return; P.pos = Math.max(0, Math.min(P.dur || Infinity, P.pos + s)); engine.seek(P.pos); tick(); }
  function zap(d) { if (!P.live || P.list.length < 2) return; saveProgress(true); P.index = (P.index + d + P.list.length) % P.list.length; start(); }
  function playerAct(a) {
    if (a === 'p:play') togglePlay();
    else if (a === 'p:rew') seekBy(-10);
    else if (a === 'p:fwd') seekBy(10);
    else if (a === 'p:prev') zap(-1);
    else if (a === 'p:next') zap(1);
    else if (a === 'p:nextep') { saveProgress(true); P.index++; start(); }
  }
  function playerKey(e) {
    var k = e.keyCode, idle = playerEl.classList.contains('idle'), a = document.activeElement;
    e.preventDefault();
    if (k === KEY.PLAY) { if (P.paused) togglePlay(); wake(); return; }
    if (k === KEY.PAUSE) { if (!P.paused) togglePlay(); wake(true); return; }
    if (k === KEY.PLAYPAUSE) { togglePlay(); return; }
    if (k === KEY.STOP) { closePlayer(); return; }
    if (k === KEY.FF) { seekBy(30); wake(); return; }
    if (k === KEY.RW) { seekBy(-30); wake(); return; }
    if (k === KEY.CH_UP || k === KEY.PAGE_UP) { zap(-1); return; }
    if (k === KEY.CH_DOWN || k === KEY.PAGE_DOWN) { zap(1); return; }
    if (idle) {
      // Controls hidden: left/right seek a film, up/down change the channel, OK shows the controls.
      if (!P.live && (k === KEY.LEFT || k === KEY.RIGHT)) { seekBy(k === KEY.LEFT ? -10 : 10); wake(); return; }
      if (P.live && (k === KEY.UP || k === KEY.DOWN)) { zap(k === KEY.UP ? -1 : 1); return; }
      wake(); drawControls(); return;
    }
    wake();
    if (a && a.dataset.k === 'p-seek' && (k === KEY.LEFT || k === KEY.RIGHT)) { seekBy(k === KEY.LEFT ? -10 : 10); return; }
    var dirs = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
    if (dirs[k]) {
      if (P.live && (k === KEY.UP || k === KEY.DOWN)) { zap(k === KEY.UP ? -1 : 1); return; }
      move(dirs[k]); return;
    }
    if (k === KEY.OK && a && a.dataset.act) playerAct(a.dataset.act);
  }
  playerEl.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('.f');
    wake();
    if (el && el.dataset.act) { e.stopPropagation(); playerAct(el.dataset.act); }
  });
  playerEl.addEventListener('mousemove', function () { wake(); });

  function liveItem(ch) {
    var cat = U.cat && U.cat.liveCats.filter(function (k) { return k.id === ch.cat; })[0];
    return { key: 'live:' + ch.id, kind: 'live', itemId: ch.id, title: ch.name, subtitle: cat ? cat.name : 'Live TV', image: ch.logo };
  }
  function playLive(list, i) { if (!list || !list[i]) return; remember(); openPlayer(list.map(liveItem), i); }
  function playMovie(m) {
    if (!m) return;
    remember();
    openPlayer([{ key: 'movie:' + m.id, kind: 'movie', itemId: m.id, title: m.name, subtitle: 'Movie', image: m.poster, ext: m.ext }], 0);
  }
  function playEpisode(s, epId) {
    var info = s && infoCache['ser' + s.id];
    if (!info || !info.all) return;
    var items = info.all.map(function (e) {
      return { key: 'ep:' + e.id, kind: 'episode', itemId: e.id, seriesId: s.id, title: s.name, subtitle: 'S' + e.season + ' · E' + e.num + (e.title ? ' · ' + e.title : ''), image: e.image || s.cover, ext: e.ext };
    });
    var i = 0;
    items.forEach(function (it, j) { if (it.itemId === String(epId)) i = j; });
    remember();
    openPlayer(items, i);
  }

  // The app goes to the background (Home, Source, another app) and comes back: the video stops and resumes.
  document.addEventListener('visibilitychange', function () {
    if (!P.open) return;
    if (document.hidden) { saveProgress(true); if (!P.paused) { engine.pause(); P.hiddenPause = true; } engine.suspend(); }
    else { engine.restore(); if (P.hiddenPause) { engine.play(); P.hiddenPause = false; } drawControls(); wake(); }
  });

  // ───────────── start ─────────────
  // Screenshots and tests: ?screen=welcome|live|movies|series|movie|episodes|favorites|search|settings|add|player|exit
  var params = new URLSearchParams(location.search);
  var CI = params.get('screen');
  if (CI) {
    if (CI === 'welcome') { D.playlists = []; D.activeId = null; }
    if (CI === 'add') U.stack = [{ type: 'add' }];
    if (CI === 'settings') U.tab = 'settings';
  }
  if (active()) loadCatalog().then(function () {
    if (!CI || !U.cat) return;
    var c = U.cat;
    if (CI === 'movies' || CI === 'series' || CI === 'favorites' || CI === 'search') {
      if (CI === 'favorites') { if (c.live[0]) favs().push('live:' + c.live[0].id); if (c.movies[0]) favs().push('movie:' + c.movies[0].id); if (c.series[0]) favs().push('series:' + c.series[0].id); }
      if (CI === 'search') U.query = params.get('q') || 'earth';
      setTab(CI);
    }
    if (CI === 'movie' && c.movies[0]) { U.tab = 'movies'; push({ type: 'movie', id: c.movies[0].id }); }
    if (CI === 'episodes' && c.series[0]) { U.tab = 'series'; push({ type: 'show', id: c.series[0].id, season: null }); }
    if (CI === 'player' && c.live[0]) playLive(c.live, 0);
    if (CI === 'exit') { U.exitAsk = true; render(); }
  });
  else render();
})();
