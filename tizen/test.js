// Drives the Samsung TV app (dist/, node build.js) with the remote's keys in Chromium. The demo server
// (tools/demo-server/worker.js) answers in-process and webapis.avplay is a stand-in that records what the app asks
// the TV's player to do, so it runs offline. node test.js
const path = require("path"), fs = require("fs"), os = require("os");
const { pathToFileURL } = require("url");
const { chromium } = require(require.resolve("playwright", { paths: [__dirname, path.join(__dirname, "..", "windows")] }));
const URL0 = "file://" + path.join(__dirname, "dist", "index.html");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failed++; };
// Seller Office rejects a package whose <widget version> is not [0-255].[0-255].[0-65535].
{ const cfg = require("fs").readFileSync(require("path").join(__dirname, "dist", "config.xml"), "utf8"), v = (cfg.match(/<widget[^>]*\sversion="([^"]*)"/) || [])[1];
  ok(!cfg.includes("@VERSION@") && /^\d{1,3}\.\d{1,3}\.\d{1,5}$/.test(v || ""), "config.xml version is filled in: " + v); }

(async () => {
  const tmp = path.join(os.tmpdir(), "mkiptv-demo-worker.mjs");
  fs.copyFileSync(path.join(__dirname, "..", "tools", "demo-server", "worker.js"), tmp);
  const worker = (await import(pathToFileURL(tmp).href)).default;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/mk-iptv-demo\.mk-uz02\.workers\.dev/, async r => {
    const res = await worker.fetch(new Request(r.request().url()));
    r.fulfill({ status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json", "access-control-allow-origin": "*" }, body: await res.text() });
  });
  await page.route(/^https?:\/\/(?!mk-iptv-demo)/, r => r.abort());
  await page.addInitScript(() => {
    window.__av = { calls: [], listener: null, failNext: 0 };
    const av = window.__av;
    window.webapis = { avplay: {
      open: u => { av.calls.push(["open", u]); av.url = u; },
      setDisplayRect: () => {}, setDisplayMethod: () => {},
      setListener: l => { av.listener = l; },
      prepareAsync: (ok, no) => setTimeout(() => { if (av.failNext > 0) { av.failNext--; av.listener.onerror("PLAYER_ERROR_CONNECTION_FAILED"); } else ok(); }, 30),
      getDuration: () => 600000, play: () => av.calls.push(["play"]), pause: () => av.calls.push(["pause"]),
      seekTo: ms => av.calls.push(["seekTo", ms]), stop: () => av.calls.push(["stop"]), close: () => av.calls.push(["close"]),
      suspend: () => av.calls.push(["suspend"]), restore: () => av.calls.push(["restore"]),
    } };
    window.__exit = 0; window.__reg = [];
    window.tizen = { tvinputdevice: { getSupportedKeys: () => ["MediaPlayPause", "ChannelUp", "ChannelDown"].map(name => ({ name })), registerKey: k => window.__reg.push(k) },
      application: { getCurrentApplication: () => ({ exit: () => { window.__exit++; } }) } };
  });
  const code = async (c, n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(c => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { keyCode: c, bubbles: true })), c); await page.waitForTimeout(90); } };
  const K = { L: 37, U: 38, R: 39, D: 40, OK: 13, BACK: 10009, PP: 10252, CHU: 427, CHD: 428 };
  const focused = () => page.evaluate(() => document.activeElement && document.activeElement.dataset.k);
  const av = () => page.evaluate(() => window.__av);
  const settle = () => page.waitForTimeout(400);

  await page.goto(URL0); await settle();
  ok(await focused() === "add", "first launch: the welcome screen focuses Add Xtream playlist");
  ok((await page.evaluate(() => window.__reg)).length === 3, "remote keys registered with tizen.tvinputdevice");
  await code(K.R); ok(await focused() === "demo", "right reaches Try the demo playlist");
  await code(K.OK); await page.waitForTimeout(900);
  ok(await page.$(".tabs") !== null, "the demo playlist loads: tab bar shown");
  ok(String(await focused()).indexOf("lc-") === 0 || String(await focused()).indexOf("ch") === 0, "Live TV has the focus: " + await focused());
  ok((await page.$$(".f-ch")).length >= 1, "channels listed");
  // Channel: OK plays it with AVPlay, HLS first.
  await page.focus(".f-ch"); await code(K.OK); await page.waitForTimeout(300);
  let a = await av();
  ok(/\/live\/demo\/demo\/1\.m3u8$/.test(a.url), "OK on a channel opens its HLS stream in AVPlay: " + a.url);
  ok(await page.evaluate(() => !document.getElementById("player").classList.contains("hidden") && document.body.classList.contains("playing")), "the player is shown over the video plane");
  await code(K.PP); a = await av(); ok(a.calls.some(c => c[0] === "pause"), "Play/Pause pauses");
  await code(K.PP); a = await av(); ok(a.calls.filter(c => c[0] === "play").length >= 2, "Play/Pause plays again");
  await code(K.BACK); a = await av();
  ok(a.calls.slice(-2).map(c => c[0]).join() === "stop,close" && await page.evaluate(() => document.getElementById("player").classList.contains("hidden")), "Back closes the player (stop, close)");
  ok(String(await focused()).indexOf("ch") === 0, "focus is back on the channel");
  // Favourite a channel with the ♡ button beside it.
  await code(K.R); ok(String(await focused()).indexOf("fv") === 0, "right reaches the channel's ♡: " + await focused() + " " + JSON.stringify(await page.evaluate(() => [document.querySelector(".fav").getBoundingClientRect(), document.activeElement.getBoundingClientRect()])));
  await code(K.OK); ok(await page.evaluate(() => !!document.querySelector(".fav.on")), "♡ adds the channel to Favorites");
  // Failure: HLS fails, MPEG-TS is tried, then a message.
  await page.evaluate(() => { window.__av.failNext = 2; });
  await page.focus(".f-ch"); await code(K.OK); await page.waitForTimeout(400);
  a = await av();
  ok(/1\.ts$/.test(a.url), "when HLS fails the .ts stream is tried");
  ok(/can't be played/.test(await page.evaluate(() => document.getElementById("pMsg").textContent)), "then the player explains it can't play");
  await code(K.BACK);
  // Movies: shelves, detail, play, progress and resume.
  await page.evaluate(() => document.querySelector('[data-k="tab-movies"]').focus()); await code(K.OK); await settle();
  ok((await page.$$("section")).length >= 2, "Movies shows shelves: " + (await page.$$eval("section h2", l => l.map(x => x.textContent).join(", "))));
  await page.focus(".f-card"); await code(K.OK); await settle();
  ok(await page.$(".detail h1") !== null, "OK on a poster opens the movie");
  ok(await focused() === "play", "the movie page focuses Play");
  await code(K.OK); await page.waitForTimeout(200);
  a = await av(); ok(/\/movie\/demo\/demo\/\d+\.mp4$/.test(a.url), "Play opens the film: " + a.url);
  await page.evaluate(() => window.__av.listener.oncurrentplaytime(125000)); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getElementById("pCur").textContent) === "2:05", "the time follows AVPlay");
  await page.evaluate(() => document.querySelector("#player").classList.add("idle"));
  await code(K.R); a = await av(); ok(a.calls.some(c => c[0] === "seekTo" && c[1] === 135000), "right (controls hidden) skips 10 s");
  await code(K.BACK); await settle();
  ok(/Resume/.test(await page.evaluate(() => document.querySelector('[data-k="play"]').textContent)), "back on the movie page: Resume");
  await code(K.OK); await page.waitForTimeout(200); a = await av();
  ok(a.calls.some(c => c[0] === "seekTo" && c[1] >= 134000), "Resume starts where it stopped");
  await code(K.BACK); await code(K.BACK); await settle();
  ok(await page.$(".shelves") !== null && /Continue Watching/.test(await page.evaluate(() => document.body.innerText)), "Movies shows Continue Watching");
  // Series: seasons, episodes, next episode at the end.
  await page.evaluate(() => document.querySelector('[data-k="tab-series"]').focus()); await code(K.OK); await settle();
  await page.focus(".f-card"); await code(K.OK); await page.waitForTimeout(600);
  ok((await page.$$(".f-ep")).length >= 2, "the series page lists episodes");
  await page.focus(".f-ep"); await code(K.OK); await page.waitForTimeout(200);
  a = await av(); const first = a.url;
  ok(/\/series\/demo\/demo\/.+\.mp4$/.test(first), "OK plays the episode: " + first);
  ok(await page.$('[data-k="p-nextep"]') !== null, "the player offers Next episode");
  await page.evaluate(() => window.__av.listener.onstreamcompleted()); await page.waitForTimeout(300);
  a = await av(); ok(a.url !== first && /\/series\//.test(a.url), "at the end the next episode starts");
  await code(K.BACK); await settle();
  // Favorites and Search.
  await code(K.BACK); await settle();
  await page.evaluate(() => document.querySelector('[data-k="tab-favorites"]').focus()); await code(K.OK); await settle();
  ok(/Channels/.test(await page.evaluate(() => document.body.innerText)), "Favorites shows the favourite channel");
  await page.evaluate(() => document.querySelector('[data-k="tab-search"]').focus()); await code(K.OK); await settle();
  await page.evaluate(() => { const q = document.getElementById("q"); q.focus(); q.value = "earth"; });
  await code(65376); await settle();
  ok(/Movies/.test(await page.evaluate(() => (document.querySelector(".shelves") || {}).innerText || "")), "search finds the films with “earth”");
  // Live TV again: Channel Up/Down in the player.
  await page.evaluate(() => document.querySelector('[data-k="tab-live"]').focus()); await code(K.OK); await settle();
  // Exit: Back to the tab bar, then the popup; Exit closes the app through tizen.application.
  await page.focus(".f-ch"); await code(K.BACK);
  ok(String(await focused()).indexOf("tab-") === 0, "Back from the list goes up to the tab bar");
  await code(K.BACK); ok(await focused() === "exit-no", "Back on the tab bar asks before leaving (Stay focused)");
  await code(K.L); ok(await focused() === "exit-yes", "left reaches Exit");
  await code(K.OK); ok(await page.evaluate(() => window.__exit) === 1, "Exit closes the app through tizen.application");
  // Settings: playlists kept on the TV.
  await page.goto(URL0); await settle();
  ok(await page.$(".tabs") !== null, "the playlist is remembered after a restart");
  await page.evaluate(() => document.querySelector('[data-k="tab-settings"]').focus()); await code(K.OK); await settle();
  ok(/MK IPTV Demo/.test(await page.evaluate(() => document.body.innerText)), "Settings lists the playlist");
  await page.focus('[data-k="add"]'); await code(K.OK); await settle();
  ok(await focused() === "in-name", "Add Xtream playlist opens the form");
  await page.focus('[data-k="save"]'); await code(K.OK); await settle();
  ok(/Fill in/.test(await page.evaluate(() => document.body.innerText)), "an empty form explains what is missing");
  ok(errors.length === 0, "no script errors " + errors.join(" | "));
  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
