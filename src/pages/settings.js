(() => {
  'use strict';
  const P = window.pellucid;
  const $ = (s) => document.querySelector(s);
  const WALLS = { aurora: 'linear-gradient(135deg,#9fd6ff,#d3b5ff,#8ff0d1)', dusk: 'linear-gradient(135deg,#ffb48a,#ff7fa8,#6c63d9)', meadow: 'linear-gradient(135deg,#f4ffb0,#7fe3a1,#4fb98c)', midnight: 'linear-gradient(135deg,#2b4a8f,#5b2f8f,#0f6f7f)', graphite: 'linear-gradient(135deg,#eef0f4,#cfd3db)' };
  let S;

  function paint() {
    document.querySelectorAll('#theme button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.theme));
    document.querySelectorAll('.wall').forEach((b) => b.classList.toggle('on', b.dataset.v === S.wallpaper));
    $('#engine').value = S.searchEngine;
    $('#glass').value = S.glass;
    $('#restore').classList.toggle('on', !!S.restoreSession);
  }
  const save = (patch) => { Object.assign(S, patch); paint(); P.setSettings(patch); };

  document.querySelectorAll('#theme button').forEach((b) => b.addEventListener('click', () => save({ theme: b.dataset.v })));
  for (const [k, g] of Object.entries(WALLS)) {
    const b = document.createElement('button'); b.className = 'wall'; b.dataset.v = k; b.title = k[0].toUpperCase() + k.slice(1); b.style.background = g;
    b.addEventListener('click', () => save({ wallpaper: k })); $('#walls').appendChild(b);
  }
  $('#engine').addEventListener('change', (e) => save({ searchEngine: e.target.value }));
  $('#glass').addEventListener('input', (e) => save({ glass: Number(e.target.value) }));
  $('#restore').addEventListener('click', () => save({ restoreSession: !S.restoreSession }));
  $('#default').addEventListener('click', () => P.makeDefault());
  $('#clear').addEventListener('click', () => { if (confirm('Clear all browsing history?')) P.clearHistory(); });

  P.getSettings().then((r) => {
    S = r.settings;
    for (const [k, v] of Object.entries(r.engines)) { const o = document.createElement('option'); o.value = k; o.textContent = v; $('#engine').appendChild(o); }
    paint();
  });
  P.about().then((a) => { $('#about').textContent = `${a.name} ${a.version} · Chromium ${a.chromium} · Electron ${a.electron}`; });
})();
