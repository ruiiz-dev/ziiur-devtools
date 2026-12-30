// A small always-on-top window in the corner, a tray icon and the local event server.
// No screen capture. No internet, except the new version notice if the owner turns it on (updates.js). It only looks up which window holds a console that reports in,
// to open it when the owner clicks (see winhelper.ps1 for how it picks a tab). No window watching. Adapted from claude-code-companion (MIT).
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Tray, Menu, screen, session, ipcMain, powerMonitor, shell, dialog } = require('electron');
const { createStore } = require('./state');
const { startServer } = require('./server');
const physics = require('./physics');
const { createWindows } = require('./windows');
const { createAway } = require('./away');
const settings = require('./settings');
const { createConnector } = require('./connect');
const { createGrip } = require('./grip');
const { tr, setLang, pickLang } = require('./i18n');
const { createLog, describe } = require('./log');
const { createStartup } = require('./startup');
const { createUpdates, pageOf } = require('./updates');

const PORT = 7777;
const SIZE = { width: 340, height: 480 };
const ICON = path.join(__dirname, '..', 'assets', 'icon.ico');
const startup = createStartup({ app, path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] });

// The same id as the installer's shortcut (appId in package.json): Windows signs the notices with its name and icon.
app.setAppUserModelId('app.ziiur.companion');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

