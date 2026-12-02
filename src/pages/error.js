(() => {
  'use strict';
  const q = new URLSearchParams(location.search);
  const url = q.get('url') || '';
  const desc = (q.get('desc') || '').replace(/^ERR_/, '').replace(/_/g, ' ').toLowerCase();
  let host = url;
  try { host = new URL(url).hostname || url; } catch (_) { /* keep raw */ }
  document.title = 'Can’t open ' + host;
  document.getElementById('p').textContent = `Pellucid can’t open “${host}”${desc ? ' because ' + desc : ''}.`;
  document.getElementById('c').textContent = `Error ${q.get('code') || ''}`;
  document.getElementById('retry').addEventListener('click', () => window.pellucid.go(url));
})();
