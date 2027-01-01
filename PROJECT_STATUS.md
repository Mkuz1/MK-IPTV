# MK IPTV: project status

_Source of truth for this app's claude.ai chat. As of 2026-12-28._

IPTV player for the user's own Xtream Codes playlists, streaming-style UI, MK Glass design. Ships with a public demo playlist.

## Current state

| | |
|---|---|
| Versions | Android **1.8.1** (code 21) in Play production review since 2026-12-16; 1.8.0 (code 20) live; Apple (iOS/iPadOS/Mac Catalyst/tvOS) **1.7.2** live on the App Store (2026-12-05/06) |
| Platforms | Android phone/tablet, Google TV / Android TV, iPhone, iPad, Mac (Catalyst), **Apple TV**, **Windows** (new, `windows/`, 1.8.1) |
| Microsoft Store | Name reserved 2026-12-15: **MK IPTV**, Store ID `9NJ2J4GGWXZJ`, identity `MKOUSSA.MKIPTV` (publisher MKOUSSA). **1.8.1 live since 2026-12-17**: https://apps.microsoft.com/detail/9NJ2J4GGWXZJ (store page verified; rated Everyone/3+, Entertainment). Package + screenshots built by `windows-store.yml` (change `store/winstore/BUILD`); listing in `store/winstore/listing.json` |
| Samsung TV | **In Samsung review** (submitted 2026-12-23, US): new Tizen web app in `tizen/` (the Apple TV design for the Samsung remote, Samsung AVPlay player), Samsung TVs 2018+ (Tizen 4.0+). Tizen app ID `MKIPTVtv01.MKIPTV`, version 1.8.1, signed .wgt. Seller Office listing EN/AR/FR, icons and 4 screenshots in `store/samsung/`; testers use the built-in demo playlist |
| App Store | **Live**: id6836639475 (`com.mkuz.mkiptv`), iPhone, iPad, Mac and Apple TV, all four confirmed on the US store page 2026-12-06 ("View in Mac App Store", version 1.7.2) |
| Google Play | **Live**: https://play.google.com/store/apps/details?id=com.mkuz.iptv (`com.mkuz.iptv`), production 1.8.0 (code 20); **1.8.1 (code 21) submitted to production 2026-12-16, in Google review** |
| Downloads | GitHub releases in this repo (`android-v*`: APK + AAB + version.json; `ios-v*`: IPA). `Mkuz1/mk-iptv-releases` holds the privacy policy and delete-account pages |
| Website | **https://mkiptv.pages.dev** (`site/`, deploys via `site-deploy.yml`) |
| Default / deploy branch | **`claude/upbeat-allen-sin4my`** (not main) |
| Demo server | https://mk-iptv-demo.mk-uz02.workers.dev (`tools/demo-server/`) |

## Recent changes

