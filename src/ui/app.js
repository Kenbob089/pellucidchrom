(() => {
  'use strict';
  const P = window.pellucid;
  const I = window.ICONS;
  const $ = (s) => document.querySelector(s);
  const addr = $('#addr');
  const tabsEl = $('#tabs');
  let S = null;
  let dragId = null;

  // ---------- static icons ----------
  $('#b-sidebar').innerHTML = I.sidebar;
  $('#b-back').innerHTML = I.back;
  $('#b-forward').innerHTML = I.forward;
  $('#b-star').innerHTML = I.star;
  $('#b-dl').innerHTML = I.download;
  $('#b-new').innerHTML = I.plus;
  $('#b-menu').innerHTML = I.dots;
  $('#find-prev').innerHTML = I.up;
  $('#find-next').innerHTML = I.down;

  // ---------- window controls (non-macOS): LEFT side, close / minimise / maximise ----------
  function buildLights() {
    const box = $('#lights');
    const defs = [
      ['close', 'Close', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>', 'close'],
      ['min', 'Minimise', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M5 12h14"/></svg>', 'min'],
      ['max', 'Maximise', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="13" height="13" rx="2"/></svg>', 'max'],
    ];
    for (const [cls, label, svg, action] of defs) {
      const b = document.createElement('button');
      b.className = 'light ' + cls; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = svg;
      b.addEventListener('click', () => P.win(action));
      box.appendChild(b);
    }
  }

  // ---------- rendering ----------
  function renderTabs() {
    if (dragId !== null) return;
    tabsEl.textContent = '';
    const narrow = S.tabs.length > 7;
    for (const t of S.tabs) {
      const el = document.createElement('div');
      el.className = 'tab' + (t.id === S.activeId ? ' active' : '') + (narrow ? ' narrow' : '');
      el.dataset.id = t.id; el.draggable = true; el.title = t.title;

      const fav = document.createElement('span'); fav.className = 'fav';
      if (t.loading) { const sp = document.createElement('span'); sp.className = 'spin'; fav.appendChild(sp); }
      else if (t.favicon) { const img = document.createElement('img'); img.src = t.favicon; img.alt = ''; img.onerror = () => { fav.innerHTML = I.globe; }; fav.appendChild(img); }
      else fav.innerHTML = I.globe;
      el.appendChild(fav);

      const title = document.createElement('span'); title.className = 'title'; title.textContent = t.title; el.appendChild(title);

      if (t.audible || t.muted) {
        const a = document.createElement('button'); a.className = 'aud'; a.innerHTML = t.muted ? I.muted : I.speaker;
        a.title = t.muted ? 'Unmute tab' : 'Mute tab';
        a.addEventListener('click', (e) => { e.stopPropagation(); P.muteTab(t.id); });
        a.addEventListener('mousedown', (e) => e.stopPropagation());
        el.appendChild(a);
      }
      const x = document.createElement('button'); x.className = 'x'; x.innerHTML = I.close; x.title = 'Close tab';
      x.addEventListener('click', (e) => { e.stopPropagation(); P.closeTab(t.id); });
      el.appendChild(x);

      el.addEventListener('mousedown', (e) => { if (e.button === 0 && !e.target.closest('.x,.aud')) P.activateTab(t.id); if (e.button === 1) { e.preventDefault(); P.closeTab(t.id); } });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); P.tabMenu(t.id); });
      el.addEventListener('dragstart', (e) => { dragId = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(t.id)); });
      el.addEventListener('dragover', (e) => {
        if (dragId === null) return; e.preventDefault();
        const r = el.getBoundingClientRect(); const before = e.clientX < r.left + r.width / 2;
        el.classList.toggle('drop-before', before && t.id !== dragId); el.classList.toggle('drop-after', !before && t.id !== dragId);
      });
      el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        const r = el.getBoundingClientRect(); const before = e.clientX < r.left + r.width / 2;
        const ids = S.tabs.map((x2) => x2.id).filter((i) => i !== dragId);
        const at = ids.indexOf(t.id) + (before ? 0 : 1);
        ids.splice(at, 0, dragId); dragId = null; P.reorderTabs(ids);
      });
      el.addEventListener('dragend', () => { dragId = null; render(); });
      tabsEl.appendChild(el);
    }
  }

  function renderAddress() {
    const t = S.tabs.find((x) => x.id === S.activeId);
    const sec = $('#sec');
    if (!t) return;
    if (document.activeElement !== addr) addr.value = t.display;
    sec.className = t.security === 'insecure' ? 'insecure' : '';
    sec.innerHTML = t.security === 'secure' ? I.lock : t.security === 'insecure' ? I.warn : t.security === 'internal' ? '' : I.globe;
    $('#pill').classList.toggle('loading', t.loading);
    $('#b-reload').innerHTML = t.loading ? I.stop : I.reload;
    $('#b-reload').title = t.loading ? 'Stop' : 'Reload';
    $('#b-back').disabled = !t.canBack;
    $('#b-forward').disabled = !t.canForward;
    $('#b-star').disabled = !/^https?:/i.test(t.url);
  }

  function render() {
    if (!S) return;
    const b = document.body;
    const mac = S.platform === 'darwin';
    b.classList.toggle('mac', mac);
    b.classList.toggle('custom-lights', !mac && !S.fullscreen);
    b.classList.toggle('fallback', S.platform === 'linux');
    b.classList.toggle('fullscreen', S.fullscreen);
    b.classList.toggle('blurred', !S.focused);
    b.classList.toggle('private', S.private);
    $('#b-sidebar').classList.toggle('on', S.sidebarOpen);
    $('#b-star').innerHTML = S.bookmarked ? I.starFill : I.star;
    $('#b-star').title = S.bookmarked ? 'Remove bookmark' : 'Bookmark this page';
    $('#findbar').hidden = !S.findOpen;
    renderTabs();
    renderAddress();
  }

  // ---------- events ----------
  $('#b-sidebar').addEventListener('click', () => P.cmd('sidebar'));
  $('#b-back').addEventListener('click', () => P.nav('back'));
  $('#b-forward').addEventListener('click', () => P.nav('forward'));
  $('#b-reload').addEventListener('click', () => {
    const t = S && S.tabs.find((x) => x.id === S.activeId);
    P.nav(t && t.loading ? 'stop' : 'reload');
  });
  $('#b-star').addEventListener('click', () => P.cmd('bookmark'));
  $('#b-dl').addEventListener('click', () => P.menu());           // downloads live in the menu for now
  $('#b-new').addEventListener('click', () => P.newTab());
  $('#b-menu').addEventListener('click', () => P.menu());
  $('#toolbar').addEventListener('dblclick', (e) => { if (e.target.id === 'toolbar' || e.target.id === 'omni') P.win('max'); });
  $('#tabbar').addEventListener('dblclick', (e) => { if (e.target.id === 'tabs' || e.target.id === 'tabbar') P.newTab(); });

  $('#pill').addEventListener('submit', (e) => { e.preventDefault(); const v = addr.value; addr.blur(); P.go(v); });
  addr.addEventListener('focus', () => {
    const t = S && S.tabs.find((x) => x.id === S.activeId);
    addr.value = t ? t.url : '';
    requestAnimationFrame(() => addr.select());
  });
  addr.addEventListener('blur', () => renderAddress());
  addr.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { addr.blur(); }
  });

  // find bar
  const fin = $('#find-in');
  fin.addEventListener('input', () => P.findQuery(fin.value, { forward: true }));
  fin.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { P.findQuery(fin.value, { forward: !e.shiftKey, findNext: true }); }
    if (e.key === 'Escape') P.findClose();
  });
  $('#find-next').addEventListener('click', () => P.findQuery(fin.value, { forward: true, findNext: true }));
  $('#find-prev').addEventListener('click', () => P.findQuery(fin.value, { forward: false, findNext: true }));
  $('#find-done').addEventListener('click', () => P.findClose());

  P.onState((s) => { S = s; render(); });
  P.onFocusAddress(() => { addr.focus(); });
  P.onOpenFind(() => { fin.focus(); fin.select(); });
  P.onFindResult((r) => { $('#find-count').textContent = fin.value ? (r.total ? `${r.active} of ${r.total}` : 'Not found') : ''; });
  P.onDownloads((d) => { $('#b-dl').classList.toggle('dl-active', d.active > 0); });

  if (P.platform !== 'darwin') buildLights();
  P.getState().then((s) => { S = s; render(); });
})();
