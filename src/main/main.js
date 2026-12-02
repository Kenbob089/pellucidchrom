'use strict';
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const {
  app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu,
  nativeTheme, protocol, net, dialog, clipboard,
} = require('electron');
const { SEARCH_ENGINES, HOME, resolveInput, realUrl, describeUrl } = require('./urls');
const { JsonStore } = require('./store');

const APP_NAME = 'Pellucid';
app.setName(APP_NAME);

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const SRC = path.join(__dirname, '..');
const PRELOAD = path.join(__dirname, 'preload.js');
const ICON = path.join(SRC, '..', 'build', 'icon.png');

const TOOLBAR_H = 52;
const TABBAR_H = 36;
const FIND_H = 40;
const SIDEBAR_W = 264;
const GAP = 8;
const RADIUS = 10;

protocol.registerSchemesAsPrivileged([
  { scheme: 'pellucid', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

if (!app.requestSingleInstanceLock()) { app.quit(); }

// ---------------------------------------------------------------- state
const DEFAULT_SETTINGS = {
  theme: 'system',            // system | light | dark
  searchEngine: 'duckduckgo',
  wallpaper: 'aurora',
  glass: 70,                  // reserved for the liquid-glass pass
  restoreSession: true,
};
let settings, bookmarks, history, sessionStore;
const wins = new Set();
const registry = new Map();   // webContents.id -> Win
const downloads = [];
let dlSeq = 1;

function cleanUA(ua) {
  return ua.replace(/\sElectron\/\S+/i, '').replace(/\spellucid\/\S+/i, '');
}
if ('userAgentFallback' in app) app.userAgentFallback = cleanUA(app.userAgentFallback);

// ---------------------------------------------------------------- sessions
const preparedSessions = new WeakSet();
const permissionCache = new Map();
const ASK_PERMS = { media: 'camera or microphone', geolocation: 'location', notifications: 'send notifications' };
const SAFE_PERMS = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);

function originOf(url) { try { return new URL(url).origin; } catch (_) { return ''; } }

function setupSession(ses) {
  if (preparedSessions.has(ses)) return;
  preparedSessions.add(ses);
  ses.setUserAgent(cleanUA(ses.getUserAgent()));

  ses.protocol.handle('pellucid', handlePellucid);

  ses.setPermissionRequestHandler(async (wc, perm, cb, details) => {
    if (SAFE_PERMS.has(perm)) return cb(true);
    if (!ASK_PERMS[perm]) return cb(false);
    const origin = originOf(details.requestingUrl || wc.getURL());
    const key = origin + '|' + perm;
    if (permissionCache.has(key)) return cb(permissionCache.get(key));
    const parent = BrowserWindow.getFocusedWindow() || undefined;
    const r = await dialog.showMessageBox(parent, {
      type: 'question', buttons: ['Don’t Allow', 'Allow'], defaultId: 0, cancelId: 0,
      message: `“${origin}” wants to use your ${ASK_PERMS[perm]}.`,
    });
    permissionCache.set(key, r.response === 1);
    cb(r.response === 1);
  });
  ses.setPermissionCheckHandler((wc, perm, origin) => {
    if (SAFE_PERMS.has(perm)) return true;
    return permissionCache.get(originOf(origin) + '|' + perm) === true;
  });

  ses.on('will-download', (e, item) => {
    const dir = app.getPath('downloads');
    const ext = path.extname(item.getFilename());
    const base = path.basename(item.getFilename(), ext);
    let target = path.join(dir, item.getFilename());
    for (let n = 1; fs.existsSync(target); n++) target = path.join(dir, `${base} (${n})${ext}`);
    item.setSavePath(target);
    const rec = { id: dlSeq++, name: path.basename(target), path: target, received: 0, total: item.getTotalBytes(), state: 'progressing' };
    downloads.unshift(rec);
    item.on('updated', (_e, state) => {
      rec.received = item.getReceivedBytes(); rec.total = item.getTotalBytes();
      rec.state = state === 'interrupted' ? 'interrupted' : (item.isPaused() ? 'paused' : 'progressing');
      broadcast('downloads', summarizeDownloads());
    });
    item.once('done', (_e, state) => { rec.state = state; broadcast('downloads', summarizeDownloads()); });
    broadcast('downloads', summarizeDownloads());
  });
}

function summarizeDownloads() {
  return { active: downloads.filter((d) => d.state === 'progressing').length, total: downloads.length };
}

function handlePellucid(req) {
  const u = new URL(req.url);
  const host = u.hostname;
  let base; let rel;
  if (host === 'app') { base = path.join(SRC, 'ui'); rel = u.pathname === '/' ? '/index.html' : u.pathname; }
  else if (['newtab', 'settings', 'error', 'history'].includes(host)) {
    base = path.join(SRC, 'pages'); rel = u.pathname === '/' ? `/${host}.html` : u.pathname;
  } else return new Response('Not found', { status: 404 });
  const file = path.normalize(path.join(base, decodeURIComponent(rel)));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

// ---------------------------------------------------------------- helpers
function broadcast(channel, payload) { for (const w of wins) w.sendAll(channel, payload); }

function recordVisit(w, tab) {
  if (w.private) return;
  const url = realUrl(tab.url);
  if (!/^https?:/i.test(url)) return;
  const list = history.data;
  let h = list.find((x) => x.url === url);
  if (h) { h.visits++; h.ts = Date.now(); if (tab.title) h.title = tab.title; list.splice(list.indexOf(h), 1); }
  else h = { url, title: tab.title || url, ts: Date.now(), visits: 1 };
  list.unshift(h);
  if (list.length > 4000) list.length = 4000;
  history.save();
  broadcast('data', null);
}

function unique(arr) { return Array.from(new Set(arr)); }

// ---------------------------------------------------------------- window controller
class Win {
  constructor(opts = {}) {
    this.private = !!opts.private;
    this.tabs = [];
    this.activeId = null;
    this.nextId = 1;
    this.closedTabs = [];
    this.sidebarOpen = false;
    this.sidebarMode = 'bookmarks';
    this.findOpen = false;
    this.htmlFullscreen = false;
    this.partition = this.private ? `private-${Date.now()}-${Math.random().toString(36).slice(2)}` : 'persist:pellucid';
    this.ses = session.fromPartition(this.partition);
    setupSession(this.ses);

    const o = {
      width: 1320, height: 860, minWidth: 720, minHeight: 480, show: false,
      title: APP_NAME, icon: ICON, backgroundColor: '#00000000',
    };
    if (isMac) {
      Object.assign(o, { titleBarStyle: 'hidden', trafficLightPosition: { x: 18, y: 18 }, vibrancy: 'under-window', visualEffectState: 'active' });
    } else {
      o.frame = false;
      if (isWin) o.backgroundMaterial = 'mica';
      else o.backgroundColor = nativeTheme.shouldUseDarkColors ? '#22252b' : '#e9ebef';
    }
    this.win = new BrowserWindow(o);
    this.win.setMenuBarVisibility(false);

    this.chrome = this.makeView('pellucid://app/index.html', { transparent: true });
    this.sidebar = null;
    this.win.contentView.addChildView(this.chrome);

    const relayout = () => { this.layout(); this.push(); };
    this.win.on('resize', relayout);
    for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur']) this.win.on(ev, () => this.push());
    this.win.on('close', () => { for (const t of this.tabs) { try { t.wc.close(); } catch (_) { /* gone */ } } });
    this.win.on('closed', () => { wins.delete(this); });
    this.win.once('ready-to-show', () => this.win.show());

    wins.add(this);
    const urls = opts.urls && opts.urls.length ? opts.urls : [HOME];
    urls.forEach((u, i) => this.addTab(u, { activate: i === urls.length - 1 }));
    this.layout();
  }

  // ---- views
  makeView(url, { transparent = false } = {}) {
    const v = new WebContentsView({
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    if (transparent) v.setBackgroundColor('#00000000');
    const id = v.webContents.id;
    registry.set(id, this);
    v.webContents.once('destroyed', () => registry.delete(id));
    if (url) v.webContents.loadURL(url);
    return v;
  }

  get chromeHeight() { return TOOLBAR_H + TABBAR_H + (this.findOpen ? FIND_H : 0); }

  layout() {
    if (this.win.isDestroyed()) return;
    const [w, h] = this.win.getContentSize();
    const full = this.htmlFullscreen;
    const ch = this.chromeHeight;
    this.chrome.setBounds({ x: 0, y: 0, width: w, height: full ? 0 : ch });
    this.chrome.setVisible(!full);
    let left = GAP;
    if (this.sidebar) {
      this.sidebar.setVisible(this.sidebarOpen && !full);
      this.sidebar.setBounds({ x: GAP, y: ch, width: SIDEBAR_W, height: Math.max(0, h - ch - GAP) });
    }
    if (this.sidebarOpen && !full) left += SIDEBAR_W + GAP;
    const b = full ? { x: 0, y: 0, width: w, height: h }
      : { x: left, y: ch, width: Math.max(0, w - left - GAP), height: Math.max(0, h - ch - GAP) };
    for (const t of this.tabs) {
      t.view.setBounds(b);
      if (typeof t.view.setBorderRadius === 'function') t.view.setBorderRadius(full ? 0 : RADIUS);
    }
  }

  get active() { return this.tabs.find((t) => t.id === this.activeId) || null; }

  // ---- tabs
  addTab(input, { activate = true, openerId = null, focusAddress = false } = {}) {
    const id = this.nextId++;
    const view = new WebContentsView({
      webPreferences: { partition: this.partition, preload: PRELOAD, contextIsolation: true, sandbox: true, spellcheck: true },
    });
    view.setBackgroundColor('#ffffff');
    const wcId = view.webContents.id;
    registry.set(wcId, this);
    view.webContents.once('destroyed', () => registry.delete(wcId));
    const tab = { id, view, wc: view.webContents, title: '', url: '', favicon: null, loading: false, audible: false, muted: false, openerId };
    const opener = openerId ? this.tabs.findIndex((t) => t.id === openerId) : -1;
    if (opener >= 0) this.tabs.splice(opener + 1, 0, tab); else this.tabs.push(tab);
    this.win.contentView.addChildView(view);
    view.setVisible(false);
    this.wire(tab);
    tab.wc.loadURL(resolveInput(input, settings.data.searchEngine));
    this.layout();
    if (activate) this.activate(id, { focusAddress });
    else this.push();
    return tab;
  }

  wire(tab) {
    const wc = tab.wc;
    const push = () => this.push();
    wc.on('page-title-updated', (_e, title) => { tab.title = title; push(); });
    wc.on('did-start-loading', () => { tab.loading = true; push(); });
    wc.on('did-stop-loading', () => { tab.loading = false; push(); });
    wc.on('did-navigate', (_e, url) => { tab.url = url; tab.favicon = null; push(); recordVisit(this, tab); });
    wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) { tab.url = url; push(); } });
    wc.on('page-favicon-updated', (_e, favs) => { tab.favicon = favs[0] || null; push(); });
    const audio = () => { tab.audible = wc.isCurrentlyAudible(); push(); };
    wc.on('media-started-playing', audio);
    wc.on('media-paused', audio);
    wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
      if (!isMain || code === -3 || code === 0) return; // -3 = aborted
      wc.loadURL(`pellucid://error?code=${code}&desc=${encodeURIComponent(desc)}&url=${encodeURIComponent(url)}`);
    });
    wc.on('focus', () => { /* reserved: dismiss overlays in the glass pass */ });

    wc.setWindowOpenHandler(({ url, disposition, features }) => {
      if (/^(mailto|tel):/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
      if (disposition === 'new-window' && features) {
        return { action: 'allow' }; // keep window.opener for sign-in popups
      }
      this.addTab(url, { activate: disposition !== 'background-tab', openerId: tab.id });
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, url) => {
      if (/^(mailto|tel):/i.test(url)) { e.preventDefault(); shell.openExternal(url); }
    });
    wc.on('enter-html-full-screen', () => { this.htmlFullscreen = true; this.win.setFullScreen(true); this.layout(); });
    wc.on('leave-html-full-screen', () => { this.htmlFullscreen = false; this.win.setFullScreen(false); this.layout(); });
    wc.on('found-in-page', (_e, r) => this.chrome.webContents.send('find-result', { active: r.activeMatchOrdinal, total: r.matches }));
    wc.on('context-menu', (_e, params) => this.contextMenu(tab, params));
  }

  activate(id, { focusAddress = false } = {}) {
    if (!this.tabs.some((t) => t.id === id)) return;
    if (this.findOpen) this.closeFind();
    this.activeId = id;
    for (const t of this.tabs) t.view.setVisible(t.id === id);
    this.layout();
    const t = this.active;
    this.push();
    if (focusAddress || /^pellucid:\/\/newtab/.test(t.url || HOME)) {
      this.chrome.webContents.focus();
      this.chrome.webContents.send('focus-address');
    } else t.wc.focus();
  }

  closeTab(id) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = this.tabs[idx];
    const url = realUrl(tab.url);
    if (!this.private && /^https?:/i.test(url)) this.closedTabs.push(url);
    this.tabs.splice(idx, 1);
    this.win.contentView.removeChildView(tab.view);
    try { tab.wc.close(); } catch (_) { /* gone */ }
    if (!this.tabs.length) { this.win.close(); return; }
    if (this.activeId === id) {
      const next = this.tabs.find((t) => t.id === tab.openerId) || this.tabs[Math.min(idx, this.tabs.length - 1)];
      this.activate(next.id);
    } else this.push();
  }

  reopenTab() { const u = this.closedTabs.pop(); if (u) this.addTab(u); }

  reorder(ids) {
    const byId = new Map(this.tabs.map((t) => [t.id, t]));
    const next = unique(ids).map((i) => byId.get(i)).filter(Boolean);
    if (next.length === this.tabs.length) { this.tabs = next; this.push(); }
  }

  cycle(delta) {
    const i = this.tabs.findIndex((t) => t.id === this.activeId);
    if (i < 0) return;
    this.activate(this.tabs[(i + delta + this.tabs.length) % this.tabs.length].id);
  }

  selectIndex(n) {
    const t = n >= 9 ? this.tabs[this.tabs.length - 1] : this.tabs[n - 1];
    if (t) this.activate(t.id);
  }

  navigate(input, tab = this.active) {
    if (!tab) return;
    tab.wc.loadURL(resolveInput(input, settings.data.searchEngine));
    if (tab === this.active) tab.wc.focus();
  }

  nav(action) {
    const t = this.active; if (!t) return;
    const wc = t.wc; const nh = wc.navigationHistory;
    switch (action) {
      case 'back': (nh ? nh.canGoBack() : wc.canGoBack()) && (nh ? nh.goBack() : wc.goBack()); break;
      case 'forward': (nh ? nh.canGoForward() : wc.canGoForward()) && (nh ? nh.goForward() : wc.goForward()); break;
      case 'reload': {
        const orig = realUrl(t.url);
        if (/^pellucid:\/\/error/.test(wc.getURL()) && orig) wc.loadURL(orig); else wc.reload();
        break;
      }
      case 'hardReload': wc.reloadIgnoringCache(); break;
      case 'stop': wc.stop(); break;
      default: break;
    }
  }

  // ---- sidebar & find
  toggleSidebar(mode) {
    if (!this.sidebar) {
      this.sidebar = this.makeView('pellucid://app/sidebar.html', { transparent: true });
      this.win.contentView.addChildView(this.sidebar);
    }
    if (mode && this.sidebarOpen && this.sidebarMode !== mode) this.sidebarMode = mode;
    else { this.sidebarOpen = !this.sidebarOpen; if (mode) this.sidebarMode = mode; }
    this.layout();
    this.sidebar.webContents.send('mode', this.sidebarMode);
    this.push();
  }

  openFind() {
    this.findOpen = true; this.layout(); this.push();
    this.chrome.webContents.focus();
    this.chrome.webContents.send('open-find');
  }
  closeFind() {
    this.findOpen = false;
    const t = this.active; if (t) { t.wc.stopFindInPage('clearSelection'); t.wc.focus(); }
    this.layout(); this.push();
  }

  // ---- state
  snapshot() {
    const a = this.active;
    const tabs = this.tabs.map((t) => {
      const d = describeUrl(t.url);
      const nh = t.wc.navigationHistory;
      return {
        id: t.id, title: t.title || d.display || 'New Tab', url: d.full, display: d.display, security: d.security,
        favicon: t.favicon, loading: t.loading, audible: t.audible, muted: t.muted,
        canBack: nh ? nh.canGoBack() : t.wc.canGoBack(), canForward: nh ? nh.canGoForward() : t.wc.canGoForward(),
      };
    });
    const url = a ? realUrl(a.url) : '';
    return {
      platform: process.platform, private: this.private, activeId: this.activeId, tabs,
      sidebarOpen: this.sidebarOpen, findOpen: this.findOpen,
      maximized: this.win.isMaximized(), fullscreen: this.win.isFullScreen(), focused: this.win.isFocused(),
      bookmarked: !!url && bookmarks.data.some((b) => b.url === url),
      settings: settings.data, engines: Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([k, v]) => [k, v.name])),
    };
  }

  push() {
    if (this.win.isDestroyed() || this.chrome.webContents.isDestroyed()) return;
    this.chrome.webContents.send('state', this.snapshot());
  }

  sendAll(channel, payload) {
    const views = [this.chrome, this.sidebar, ...this.tabs.map((t) => t.view)].filter(Boolean);
    for (const v of views) { if (!v.webContents.isDestroyed()) v.webContents.send(channel, payload); }
  }

  // ---- bookmarks
  toggleBookmark() {
    const t = this.active; if (!t) return;
    const url = realUrl(t.url);
    if (!/^https?:/i.test(url)) return;
    const i = bookmarks.data.findIndex((b) => b.url === url);
    if (i >= 0) bookmarks.data.splice(i, 1);
    else bookmarks.data.unshift({ url, title: t.title || url, ts: Date.now() });
    bookmarks.save(); broadcast('data', null); this.push();
  }

  // ---- native menus
  tabMenu(id) {
    const t = this.tabs.find((x) => x.id === id); if (!t) return;
    const idx = this.tabs.indexOf(t);
    Menu.buildFromTemplate([
      { label: 'Reload Tab', click: () => t.wc.reload() },
      { label: 'Duplicate Tab', click: () => this.addTab(realUrl(t.url) || HOME, { openerId: t.id }) },
      { label: t.muted ? 'Unmute Tab' : 'Mute Tab', click: () => { t.muted = !t.muted; t.wc.setAudioMuted(t.muted); this.push(); } },
      { type: 'separator' },
      { label: 'Close Tab', click: () => this.closeTab(t.id) },
      { label: 'Close Other Tabs', enabled: this.tabs.length > 1, click: () => this.tabs.filter((x) => x !== t).forEach((x) => this.closeTab(x.id)) },
      { label: 'Close Tabs to the Right', enabled: idx < this.tabs.length - 1, click: () => this.tabs.slice(idx + 1).forEach((x) => this.closeTab(x.id)) },
      { type: 'separator' },
      { label: 'Reopen Closed Tab', enabled: this.closedTabs.length > 0, click: () => this.reopenTab() },
    ]).popup({ window: this.win });
  }

  appMenu() {
    const m = (label, cmd, accel) => ({ label, accelerator: accel, click: () => run(cmd, this) });
    const dl = downloads.slice(0, 6).map((d) => ({
      label: `${d.name}${d.state === 'progressing' ? '  — downloading…' : ''}`,
      click: () => shell.showItemInFolder(d.path),
    }));
    Menu.buildFromTemplate([
      m('New Tab', 'newTab'), m('New Window', 'newWindow'), m('New Private Window', 'newPrivate'),
      { type: 'separator' },
      m(this.active && bookmarks.data.some((b) => b.url === realUrl(this.active.url)) ? 'Remove Bookmark' : 'Bookmark This Page', 'bookmark'),
      m(this.sidebarOpen ? 'Hide Sidebar' : 'Show Sidebar', 'sidebar'),
      m('Show History', 'history'),
      { label: 'Downloads', submenu: dl.length ? dl : [{ label: 'No downloads', enabled: false }] },
      { type: 'separator' },
      m('Find in Page…', 'find'), m('Zoom In', 'zoomIn'), m('Zoom Out', 'zoomOut'), m('Actual Size', 'zoomReset'),
      { type: 'separator' },
      m('Settings…', 'settings'), m('Developer Tools', 'devtools'),
    ]).popup({ window: this.win });
  }

  contextMenu(tab, p) {
    const wc = tab.wc; const t = [];
    if (p.linkURL) {
      t.push({ label: 'Open Link in New Tab', click: () => this.addTab(p.linkURL, { activate: false, openerId: tab.id }) });
      t.push({ label: 'Copy Link', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
    }
    if (p.mediaType === 'image' && p.srcURL) {
      t.push({ label: 'Open Image in New Tab', click: () => this.addTab(p.srcURL, { openerId: tab.id }) });
      t.push({ label: 'Save Image…', click: () => wc.downloadURL(p.srcURL) });
      t.push({ label: 'Copy Image Address', click: () => clipboard.writeText(p.srcURL) }, { type: 'separator' });
    }
    if (p.isEditable) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 4)) t.push({ label: s, click: () => wc.replaceMisspelling(s) });
      if (p.misspelledWord) t.push({ type: 'separator' });
      t.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' });
    } else if (p.selectionText) {
      const q = p.selectionText.trim().slice(0, 80);
      t.push({ role: 'copy' });
      t.push({ label: `Search for “${q.length > 28 ? q.slice(0, 28) + '…' : q}”`, click: () => this.addTab(q, { openerId: tab.id }) }, { type: 'separator' });
    }
    const nh = wc.navigationHistory;
    t.push(
      { label: 'Back', enabled: nh ? nh.canGoBack() : wc.canGoBack(), click: () => this.nav('back') },
      { label: 'Forward', enabled: nh ? nh.canGoForward() : wc.canGoForward(), click: () => this.nav('forward') },
      { label: 'Reload', click: () => this.nav('reload') },
      { type: 'separator' },
      { label: 'View Source', click: () => this.addTab('view-source:' + wc.getURL(), { openerId: tab.id }) },
      { label: 'Inspect Element', click: () => wc.inspectElement(p.x, p.y) },
    );
    Menu.buildFromTemplate(t).popup({ window: this.win });
  }
}

