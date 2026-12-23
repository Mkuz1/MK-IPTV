// Builds dist/, the Samsung TV (Tizen) app: src/ (the Apple TV app's screens for the Samsung remote), its icon, the
// Inter font and config.xml, the code brought down to the browser of Tizen 4 (2018 TVs, Chromium 56) with esbuild.
// The version is the Windows app's (windows/package.json), as the TV app follows the same features.
// Package and sign: ./package.sh (Tizen Studio CLI, see README.md).
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), SRC = path.join(__dirname, "src"), OUT = path.join(__dirname, "dist");
const version = require(path.join(ROOT, "windows", "package.json")).version;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "fonts"), { recursive: true });
(async () => {
  const esbuild = require("esbuild");
  const js = await esbuild.transform(fs.readFileSync(path.join(SRC, "tv.js"), "utf8"), { target: "chrome56", loader: "js", legalComments: "none" });
  fs.writeFileSync(path.join(OUT, "app.js"), js.code);
  for (const f of ["index.html", "tv.css", "tizen.js"]) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
  fs.writeFileSync(path.join(OUT, "version.js"), `window.MKIPTV_BUILD = ${JSON.stringify({ version })};\n`);
  fs.copyFileSync(path.join(__dirname, "assets", "icon.png"), path.join(OUT, "icon.png"));
  fs.copyFileSync(path.join(__dirname, "assets", "icon-512x423.png"), path.join(OUT, "tizen-icon.png"));
  fs.copyFileSync(path.join(ROOT, "tools", "fonts", "inter.ttf"), path.join(OUT, "fonts", "inter.ttf"));
  fs.writeFileSync(path.join(OUT, "config.xml"), fs.readFileSync(path.join(__dirname, "config.xml.in"), "utf8").split("@VERSION@").join(version));
  console.log(`dist/ ready: MK IPTV ${version} for Samsung TV`);
})().catch(e => { console.error(e); process.exit(1); });
