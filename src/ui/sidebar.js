(() => {
  'use strict';
  const P = window.pellucid; const I = window.ICONS;
  const $ = (s) => document.querySelector(s);
  let mode = 'bookmarks';
  if (P.platform === 'linux') document.body.classList.add('fallback');

  $('#m-bookmarks').innerHTML = I.bookmark + '<span>Bookmarks</span>';
  $('#m-history').innerHTML = I.clock + '<span>History</span>';

  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u; } };

  function row(item, onRemove) {
    const r = document.createElement('div'); r.className = 'row'; r.title = item.url;
    const h = host(item.url);
    const l = document.createElement('div'); l.className = 'letter'; l.textContent = (h[0] || '?').toUpperCase(); l.style.background = `hsl(${hue(h)} 55% 52%)`;
    const t = document.createElement('div'); t.className = 't';
    const n = document.createElement('div'); n.className = 'n'; n.textContent = item.title || h;
    const u = document.createElement('div'); u.className = 'u'; u.textContent = h;
    t.append(n, u);
    const x = document.createElement('button'); x.className = 'x'; x.innerHTML = I.close; x.title = 'Remove';
    x.addEventListener('click', (e) => { e.stopPropagation(); onRemove(item.url); });
    r.append(l, t, x);
    r.addEventListener('click', (e) => P.open(item.url, e.metaKey || e.ctrlKey));
    r.addEventListener('auxclick', (e) => { if (e.button === 1) P.open(item.url, true); });
    return r;
  }

  function dayLabel(ts) {
    const d = new Date(ts); const today = new Date(); const y = new Date(); y.setDate(y.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  }

  async function load() {
    const list = $('#list'); const q = $('#q').value.trim().toLowerCase();
    list.textContent = '';
    $('#clear').hidden = mode !== 'history';
    $('#m-bookmarks').classList.toggle('on', mode === 'bookmarks');
    $('#m-history').classList.toggle('on', mode === 'history');
    let items;
    if (mode === 'bookmarks') {
      items = (await P.bookmarks()).filter((b) => !q || (b.title + ' ' + b.url).toLowerCase().includes(q));
      items.forEach((b) => list.appendChild(row(b, async (u) => { await P.removeBookmark(u); })));
    } else {
      items = await P.history(q);
      let last = '';
      for (const h of items) {
        const lab = dayLabel(h.ts);
        if (lab !== last) { const d = document.createElement('div'); d.className = 'day'; d.textContent = lab; list.appendChild(d); last = lab; }
        list.appendChild(row(h, async (u) => { await P.removeHistory(u); }));
      }
    }
    if (!items.length) {
      const e = document.createElement('div'); e.className = 'empty';
      e.textContent = q ? 'No matches' : mode === 'bookmarks' ? 'No bookmarks yet. Press the star in the toolbar to add one.' : 'No history yet.';
      list.appendChild(e);
    }
  }

  document.querySelectorAll('#seg button').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; load(); }));
  $('#q').addEventListener('input', load);
  $('#clear').addEventListener('click', async () => { await P.clearHistory(); });
  P.onData(load);
  P.onMode((m) => { mode = m; load(); });
  P.sidebarMode().then((m) => { mode = m; load(); });
})();