// ---------------------------------------------------------------- commands
function focusedWin() {
  const bw = BrowserWindow.getFocusedWindow();
  for (const w of wins) if (w.win === bw) return w;
  return [...wins][wins.size - 1] || null;
}

function openSingletonTab(w, url) {
  const t = w.tabs.find((x) => x.url === url);
  if (t) w.activate(t.id); else w.addTab(url);
}

function run(cmd, w = focusedWin()) {
  if (cmd === 'newWindow') return new Win();
  if (cmd === 'newPrivate') return new Win({ private: true });
  if (!w) return null;
  const t = w.active;
  switch (cmd) {
    case 'newTab': w.addTab('', { focusAddress: true }); break;
    case 'closeTab': if (t) w.closeTab(t.id); break;
    case 'reopenTab': w.reopenTab(); break;
    case 'reload': w.nav('reload'); break;
    case 'hardReload': w.nav('hardReload'); break;
    case 'back': w.nav('back'); break;
    case 'forward': w.nav('forward'); break;
    case 'focusAddress': w.chrome.webContents.focus(); w.chrome.webContents.send('focus-address'); break;
    case 'find': w.openFind(); break;
    case 'zoomIn': if (t) t.wc.setZoomLevel(Math.min(5, t.wc.getZoomLevel() + 0.5)); break;
    case 'zoomOut': if (t) t.wc.setZoomLevel(Math.max(-5, t.wc.getZoomLevel() - 0.5)); break;
    case 'zoomReset': if (t) t.wc.setZoomLevel(0); break;
    case 'sidebar': w.toggleSidebar(); break;
    case 'bookmarks': w.toggleSidebar('bookmarks'); break;
    case 'history': w.toggleSidebar('history'); break;
    case 'bookmark': w.toggleBookmark(); break;
    case 'devtools': if (t) t.wc.toggleDevTools(); break;
    case 'settings': openSingletonTab(w, 'pellucid://settings'); break;
    case 'nextTab': w.cycle(1); break;
    case 'prevTab': w.cycle(-1); break;
    case 'copyUrl': if (t) clipboard.writeText(realUrl(t.url)); break;
    case 'about': dialog.showMessageBox(w.win, {
      type: 'info', message: `${APP_NAME} ${app.getVersion()}`,
      detail: `Chromium ${process.versions.chrome}\nElectron ${process.versions.electron}`,
    }); break;
    case 'setDefault':
      app.setAsDefaultProtocolClient('http'); app.setAsDefaultProtocolClient('https'); break;
    default: break;
  }
  return null;
}

