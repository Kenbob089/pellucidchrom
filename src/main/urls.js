'use strict';

const SEARCH_ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
};

const HOME = 'pellucid://newtab';
const OPEN_SCHEMES = /^(https?|file|about|view-source|blob|data):/i;

function searchUrl(q, engine) {
  const e = SEARCH_ENGINES[engine] || SEARCH_ENGINES.duckduckgo;
  return e.url.replace('%s', encodeURIComponent(q));
}

// Turns whatever was typed in the address bar into a navigable URL.
function resolveInput(input, engine, home = HOME) {
  const t = String(input == null ? '' : input).trim();
  if (!t) return home;
  if (/^pellucid:\/\//i.test(t)) return t;
  if (/^(javascript|vbscript):/i.test(t)) return searchUrl(t, engine);
  if (OPEN_SCHEMES.test(t)) return t;
  if (/\s/.test(t)) return searchUrl(t, engine);
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d{1,5})?([/?#].*)?$/i.test(t)) return 'http://' + t;
  if (/^([^\s/?#@]+@)?[^\s/?#@]+\.[a-z]{2,}(:\d{1,5})?([/?#].*)?$/i.test(t)) return 'https://' + t;
  return searchUrl(t, engine);
}

// Error pages live at pellucid://error?url=<original>; show the original.
function realUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'pellucid:' && u.hostname === 'error') return u.searchParams.get('url') || '';
  } catch (_) { /* ignore */ }
  return url || '';
}

function describeUrl(url) {
  const full = realUrl(url);
  if (!full || /^pellucid:\/\/newtab/i.test(full)) return { full: '', display: '', security: 'internal' };
  try {
    const u = new URL(full);
    if (u.protocol === 'https:') return { full, display: u.hostname.replace(/^www\./, ''), security: 'secure' };
    if (u.protocol === 'http:') return { full, display: u.hostname.replace(/^www\./, ''), security: 'insecure' };
    if (u.protocol === 'pellucid:') return { full, display: u.hostname, security: 'internal' };
    return { full, display: full, security: 'other' };
  } catch (_) {
    return { full, display: full, security: 'other' };
  }
}

module.exports = { SEARCH_ENGINES, HOME, resolveInput, realUrl, describeUrl, searchUrl };
