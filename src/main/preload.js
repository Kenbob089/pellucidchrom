'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Only Pellucid's own pages get the bridge. The main process re-checks the
// sender's origin on every call, so this is defence in depth, not the gate.
if (location.protocol === 'pellucid:') {
  const inv = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
  const on = (ch) => (cb) => {
    const fn = (_e, p) => cb(p);
    ipcRenderer.on(ch, fn);
    return () => ipcRenderer.removeListener(ch, fn);
  };
  contextBridge.exposeInMainWorld('pellucid', {
    platform: process.platform,
    // window chrome
    getState: () => inv('state:get'),
    onState: on('state'),
    onFocusAddress: on('focus-address'),
    onOpenFind: on('open-find'),
    onFindResult: on('find-result'),
    newTab: (url) => inv('tab:new', url),
    closeTab: (id) => inv('tab:close', id),
    activateTab: (id) => inv('tab:activate', id),
    reorderTabs: (ids) => inv('tab:reorder', ids),
    tabMenu: (id) => inv('tab:menu', id),
    muteTab: (id) => inv('tab:mute', id),
    nav: (a) => inv('nav', a),
    win: (a) => inv('win', a),
    cmd: (n) => inv('cmd', n),
    menu: () => inv('menu'),
    findQuery: (t, o) => inv('find:query', t, o),
    findClose: () => inv('find:close'),
    // navigation (also used by the New Tab page)
    go: (input) => inv('go', input),
    open: (url, newTab) => inv('open', url, !!newTab),
    // data
    onData: on('data'),
    onSettings: on('settings'),
    onDownloads: on('downloads'),
    onMode: on('mode'),
    sidebarMode: () => inv('sidebar:mode'),
    bookmarks: () => inv('bookmarks:list'),
    removeBookmark: (u) => inv('bookmarks:remove', u),
    history: (q) => inv('history:list', q),
    removeHistory: (u) => inv('history:remove', u),
    clearHistory: () => inv('history:clear'),
    topSites: () => inv('topsites'),
    downloads: () => inv('downloads:list'),
    showDownload: (id) => inv('downloads:show', id),
    getSettings: () => inv('settings:get'),
    setSettings: (p) => inv('settings:set', p),
    about: () => inv('about'),
    makeDefault: () => inv('default-browser'),
  });
}
