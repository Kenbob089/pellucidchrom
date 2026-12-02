(() => {
  'use strict';
  const P = window.pellucid;
  const $ = (s) => document.querySelector(s);

  function tick() {
    const d = new Date();
    $('#clock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
    const h = d.getHours();
    $('#greet').textContent = (h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')
      + ' · ' + d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }
  tick(); setInterval(tick, 15000);

  $('#search').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#q').value.trim(); if (v) P.go(v); });

  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  P.topSites().then((sites) => {
    const box = $('#sites');
    if (!sites.length) { $('#hint').textContent = 'Sites you visit often will appear here.'; return; }
    for (const s of sites) {
      const b = document.createElement('button'); b.className = 'site card'; b.title = s.url;
      const ic = document.createElement('div'); ic.className = 'ic'; ic.textContent = (s.host[0] || '?').toUpperCase();
      ic.style.background = `linear-gradient(145deg, hsl(${hue(s.host)} 70% 62%), hsl(${(hue(s.host) + 30) % 360} 65% 48%))`;
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = s.host;
      b.append(ic, nm);
      b.addEventListener('click', () => P.go(s.url));
      box.appendChild(b);
    }
  }).catch(() => {});
})();