function buildAppMenu() {
  const c = (label, cmd, accelerator) => ({ label, accelerator, click: () => run(cmd) });
  const tabNums = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    label: `Select Tab ${n}`, accelerator: `CmdOrCtrl+${n}`, visible: false, click: () => { const w = focusedWin(); if (w) w.selectIndex(n); },
  }));
  const template = [
    ...(isMac ? [{
      label: APP_NAME,
      submenu: [
        c(`About ${APP_NAME}`, 'about'), { type: 'separator' },
        c('Settings…', 'settings', 'Cmd+,'), { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
      ],
    }] : []),
    {
      label: 'File',
      submenu: [
        c('New Tab', 'newTab', 'CmdOrCtrl+T'), c('New Window', 'newWindow', 'CmdOrCtrl+N'),
        c('New Private Window', 'newPrivate', 'CmdOrCtrl+Shift+N'),
        c('Open Location…', 'focusAddress', 'CmdOrCtrl+L'), { type: 'separator' },
        c('Close Tab', 'closeTab', 'CmdOrCtrl+W'),
        { label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W', click: () => { const w = focusedWin(); if (w) w.win.close(); } },
        c('Reopen Closed Tab', 'reopenTab', 'CmdOrCtrl+Shift+T'),
        ...(isMac ? [] : [{ type: 'separator' }, c('Settings…', 'settings', 'Ctrl+,'), { role: 'quit' }]),
      ],
    },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      { role: 'selectAll' }, { type: 'separator' }, c('Find…', 'find', 'CmdOrCtrl+F'),
    ] },
    {
      label: 'View',
      submenu: [
        c('Reload Page', 'reload', 'CmdOrCtrl+R'), c('Reload Without Cache', 'hardReload', 'CmdOrCtrl+Shift+R'), { type: 'separator' },
        c('Toggle Sidebar', 'sidebar', 'CmdOrCtrl+Shift+L'), c('Zoom In', 'zoomIn', 'CmdOrCtrl+Plus'),
        c('Zoom Out', 'zoomOut', 'CmdOrCtrl+-'), c('Actual Size', 'zoomReset', 'CmdOrCtrl+0'), { type: 'separator' },
        { role: 'togglefullscreen' }, c('Developer Tools', 'devtools', 'CmdOrCtrl+Alt+I'),
      ],
    },
    {
      label: 'History',
      submenu: [
        c('Back', 'back', isMac ? 'Cmd+[' : 'Alt+Left'), c('Forward', 'forward', isMac ? 'Cmd+]' : 'Alt+Right'),
        { type: 'separator' }, c('Show History', 'history', 'CmdOrCtrl+Y'),
      ],
    },
    {
      label: 'Bookmarks',
      submenu: [c('Bookmark This Page', 'bookmark', 'CmdOrCtrl+D'), c('Show Bookmarks', 'bookmarks', 'CmdOrCtrl+Shift+B')],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' }, c('Next Tab', 'nextTab', 'Ctrl+Tab'), c('Previous Tab', 'prevTab', 'Ctrl+Shift+Tab'),
        c('Next Tab', 'nextTab', 'CmdOrCtrl+Shift+]'), c('Previous Tab', 'prevTab', 'CmdOrCtrl+Shift+['), ...tabNums,
      ],
    },
    { label: 'Help', submenu: [c('Set as Default Browser', 'setDefault'), ...(isMac ? [] : [c(`About ${APP_NAME}`, 'about')])] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- IPC
function hostOfSender(e) {
  try {
    const f = e.senderFrame; if (!f || f !== e.sender.mainFrame) return null;
    const u = new URL(f.url);
    return u.protocol === 'pellucid:' ? u.hostname : null;
  } catch (_) { return null; }
}
const APP_ONLY = ['app'];
const ANY_INTERNAL = ['app', 'newtab', 'settings', 'error', 'history'];
function handle(channel, hosts, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    if (!hosts.includes(hostOfSender(e))) throw new Error('forbidden');
    const w = registry.get(e.sender.id);
    if (!w) throw new Error('no window');
    return fn(w, e, ...args);
  });
}
const str = (v, max = 2048) => String(v == null ? '' : v).slice(0, max);

