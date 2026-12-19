// Screenshots of the Samsung TV app (1920x1080, from dist/) with the demo playlist answered in-process
// (tools/demo-server/worker.js): node shots.js [dir] [all]. Default: the 4 JPGs the Seller Office takes, in
// store/samsung/screenshots (under 500 KB each); "all" adds every screen as PNG for review.
const path = require("path"), fs = require("fs"), os = require("os");
const { pathToFileURL } = require("url");
const { chromium } = require(require.resolve("playwright", { paths: [__dirname, path.join(__dirname, "..", "windows")] }));
const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "store", "samsung", "screenshots"));
const ALL = process.argv[3] === "all";
const STORE = [["1-live", "live"], ["2-movies", "movies"], ["3-movie", "movie"], ["4-episodes", "episodes"]];
const MORE = ["welcome", "series", "favorites", "search", "settings", "add", "player", "exit"].map(s => [s, s]);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = path.join(os.tmpdir(), "mkiptv-demo-worker.mjs");
  fs.copyFileSync(path.join(__dirname, "..", "tools", "demo-server", "worker.js"), tmp);
  const worker = (await import(pathToFileURL(tmp).href)).default;
  const browser = await chromium.launch();
  for (const [name, screen] of STORE.concat(ALL ? MORE : [])) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.route(/mk-iptv-demo\.mk-uz02\.workers\.dev/, async r => {
      const res = await worker.fetch(new Request(r.request().url()));
      if (res.status === 302) return r.continue({ url: res.headers.get("location") });
      r.fulfill({ status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" }, body: await res.text() });
    });
    await page.addInitScript(() => {
      localStorage.setItem("mkiptv.tv.v1", JSON.stringify({ playlists: [{ id: "demo", name: "MK IPTV Demo", server: "https://mk-iptv-demo.mk-uz02.workers.dev", username: "demo", password: "demo", hideAdult: true }],
        activeId: "demo", favorites: {}, progress: { demo: { "movie:102": { key: "movie:102", kind: "movie", itemId: 102, title: "Earth Views from the ISS", position: 700, duration: 1500, updatedAt: Date.now() } } } }));
    });
    await page.goto("file://" + path.join(__dirname, "dist", "index.html") + "?screen=" + screen);
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.fonts.ready);
    const isStore = !name.match(/^[a-z]/) || STORE.some(s => s[0] === name);
    const file = path.join(OUT, name + (isStore ? ".jpg" : ".png"));
    await page.screenshot(isStore ? { path: file, type: "jpeg", quality: 85 } : { path: file });
    if (isStore && fs.statSync(file).size > 500000) await page.screenshot({ path: file, type: "jpeg", quality: 70 });
    console.log(file, Math.round(fs.statSync(file).size / 1024) + " KB");
    await page.close();
  }
  await browser.close();
})();
