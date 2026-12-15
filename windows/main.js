// MK IPTV for Windows: Electron main process.
// The UI (renderer/) is plain HTML/JS. Xtream API calls run here in the main process (no browser CORS limits,
// User-Agent fallback like the phone apps), and playlist passwords are encrypted with Windows DPAPI (safeStorage).
// Video plays in the window itself: hls.js for HLS, mpegts.js for MPEG-TS live streams, the <video> element for files.
const { app, BrowserWindow, ipcMain, safeStorage, shell, session, Menu } = require('electron');
const fs = require('fs');
const path = require('path');

const STORE = !!process.windowsStore;
const SHOTS = process.env.MKIPTV_SHOTS; // CI screenshot run: 1440x900 viewport at 2x (DevTools emulation), the page tours the app and quits
if (SHOTS) {
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.setPath('userData', path.join(SHOTS, 'profile'));
}
if (!STORE) app.setAppUserModelId('com.mkuz.iptv.windows');
if (!app.requestSingleInstanceLock()) app.quit();

const dataFile = () => path.join(app.getPath('userData'), 'mk-iptv.json');
const readData = () => { try { return JSON.parse(fs.readFileSync(dataFile(), 'utf8')); } catch { return null; } };
const writeData = (d) => {
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d));
  fs.renameSync(tmp, dataFile());
};

// Same User-Agent fallback order as the phone apps: some providers refuse unknown players.
const AGENTS = [null, 'VLC/3.0.20 LibVLC/3.0.20', 'okhttp/4.12.0', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36', 'IPTVSmartersPro'];
const agentFor = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function xtream(server, username, password, action, params = {}) {
  const url = new URL(server.replace(/\/+$/, '') + '/player_api.php');
  url.searchParams.set('username', username);
  url.searchParams.set('password', password);
  if (action) url.searchParams.set('action', action);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const host = url.host;
  let agent = agentFor.get(host) || 0;
  let last = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    const headers = AGENTS[agent] ? { 'User-Agent': AGENTS[agent] } : {};
    let res;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    } catch (e) {
      if (attempt >= 1) throw new Error('Could not reach the server. Check the address and your internet connection.');
      await sleep(800);
      continue;
    }
    if (res.ok) {
      agentFor.set(host, agent);
      const body = (await res.text()).trim();
      if (!body) return [];
      try { return JSON.parse(body); } catch { throw new Error('The server did not return Xtream data. Check the URL.'); }
    }
    last = res.status;
    if (last === 401 || last === 403) throw new Error(`Wrong username or password (HTTP ${last})`);
    if (last === 404) throw new Error('Server not found at this address (HTTP 404). Check the server URL.');
    const throttle = last === 429 || last === 503 || last === 509 || last === 458;
    if (!throttle || attempt % 2 === 1) agent = (agent + 1) % AGENTS.length;
    if (throttle) await sleep(Math.min(4000, 1000 << (attempt >> 1)));
  }
  throw new Error(`Your provider's server refused the request (HTTP ${last}). It may be busy or limit connections. Close other apps using this account and try again.`);
}

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 960, minHeight: 600,
    title: 'MK IPTV',
    backgroundColor: '#06070c',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !SHOTS },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); } });
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // Providers' streams don't send CORS headers; the player (hls.js / mpegts.js) fetches them from the page,
  // so media responses get an allow-all CORS header. Only this app's own window makes these requests.
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const h = details.responseHeaders || {};
    if (!Object.keys(h).some((k) => k.toLowerCase() === 'access-control-allow-origin')) h['Access-Control-Allow-Origin'] = ['*'];
    cb({ responseHeaders: h });
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'fullscreen'));

  ipcMain.handle('xtream', (_e, a) => xtream(a.server, a.username, a.password, a.action, a.params));
  ipcMain.handle('load', () => readData());
  ipcMain.handle('save', (_e, d) => { writeData(d); return true; });
  ipcMain.handle('encrypt', (_e, s) => (safeStorage.isEncryptionAvailable() ? 'dpapi:' + safeStorage.encryptString(s).toString('base64') : 'plain:' + s));
  ipcMain.handle('decrypt', (_e, s) => {
    if (!s) return '';
    if (s.startsWith('dpapi:')) return safeStorage.decryptString(Buffer.from(s.slice(6), 'base64'));
    return s.replace(/^plain:/, '');
  });
  ipcMain.handle('fullscreen', (_e, on) => { if (win && !SHOTS) win.setFullScreen(on === undefined ? !win.isFullScreen() : !!on); return win?.isFullScreen(); });
  ipcMain.handle('open', (_e, url) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); });
  ipcMain.handle('info', () => ({ version: app.getVersion(), store: STORE, platform: process.platform }));
  // Screenshots for the store listing (used by CI only: MKIPTV_SHOTS=<folder>).
  ipcMain.handle('capture', async (_e, name) => {
    const dir = SHOTS;
    if (!dir || !win) return false;
    fs.mkdirSync(dir, { recursive: true });
    const r = await win.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(r.data, 'base64'));
    return true;
  });
  // CI screens are small (1024x768): the shots emulate a 1440x900 window at 2x through DevTools, so they are
  // 2880x1800 whatever the screen. Set up when the page asks (attaching before the page loads crashes Electron).
  let emulated = false;
  ipcMain.handle('shotsMode', async () => {
    if (SHOTS && win && !emulated) {
      emulated = true;
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
      await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      await new Promise((r) => setTimeout(r, 500));
    }
    return !!SHOTS;
  });
  if (SHOTS) setTimeout(() => app.exit(3), 6 * 60 * 1000); // never hang CI
  ipcMain.handle('quit', () => app.quit());

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'MK IPTV', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] },
  ]));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