function applySettings(patch) {
  const s = settings.data;
  if (['system', 'light', 'dark'].includes(patch.theme)) s.theme = patch.theme;
  if (SEARCH_ENGINES[patch.searchEngine]) s.searchEngine = patch.searchEngine;
  if (typeof patch.wallpaper === 'string') s.wallpaper = patch.wallpaper.slice(0, 24);
  if (Number.isFinite(patch.glass)) s.glass = Math.max(0, Math.min(100, patch.glass));
  if (typeof patch.restoreSession === 'boolean') s.restoreSession = patch.restoreSession;
  nativeTheme.themeSource = s.theme;
  settings.save();
  broadcast('settings', s);
  for (const w of wins) w.push();
}

function registerIpc() {
  handle('state:get', APP_ONLY, (w) => w.snapshot());
  handle('tab:new', APP_ONLY, (w, e, url) => { w.addTab(str(url), { focusAddress: !url }); });
  handle('tab:close', APP_ONLY, (w, e, id) => w.closeTab(id));
  handle('tab:activate', APP_ONLY, (w, e, id) => w.activate(id));
  handle('tab:reorder', APP_ONLY, (w, e, ids) => Array.isArray(ids) && w.reorder(ids));
  handle('tab:menu', APP_ONLY, (w, e, id) => w.tabMenu(id));
  handle('tab:mute', APP_ONLY, (w, e, id) => {
    const t = w.tabs.find((x) => x.id === id); if (t) { t.muted = !t.muted; t.wc.setAudioMuted(t.muted); w.push(); }
  });
  handle('nav', APP_ONLY, (w, e, action) => w.nav(str(action, 16)));
  handle('go', ANY_INTERNAL, (w, e, input) => {
    const own = w.tabs.find((t) => t.wc.id === e.sender.id);
    w.navigate(str(input), own || w.active);
  });
  handle('open', ANY_INTERNAL, (w, e, url, newTab) => {
    if (newTab) w.addTab(str(url), { openerId: w.activeId }); else w.navigate(str(url));
  });
  handle('win', APP_ONLY, (w, e, action) => {
    const bw = w.win;
    if (action === 'close') bw.close();
    else if (action === 'min') bw.minimize();
    else if (action === 'max') { if (bw.isMaximized()) bw.unmaximize(); else bw.maximize(); }
  });
  handle('cmd', APP_ONLY, (w, e, name) => run(str(name, 32), w));
  handle('menu', APP_ONLY, (w) => w.appMenu());
  handle('find:query', APP_ONLY, (w, e, text, opts = {}) => {
    const t = w.active; if (!t) return;
    const q = str(text, 200);
    if (!q) { t.wc.stopFindInPage('clearSelection'); w.chrome.webContents.send('find-result', { active: 0, total: 0 }); return; }
    t.wc.findInPage(q, { forward: opts.forward !== false, findNext: !!opts.findNext });
  });
  handle('find:close', APP_ONLY, (w) => w.closeFind());
  handle('sidebar:mode', APP_ONLY, (w) => w.sidebarMode);

  handle('bookmarks:list', ANY_INTERNAL, () => bookmarks.data);
  handle('bookmarks:remove', ANY_INTERNAL, (w, e, url) => {
    bookmarks.data = bookmarks.data.filter((b) => b.url !== url); bookmarks.save(); broadcast('data', null);
    for (const x of wins) x.push();
  });
  handle('history:list', ANY_INTERNAL, (w, e, q) => {
    const needle = str(q, 100).toLowerCase();
    return history.data.filter((h) => !needle || h.url.toLowerCase().includes(needle) || (h.title || '').toLowerCase().includes(needle)).slice(0, 400);
  });
  handle('history:remove', ANY_INTERNAL, (w, e, url) => {
    history.data = history.data.filter((h) => h.url !== url); history.save(); broadcast('data', null);
  });
  handle('history:clear', ANY_INTERNAL, () => { history.data = []; history.save(); broadcast('data', null); });
  handle('topsites', ['newtab'], () => history.data.slice().sort((a, b) => b.visits - a.visits).slice(0, 8)
    .map((h) => ({ url: h.url, title: h.title, host: new URL(h.url).hostname.replace(/^www\./, '') })));

  handle('settings:get', ANY_INTERNAL, () => ({ settings: settings.data, engines: Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([k, v]) => [k, v.name])) }));
  handle('settings:set', ['settings', 'app'], (w, e, patch) => { applySettings(patch || {}); });
  handle('about', ['settings'], () => ({ name: APP_NAME, version: app.getVersion(), chromium: process.versions.chrome, electron: process.versions.electron }));
  handle('default-browser', ['settings'], () => { app.setAsDefaultProtocolClient('http'); app.setAsDefaultProtocolClient('https'); });
  handle('downloads:list', ANY_INTERNAL, () => downloads.slice(0, 50).map((d) => ({ id: d.id, name: d.name, received: d.received, total: d.total, state: d.state })));
  handle('downloads:show', ANY_INTERNAL, (w, e, id) => { const d = downloads.find((x) => x.id === id); if (d) shell.showItemInFolder(d.path); });
}