- 2027-01-01: **Mac build only by hand** (Mohamad: finish the iPhone app first, build the Mac version once when needed, to save GitHub usage). `apple-platforms.yml` pushes now build iPhone/iPad and Apple TV; the Mac (Catalyst) build runs only when the workflow is started by hand. (`xcode-27` is one of GitHub's standard Mac runners, free in public repos, so this is about build time rather than cost.)
- 2026-12-28: **TV guide and half-folded player, iPhone and iPad** (Mohamad: build the "add now" list before the next App Store version; branch only, nothing submitted). **TV guide** (button at the top of Live TV, `GuideView.swift`): channels down the side, 24 hours across, jump to tonight or the next three days, category filter; a programme on now opens its channel, a later one shows its details. Each channel's programmes load when its row appears (`get_simple_data_table`, or a long `get_short_epg`). **iPhone Duo half open** (`Fold.swift`, `HalfFolded.swift`): the video plays above the fold; below it the channel list with what's on now, or large controls and the next episodes. All Apple workflows now build with Xcode 27.1 (`tools/select_xcode.sh`), which the fold needs. `tools/test-server` is a local playlist server with a full guide for screenshots (`tools/ios-shots.sh`).
- 2026-12-24: **iPhone Duo** (Mohamad: make every live app work on it and say so on the App Store). Tested in the iPhone Duo simulator, open and closed; a playing movie continues when the phone folds. Fixed a dark strip at the side of the background. App Store text (EN, AR, FR) mentions iPhone Duo; Duo screenshots in `store/appstore/screenshots/iphone-duo`. Not released: the fix needs the next App Store version, and the Duo screenshots and text go with it.
- 2026-12-23: **Samsung TV: SUBMITTED to Samsung Seller Office** (Mohamad asked to publish; Seller Office app id 3202612053563), US only (Public seller), 46 model groups 2022-2026 TVs incl. licensed (LIC) models, free, optional update, release with minor defects allowed, rollout 100% once Samsung's verification passes. Rating 12+ (Mohamad chose), category Videos, Player info AVPlay/HLS/MPEG-TS, testers use the demo playlist.
- 2026-12-23: **Samsung TV: fix the package version + Samsung certificate.** Seller Office's pre-test rejected the first upload: `config.xml` still said `version="@VERSION@"` because the build replaced only the first `@VERSION@` (the one in the comment). The build now replaces every one, and `tizen/test.js` checks the version is a number. Mohamad made a Seller Office account (Public seller, US only) and a Samsung author certificate (profile "MKApps", Samsung VD Author CA, valid to 2027-12-23, backed up in ~/keys/samsung-tv-MKApps on his Mac); the Tizen-CA certificate from 12-19 is not used (that CA expires 2027-01-01). Packages are signed on his Mac.
- 2026-12-19: **Samsung TV (Tizen) app** (Mohamad asked for Azkar, Mushaf and MK IPTV on Samsung TVs, nothing submitted without his permission): `tizen/`, plain JS for Tizen 4 (Chromium 56). Welcome with Add playlist / Try the demo playlist; Live TV (categories, Favorites with ♡ beside each channel, now/next EPG), Movies and Series shelves (Continue Watching, My List, Recently Added, Top Rated, categories), movie and series pages (resume, seasons, episodes, watched marks), Favorites, Search (TV keyboard), Settings (playlists, refresh, hide adult). Player: Samsung AVPlay, live HLS with MPEG-TS fallback, ±10 s, Up/Down or CH +/- change channel, next episode starts by itself, pauses when the app is left. Data stays on the TV (no sync yet, no subtitle/audio track choice yet). `tizen/test.js`: 40 checks against the demo server with a stand-in AVPlay, all pass; CI `tizen.yml`.
- 2026-12-18: **Store listings refreshed for reach** (Mohamad: every listing should show all features in a catchy way with better store SEO). Google Play: title "MK IPTV: Live TV & VOD Player", new short/full text, new Arabic and French listings. App Store: subtitle "Live TV, movies & series", new keywords (dropped "quran"), promo text, Arabic and French listings for the next version. All text in `store/listing-refresh.json`.
- 2026-12-18: **Build files (GitHub Actions artifacts) now expire sooner** so the account's artifact storage stops filling up (it blocked MK Draw and MK Board builds on 18 Dec): 3 days for builds and screenshots, 7 days for store files (Play bundle, Microsoft Store package). Releases are unaffected; download a store file within 7 days of its run. Old artifacts were deleted by hand the same day.
- 2026-12-18: The design is now called **MK Glass** (its old name was another company's design term) in all text, site, store copy and comments (Mohamad's choice). Code identifiers unchanged; no change to how the app looks or works.
- 2026-12-18: Removed comparisons to other companies' apps from the README, release workflow text and code comments; features are described in our own words. No change to the app's behaviour.
- 2026-12-18: **Website SEO** (mkiptv.pages.dev): title 57 chars, description 148 (now names Windows); sitemap lastmod is the build date.
- 2026-12-17: **Windows app live on the Microsoft Store** (Mohamad; store page checked): https://apps.microsoft.com/detail/9NJ2J4GGWXZJ. mkiptv.pages.dev gets a Windows card in Get MK IPTV and Windows in the platform list (new `windows-logo` icon in `site/src/icons.json`); koussa.net gets a Windows row with the Microsoft Store button (MK-APPS PR).
- 2026-12-16: Android **1.8.1 (code 21) submitted to Google Play production** (full rollout, release notes: Google TV remote moves freely between the player buttons, seek bar and Next episode). GitHub release (in-app updater for sideloaded copies) not published yet.

- 2026-12-16: **Google Play production 1.8.0 is live** (public store page shows MK IPTV, version 1.8.0, updated Dec 9, 2026).

- 2026-12-15: **New Windows app** (`windows/`, Electron, Windows 10/11): home, live TV with instant preview, movies, series by season, search, favourites, several Xtream Codes playlists (passwords encrypted with Windows DPAPI), hls.js + mpegts.js player with keyboard shortcuts; the demo playlist opens on first launch. `windows-store.yml` builds the Microsoft Store MSIX, a direct-download installer + portable exe, and real screenshots the app takes of itself (MKIPTV_SHOTS, 1440x900 at 2x), framed with EN/AR/FR captions by `tools/winstore_screens.py`. Mohamad chose to build Windows versions of MK IPTV and MK Draw for the Microsoft Store.
- 2026-12-14: Android 1.8.1 (code 21): Google TV player, the remote could not leave the -10 s / +10 s buttons (to the seek bar, Next episode, Speed, Lock) because 1.7.9 pulled focus back to the pressed button for about 1.5 s after every press. That pull-back is removed; focus only returns to the last used button when nothing on the controls has had focus for 250 ms (video surface and tap layer stay unfocusable).

- 2026-12-13: New workflow `keep-latest-build.yml`: after each build it deletes older copies of the build files (GitHub Actions artifacts) and keeps only the newest of each, so the account's artifact storage quota doesn't fill up again (it was full on 2026-12-13 and blocked uploads; 803 old artifacts, about 22 GB, were deleted across all repos). Also runs weekly and by hand. GitHub releases are not affected.
- 2026-12-09: Google Play: closed test passed and production access granted. Production release 1.8.0 (code 20, same bundle as the closed test, same release notes) created and sent for review: full rollout, all 177 countries + rest of world (as Azkar 1.0.25). Google review usually takes up to 7 days. Play badges on mkiptv.pages.dev and koussa.net, and MK Analyst tracking, follow once it is live.
- 2026-12-07: Google Play: closed test (`com.mkuz.iptv`, 1.8.0) passed the 12 testers / 14 days requirement; applied for production access in Play Console (Google review, usually up to 7 days).
- 2026-12-07: **Follow MK Apps** row on the website: icon buttons for the official MK Apps Instagram, Facebook, Threads and TikTok (the accounts connected in MK Publish), under the "More free apps by MK" box; the same links added as `sameAs` on the MK Apps organization in the JSON-LD.
- 2026-11-27: **Website security headers** (MK Apps security review): CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy for every page, in `site/build.py`. The CSP lists exactly the hosts the site uses (Google Fonts, GitHub API, Cloudflare Web Analytics); if you add a new script, font, embed or API host, add it to the CSP or it will be blocked.
- 2026-12-06: 1.7.2 live on all Apple platforms (iPhone, iPad, Mac, Apple TV). Site: new Mac App Store card, Apple TV button links the tvOS listing, FAQ no longer says the Mac app is in review. koussa.net already listed all four App Store rows.
- 2026-11-26: Site shows the live Apple TV App Store badge (PR #2); koussa.net invite (PR #1); SEO/share previews (PR #3); site moved to Cloudflare Pages with auto-deploy.
- 2026-11-25: Android 1.7.9, Google TV player keeps remote focus on the controls.
- 2026-11-24: iPhone background audio fix for App Review 2.5.4; Apple TV and Mac App Store screenshots; ASC tooling.

## Open items

- Samsung TV: being submitted from Seller Office (2026-12-23, Mohamad asked), US only as a Public seller. Signed with Mohamad's Samsung author certificate (profile "MKApps"); every update must use it. The distributor signature is Tizen's standard one (no Samsung TV DUID yet); if Samsung refuses it, a Samsung distributor certificate needs a TV DUID (e.g. Samsung Remote Test Lab).
- Windows direct download: none yet (the Store is the only way to get the Windows app). To add one, run `windows-store.yml` (it builds the installer + portable exe) and publish them as a GitHub release, then add Installer/Portable buttons next to the Store link.
- Android 1.8.1: wait for Google's review of the production update; publish the GitHub release (in-app updater for sideloaded TVs/phones) when Mohamad asks.

- When the Play production release is live: add the "Get it on Google Play" badge (https://play.google.com/store/apps/details?id=com.mkuz.iptv) on mkiptv.pages.dev and koussa.net, add `com.mkuz.iptv` to mk-analyst `play_packages`, tell the MKStaff agents.

## Rules for every MK app (decided in the MK APPS project)

- **This file is the hand-off to the app's own Claude chat.** That chat reads it from GitHub through Project knowledge. Every change to this app (code, release, store, website, decision) must also update this file in the same PR or commit.
- **Nothing local-only.** Every asset, store file and site file lives in the app's GitHub repo. Signing keys and passwords are the only exception and are never committed (they stay in `~/keys` on the Mac).
- **Websites deploy themselves** to Cloudflare Pages from GitHub Actions on push (secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` are set on the repo). No manual or terminal deploys.
- **Every app site invites visitors to https://www.koussa.net** (the MK Apps showcase, source in `Mkuz1/MK-APPS`, served by Cloudflare project `mkuzapps`). Keep that card when editing the site, and update the app's row in `MK-APPS/build.py` when platforms, versions or store links change.
- **SEO and share previews (done 2026-11-26):** keep the OG + Twitter tags with an absolute 1200x630 image under 300 KB, canonical, favicon.ico + 192/512 icons + 180 px touch icon, web manifest, robots.txt, sitemap.xml and SoftwareApplication JSON-LD. When replacing a share image, give it a new file name so WhatsApp refreshes its cache.
- **Store badges only for what is really live.** Re-check the App Store / Play page before adding a badge.
- **Mohamad merges pull requests himself** (Claude Code's auto mode on the Mac blocks `gh pr merge`).

---
_Last updated 2026-12-16. Update this file with every change to the app._
