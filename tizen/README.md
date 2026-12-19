# MK IPTV for Samsung TV (Tizen)

The Apple TV app's 10-foot screens (`ios/MKIPTVTV`) as a web app for Samsung TVs from 2018 on (Tizen 4.0+), 1920x1080:
welcome (add an Xtream Codes playlist, or try the demo playlist), Live TV (categories, Favorites, channels with now/next
EPG), Movies and Series (Continue Watching, My List, Recently Added, Top Rated, every category), movie and series pages
(resume, seasons, episodes, watched marks), Favorites, Search, Settings (playlists, refresh, hide adult categories).
Playlists, favourites and progress stay on the TV (localStorage). Not on the TV yet: sync with the other devices,
subtitles and audio track choice.

- `src/tv.js` (plain JS for Tizen 4's Chromium 56: no CSS grid or flex gap), `src/tv.css`, `src/index.html`,
  `src/tizen.js` (registers the media and channel keys, `TV_EXIT`).
- Video: Samsung's AVPlay (`webapis.avplay`, `$WEBAPIS/webapis/webapis.js`): live channels open as HLS (`.m3u8`) and
  fall back to MPEG-TS (`.ts`); films and episodes in their own container. In a browser the `<video>` element.
- Player keys: OK/Play/Pause, Left/Right ±10 s (FF/REW ±30 s), Up/Down or CH +/- change channel, Back closes; the next
  episode starts by itself. Leaving the app (Home) pauses and suspends the player.
- `npm install && node build.js` makes `dist/` (version from `windows/package.json`). `node test.js`: 40 remote and
  player checks against the demo server (`tools/demo-server/worker.js`, answered in-process) with a stand-in AVPlay.
- `node shots.js [dir] [all]`: the 4 Seller Office screenshots in `store/samsung/screenshots/` (all screens with `all`).
- `python3 make_assets.py`: the icons and Seller Office images. `./package.sh`: signs `dist/` into
  `out/MKIPTVtv01.MKIPTV_<version>.wgt` (Tizen Studio CLI, MK Apps Samsung TV author certificate, profile `mkapps`).
- Tizen app ID `MKIPTVtv01.MKIPTV`. Store listing: `store/samsung/listing.json`.
