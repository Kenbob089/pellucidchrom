/* Applies persisted settings (theme-independent bits) to any Pellucid page. */
(() => {
  const P = window.pellucid;
  if (!P) return;
  const apply = (s) => {
    if (!s) return;
    document.documentElement.dataset.wallpaper = s.wallpaper || 'aurora';
    document.documentElement.style.setProperty('--glass-level', String((s.glass == null ? 70 : s.glass) / 100));
  };
  P.getSettings().then((r) => apply(r.settings)).catch(() => {});
  P.onSettings(apply);
})();