// Run by the uninstaller: removes what Ziiur added outside its own folder, then exits.
if (process.argv.includes('--quitar-todo')) {
  const base = createConnector({ hookFile: path.join(__dirname, '..', 'hook', 'send.js'), dataDir: app.getPath('userData') });
  for (const agent of ['claude', 'codex']) base.set(agent, false);
  startup.set(false);
  const mine = app.getPath('userData');
  for (const name of ['ajustes.json', 'ajustes.json.tmp', 'registro.log', 'ziiur-hook.cmd']) { try { fs.rmSync(path.join(mine, name), { force: true }); } catch {} }
  try { fs.rmSync(mine, { recursive: true, force: true }); } catch {}
  app.exit(0);
} else
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win;
  let tray;
  let prefs = { ...settings.DEFAULTS };
  const prefsFile = () => path.join(app.getPath('userData'), 'ajustes.json');
  let fall = null; // the running fall, if any
  let wasFalling = false;
  let samples = [];
  let held = false; // the owner is dragging it
  const grip = createGrip();
  const log = createLog(path.join(app.getPath('userData'), 'registro.log'));
  let why = 'sin motivo conocido'; // why it is closing, for the log
  // The installer rewrites the "resources" folder, so its date is the date of the install.
  let installedAt = 0;
  try { if (app.isPackaged) installedAt = fs.statSync(process.resourcesPath).mtimeMs; } catch {}
  log.start(app.getVersion(), installedAt);
  // Only takes note: Electron still handles the error as usual.
  process.on('uncaughtExceptionMonitor', (e) => log.write('error', describe(e)));
  app.on('child-process-gone', (_e, d) => log.write('proceso-caido', `${d.type} ${d.reason} ${d.exitCode}`));
  // If the window closed first, that is the reason; otherwise something asked the app to close.
  app.on('before-quit', () => { if (why === 'sin motivo conocido') why = 'se pidio cerrar la app'; });
  app.on('quit', () => log.close(why));
  let locked = false; // the screen is locked or the computer is going to sleep
  const away = createAway();
  let backFrom = 0; // when the latest absence started

  const stopFall = () => {
    clearInterval(fall);
    fall = null;
  };

  function startFall({ vx, vy }) {
    const wa = screen.getDisplayMatching(win.getBounds()).workArea;
    const bounds = { left: wa.x, right: wa.x + wa.width - SIZE.width, top: wa.y - 250, floor: wa.y + wa.height - SIZE.height - 4 };
    const [x, y] = win.getPosition();
    let s = { x, y, vx, vy };
    let last = Date.now();
    stopFall();
    fall = setInterval(() => {
      if (win.isDestroyed()) return stopFall();
      const now = Date.now();
      s = physics.step(s, bounds, Math.min(now - last, 40) / 1000);
      last = now;
      win.setBounds({ x: Math.round(s.x), y: Math.round(s.y), ...SIZE });
      if (s.hit) win.webContents.send('landed', s.hit);
      if (s.done) stopFall();
    }, 16);
  }
  const store = createStore();

  let windows = null;

  const send = (d) => {
    const canGo = Boolean(d.alert && windows?.has(store.asking()));
    if (win && !win.isDestroyed()) win.webContents.send('display', { ...d, canGo, canSee: Boolean(d.preview && !d.alert && !prefs.focus) });
    sendConsoles();
  };

  // The list of consoles goes only to Ziiur's own window, never through the local port.
  function sendConsoles() {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('consoles', store.roster(Date.now()).map((c) => ({ ...c, canGo: Boolean(windows?.has(c.id)) })));
    const items = store.news().map((n) => ({ ...n, canGo: n.type === 'preview' || Boolean(windows?.has(n.session)) }));
    const missed = backFrom ? items.filter((n) => !n.read && n.at >= backFrom).length : 0;
    win.webContents.send('news', { items, missed });
  }

  // Opens what was offered for review. Only on a click, never on its own.
  async function openForReview(item) {
    let ok = false;
    try {
      if (item?.kind === 'url') {
        await shell.openExternal(item.target);
        ok = true;
      } else if (item?.kind === 'file' && fs.statSync(item.target).isFile()) {
        ok = (await shell.openPath(item.target)) === '';
      }
    } catch {}
    if (win.isDestroyed()) return;
    if (ok) send(store.reviewed(item.target));
    else win.webContents.send('went', 'gone');
  }

  function checkConsoles() {
    backFrom = away.step(powerMonitor.getSystemIdleTime(), Date.now(), locked);
    for (const c of store.roster(Date.now())) {
      if (!windows?.closed(c.id)) continue;
      windows.forget(c.id);
      const before = store.display();
      const after = store.forget(c.id);
      if (after !== before) send(after);
    }
    sendConsoles();
  }

  function corner() {
    const wa = screen.getPrimaryDisplay().workArea;
    return { x: wa.x + wa.width - SIZE.width - 8, y: wa.y + wa.height - SIZE.height - 4 };
  }

  // Windows can silently drop the mouse forwarding (after sleep, for one), and then every click
  // goes through Ziiur. Turning it off and on installs it again.
  function rearmMouse() {
    if (!win || win.isDestroyed()) return;
    held = false;
    grip.release();
    win.setIgnoreMouseEvents(false);
    win.setIgnoreMouseEvents(true, { forward: true });
    win.webContents.send('reset');
  }

  // After sleep or a monitor change: let go, take the mouse again and never stay off screen.
  function recover() {
    if (!win || win.isDestroyed()) return;
    stopFall();
    const b = win.getBounds();
    const wa = screen.getDisplayMatching(b).workArea;
    const seen = b.x + b.width > wa.x + 80 && b.x < wa.x + wa.width - 80 && b.y + b.height > wa.y + 80 && b.y < wa.y + wa.height - 80;
    if (!seen) win.setBounds({ ...corner(), ...SIZE });
    rearmMouse();
    win.setAlwaysOnTop(true, 'screen-saver');
  }

  // A way back that needs nothing from Windows: while the pointer is over Ziiur, ask the page what
  // is under it. After sleep the forwarded mouse moves can stop arriving, and then nothing is
  // clickable even though everything else works.
  let probing = false;
  async function probeHit() {
    if (probing || held || !win || win.isDestroyed() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    if (p.x < b.x || p.x >= b.x + b.width || p.y < b.y || p.y >= b.y + b.height) return;
    probing = true;
    try {
      const hit = await win.webContents.executeJavaScript(
        `Boolean(document.elementFromPoint(${Math.round(p.x - b.x)}, ${Math.round(p.y - b.y)})?.closest('.hit'))`
      );
      if (!win.isDestroyed() && !held) win.setIgnoreMouseEvents(!hit, { forward: true });
    } catch {} finally {
      probing = false;
    }
  }

  // A drag whose release got lost would switch off every recovery here: end it.
  function freeLostDrag() {
    if (!held || !win || win.isDestroyed() || !grip.lost(screen.getCursorScreenPoint(), Date.now())) return;
    log.write('arrastre-perdido');
    rearmMouse();
  }

  // Also covers a drop nothing reports. Only while the pointer is away, so no click is lost.
  function rearmWhenAway() {
    if (held || !win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    if (p.x < b.x || p.x > b.x + b.width || p.y < b.y || p.y > b.y + b.height) rearmMouse();
  }

  // A switch that is remembered. The tray menu is rebuilt so it never shows an old value.
  function toggle(label, key, apply) {
    return {
      label,
      type: 'checkbox',
      checked: prefs[key],
      click: (item) => {
        prefs = { ...prefs, [key]: item.checked };
        settings.save(prefsFile(), prefs);
        apply();
        tray?.setContextMenu(buildMenu());
      },
    };
  }

  // Hooks of Claude Code and Codex: connected or removed only when the owner says so.
  let connector;
  const AGENTS = [['claude', 'Claude Code'], ['codex', 'Codex']];

  function connectItems() {
    const status = connector.status();
    return AGENTS.map(([key, name]) => ({
      label: status[key].found ? tr('menu.connect', name) : tr('menu.notFound', name),
      type: 'checkbox',
      checked: status[key].connected,
      enabled: status[key].found,
      click: (item) => {
        const done = connector.set(key, item.checked);
        if (!done.ok) {
          dialog.showMessageBox({ type: 'warning', message: tr('connect.failed', name), detail: tr(done.error === 'unreadable' ? 'connect.unreadable' : 'connect.notSaved') });
        } else if (key === 'codex' && item.checked) {
          dialog.showMessageBox({ message: tr('connect.codex'), detail: tr('connect.codexStep') });
        }
        tray?.setContextMenu(buildMenu());
      },
    }));
  }

  // Sub-agents report through two more Claude Code hooks. Added only if the owner says yes.
  async function offerSubagentHooks() {
    if (!connector.status().claude.connected || connector.hasEvent('claude', 'SubagentStart')) return;
    const { response } = await dialog.showMessageBox({
      message: tr('subs.title'),
      detail: tr('subs.detail'),
      buttons: [tr('subs.add'), tr('notNow')],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) connector.set('claude', true);
  }

  async function welcome() {
    if (prefs.welcomed) return;
    const status = connector.status();
    const pending = AGENTS.filter(([k]) => status[k].found && !status[k].connected);
    prefs = { ...prefs, welcomed: true, offeredStart: pending.length > 0 };
    settings.save(prefsFile(), prefs);
    if (!pending.length) return;
    const names = pending.length > 1 ? tr('and', pending[0][1], pending[1][1]) : pending[0][1];
    const { response, checkboxChecked } = await dialog.showMessageBox({
      message: tr('welcome.title'),
      detail: tr('welcome.detail', names),
      buttons: [tr('welcome.connect'), tr('notNow')],
      defaultId: 0,
      cancelId: 1,
      checkboxLabel: tr('welcome.start'),
    });
    if (response === 0) for (const [k] of pending) connector.set(k, true);
    if (checkboxChecked) startup.set(true);
    tray?.setContextMenu(buildMenu());
  }

  // Without this Ziiur does not come back after the PC restarts. Asked once, only when installed.
  async function offerStart() {
    if (prefs.offeredStart || !app.isPackaged || startup.isOn()) return;
    prefs = { ...prefs, offeredStart: true };
    settings.save(prefsFile(), prefs);
    const { response } = await dialog.showMessageBox({
      message: tr('start.title'),
      detail: tr('start.detail'),
      buttons: [tr('start.yes'), tr('notNow')],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) startup.set(true);
    tray?.setContextMenu(buildMenu());
  }

  const language = () => pickLang(prefs.language, app.getPreferredSystemLanguages());

  // Applied at once. What was already noted down keeps the language it was written in.
  function languageItems() {
    return [['auto', tr('menu.auto')], ['es', 'Español'], ['en', 'English']].map(([key, label]) => ({
      label,
      type: 'radio',
      checked: prefs.language === key,
      click: () => {
        prefs = { ...prefs, language: key };
        settings.save(prefsFile(), prefs);
        setLang(language());
        win.webContents.send('language', language());
        send(store.tick(Date.now()));
        tray?.setContextMenu(buildMenu());
      },
    }));
  }

  // Said once per version, and never over focus mode; the menu keeps it at hand.
  const updates = createUpdates({
    current: app.getVersion(),
    enabled: () => prefs.updates,
    onFound: (version) => {
      tray?.setContextMenu(buildMenu());
      if (prefs.toldVersion === version || prefs.focus) return;
      prefs = { ...prefs, toldVersion: version };
      settings.save(prefsFile(), prefs);
      balloon(tr('updates.title', version), tr('updates.detail'), version);
    },
  });
  let balloonVersion = ''; // what a click on the latest notice opens
  function balloon(title, content, version = '') {
    balloonVersion = version;
    tray?.displayBalloon({ title, content, iconType: 'custom', icon: ICON, largeIcon: true, noSound: prefs.muted, respectQuietTime: true });
  }
  const openVersion = (version) => { const page = pageOf(version); if (page) shell.openExternal(page).catch(() => {}); };

  // Turned on by hand: it answers right away, also when there is nothing new.
  async function updatesSwitched() {
    if (!prefs.updates) return;
    prefs = { ...prefs, toldVersion: '' };
    const version = await updates.check();
    if (version || !prefs.updates) return;
    balloon('Ziiur DevTools', version === null ? tr('updates.failed') : tr('updates.none'));
  }

  function buildMenu() {
    const version = updates.found();
    return Menu.buildFromTemplate([
      ...(version ? [{ label: tr('updates.get', version), click: () => openVersion(version) }, { type: 'separator' }] : []),
      { label: tr('panel.name'), click: () => win.webContents.send('open-panel', 'consoles') },
      { label: tr('panel.news'), click: () => win.webContents.send('open-panel', 'news') },
      toggle(tr('menu.focus'), 'focus', () => { win.webContents.send('focus-mode', prefs.focus); send(store.display()); }),
      toggle(tr('menu.mute'), 'muted', () => win.webContents.send('mute', prefs.muted)),
      toggle(tr('menu.helpers'), 'helpers', () => { store.setHelpers(prefs.helpers); sendConsoles(); send(store.display()); if (prefs.helpers) offerSubagentHooks(); }),
      toggle(tr('menu.details'), 'details', () => win.webContents.send('details', prefs.details)),
      toggle(tr('menu.gravity'), 'gravity', () => { if (!prefs.gravity) stopFall(); }),
      { label: tr('menu.connections'), submenu: connectItems() },
      { label: 'Idioma / Language', submenu: languageItems() },
      { label: tr('menu.start'), type: 'checkbox', checked: startup.isOn(), click: (i) => { startup.set(i.checked); } },
      toggle(tr('menu.updates'), 'updates', updatesSwitched),
      { label: `Ziiur DevTools ${app.getVersion()}`, enabled: false },
      { label: tr('menu.hide'), click: () => (win.isVisible() ? win.hide() : win.showInactive()) },
      { label: tr('menu.corner'), click: () => { stopFall(); win.setBounds({ ...corner(), ...SIZE }); } },
      { type: 'separator' },
      { label: tr('menu.quit'), click: () => { why = 'menu Salir'; app.quit(); } },
    ]);
  }

  app.on('second-instance', () => win && win.showInactive());

  app.whenReady().then(async () => {
    prefs = settings.load(prefsFile());
    if (app.isPackaged) { try { startup.migrate(); } catch (e) { log.write('error', describe(e)); } }
    setLang(language());
    store.setHelpers(prefs.helpers);
    connector = createConnector({ hookFile: path.join(__dirname, '..', 'hook', 'send.js'), dataDir: app.getPath('userData') });
    // Nothing in the window may reach the network: only its own local files load.
    session.defaultSession.webRequest.onBeforeRequest((details, done) => {
      done({ cancel: !/^(file|data|devtools):/i.test(details.url) });
    });

    win = new BrowserWindow({
      ...corner(),
      ...SIZE,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      alwaysOnTop: true,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      maximizable: false,
      fullscreenable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    });
    win.on('session-end', () => { why = 'Windows se apaga, se reinicia o cierra la sesion'; log.close(why); });
    win.on('closed', () => { if (why === 'sin motivo conocido') why = 'se cerro la ventana'; });
    win.on('unresponsive', () => log.write('ventana-sin-respuesta'));
    // Clicks pass through the empty area; only Ziiur and the bubble catch the pointer.
    win.setIgnoreMouseEvents(true, { forward: true });
    ipcMain.on('interactive', (_e, on) => win.setIgnoreMouseEvents(!on, { forward: true }));
    ipcMain.on('menu', () => buildMenu().popup({ window: win }));
    ipcMain.on('goto', async (_e, id) => {
      const result = await windows?.focus(String(id));
      if (!win.isDestroyed()) win.webContents.send('went', result || 'gone');
    });
    // Only opens the window: the owner still answers the permission there.
    ipcMain.on('go', async () => {
      const result = await windows?.focus(store.asking());
      if (!win.isDestroyed()) win.webContents.send('went', result || 'gone');
    });
    ipcMain.on('see', () => openForReview(store.preview()));
    ipcMain.on('news-open', (_e, id) => openForReview(store.newsItem(Number(id))));
    ipcMain.on('news-read', () => {
      store.readNews();
      sendConsoles();
    });
    ipcMain.on('news-clear', () => send(store.clearNews()));
    powerMonitor.on('lock-screen', () => (locked = true));
    powerMonitor.on('suspend', () => (locked = true));
    powerMonitor.on('unlock-screen', () => (locked = false));
    powerMonitor.on('resume', () => (locked = false));
    ipcMain.on('move', (_e, dx, dy) => {
      if (!held) return; // left over from a drag that already ended
      grip.touch(screen.getCursorScreenPoint(), Date.now());
      const [x, y] = win.getPosition();
      const next = { x: x + Math.round(dx), y: y + Math.round(dy) };
      win.setBounds({ ...next, ...SIZE });
      samples = [...samples.slice(-12), { ...next, t: Date.now() }];
    });
    ipcMain.on('grab', () => {
      held = true;
      grip.touch(screen.getCursorScreenPoint(), Date.now());
      wasFalling = Boolean(fall);
      stopFall();
      samples = [];
    });
    // A plain click leaves it where it is; moving it, or catching it mid-air, lets it fall.
    ipcMain.on('drop', () => {
      held = false;
      grip.release();
      if (prefs.gravity && (samples.length || wasFalling)) startFall(physics.throwVelocity(samples, Date.now()));
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    // Right after waking, Windows is not ready yet: try again a little later.
    const recoverAgain = () => { recover(); setTimeout(recover, 2000); setTimeout(recover, 8000); };
    powerMonitor.on('resume', recoverAgain);
    powerMonitor.on('unlock-screen', recoverAgain);
    screen.on('display-removed', recover);
    screen.on('display-metrics-changed', recover);
    setInterval(rearmWhenAway, 5000);
    setInterval(probeHit, 120);
    setInterval(freeLostDrag, 500);

    // Modern standby does not always announce itself. A clock jump means the PC slept: recover and
    // reload the page, which can come back painted but dead.
    let lastBeat = Date.now();
    setInterval(() => {
      const now = Date.now();
      const slept = now - lastBeat > 6000;
      lastBeat = now;
      if (slept && win && !win.isDestroyed()) {
        locked = false;
        log.write('suspension', 'recarga la pagina');
        recoverAgain();
        setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 1500);
      }
    }, 2000);
    // If the page stops answering, load it again.
    let missed = 0;
    setInterval(async () => {
      if (!win || win.isDestroyed() || win.webContents.isLoading()) return;
      try {
        await Promise.race([win.webContents.executeJavaScript('1'), new Promise((_, no) => setTimeout(() => no(new Error('late')), 3000))]);
        missed = 0;
      } catch {
        if (++missed >= 2) { missed = 0; log.write('pagina-sin-respuesta', 'recarga'); rearmMouse(); win.reload(); }
      }
    }, 5000);
    win.webContents.on('render-process-gone', (_e, d) => {
      log.write('pagina-caida', `${d.reason} ${d.exitCode}`);
      setTimeout(() => { if (!win.isDestroyed()) { rearmMouse(); win.reload(); } }, 1000);
    });
    win.webContents.on('did-finish-load', () => {
      win.webContents.send('language', language());
      win.webContents.send('mute', prefs.muted);
      win.webContents.send('details', prefs.details);
      win.webContents.send('focus-mode', prefs.focus);
      send(store.display());
    });
    win.loadFile(path.join(__dirname, 'index.html'));
    win.once('ready-to-show', () => win.showInactive());

    tray = new Tray(ICON);
    tray.setToolTip('Ziiur DevTools');
    tray.setContextMenu(buildMenu());
    tray.on('balloon-click', () => openVersion(balloonVersion));
    setTimeout(() => updates.tick(), 60 * 1000);
    setInterval(() => updates.tick(), 60 * 60 * 1000);
    setTimeout(() => welcome().then(offerStart).catch(() => {}), 4000);

    windows = createWindows();
    app.on('will-quit', () => windows.stop());
    // Keeps trying: the port can still be taken for a moment, for example by the previous copy.
    const listen = async () => {
      try {
        await startServer({ store, onDisplay: send, locate: (evt) => windows.locate(evt), port: PORT });
        send(store.display());
      } catch (e) {
        send({ mood: 'needs-you', title: tr('boot.title'), line: e.code === 'EADDRINUSE' ? tr('boot.port', PORT) : tr('boot.server'), project: '', alert: false, waiting: 0 });
        setTimeout(listen, 3000);
      }
    };
    await listen();

    setInterval(checkConsoles, 2000);

    let shown = store.display();
    setInterval(() => {
      const next = store.tick(Date.now());
      if (next !== shown) send(next);
      shown = next;
    }, 5000);
  });

  app.on('window-all-closed', () => app.quit());
}