// ---------------------------------------------------------------- lifecycle
function urlsFromArgv(argv) { return argv.filter((a) => /^https?:\/\//i.test(a)); }

function openUrls(urls) {
  const w = focusedWin();
  if (!w) { new Win({ urls }); return; }
  urls.forEach((u) => w.addTab(u));
  if (w.win.isMinimized()) w.win.restore();
  w.win.focus();
}

function saveSession() {
  const list = [...wins].filter((w) => !w.private)
    .map((w) => ({ urls: w.tabs.map((t) => realUrl(t.url)).filter((u) => u && !/^pellucid:\/\/(error)/.test(u)) }))
    .filter((w) => w.urls.length);
  if (list.length) { sessionStore.data.windows = list; sessionStore.flush(); }
}

app.on('second-instance', (_e, argv) => {
  const urls = urlsFromArgv(argv);
  if (urls.length) openUrls(urls);
  else { const w = focusedWin(); if (w) { if (w.win.isMinimized()) w.win.restore(); w.win.focus(); } else new Win(); }
});
app.on('open-url', (e, url) => { e.preventDefault(); if (app.isReady()) openUrls([url]); else app.once('ready', () => openUrls([url])); });
app.on('before-quit', () => { saveSession(); bookmarks.flush(); history.flush(); settings.flush(); });
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
app.on('activate', () => { if (!wins.size) new Win(); });

app.whenReady().then(() => {
  const dir = app.getPath('userData');
  settings = new JsonStore(path.join(dir, 'settings.json'), DEFAULT_SETTINGS);
  bookmarks = new JsonStore(path.join(dir, 'bookmarks.json'), []);
  history = new JsonStore(path.join(dir, 'history.json'), []);
  sessionStore = new JsonStore(path.join(dir, 'session.json'), { windows: [] });

  nativeTheme.themeSource = settings.data.theme;
  setupSession(session.defaultSession);
  registerIpc();
  buildAppMenu();

  const argvUrls = urlsFromArgv(process.argv.slice(1));
  const saved = settings.data.restoreSession ? sessionStore.data.windows : [];
  if (argvUrls.length) new Win({ urls: argvUrls });
  else if (saved && saved.length) saved.forEach((s) => new Win({ urls: s.urls }));
  else new Win();
});
