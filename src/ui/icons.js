/* Inline icons (static strings only, never built from page data). */
window.ICONS = (() => {
  const s = (d, extra = '') => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
  return {
    sidebar: s('<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M9.5 4.5v15"/>'),
    back: s('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
    forward: s('<path d="M9.5 5.5 16 12l-6.5 6.5"/>'),
    reload: s('<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19.5 4.5v4h-4"/>', 'width="15" height="15"'),
    stop: s('<path d="M7 7l10 10M17 7 7 17"/>', 'width="15" height="15"'),
    lock: s('<rect x="5.5" y="10.5" width="13" height="9" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>', 'width="12" height="12"'),
    warn: s('<path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.2v.1"/>', 'width="13" height="13"'),
    search: s('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', 'width="14" height="14"'),
    star: s('<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>'),
    starFill: s('<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>', 'fill="currentColor" style="color:#ffb21e"'),
    download: s('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>'),
    plus: s('<path d="M12 5v14M5 12h14"/>'),
    dots: s('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
    close: s('<path d="M7 7l10 10M17 7 7 17"/>', 'width="12" height="12" stroke-width="2"'),
    globe: s('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17"/>', 'width="14" height="14"'),
    speaker: s('<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>', 'width="13" height="13"'),
    muted: s('<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="m15.5 9.5 4 5M19.5 9.5l-4 5"/>', 'width="13" height="13"'),
    up: s('<path d="m6 14.5 6-6 6 6"/>', 'width="14" height="14"'),
    down: s('<path d="m6 9.5 6 6 6-6"/>', 'width="14" height="14"'),
    trash: s('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', 'width="14" height="14"'),
    clock: s('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 'width="15" height="15"'),
    bookmark: s('<path d="M7 4.5h10v15l-5-3.5-5 3.5z"/>', 'width="15" height="15"'),
  };
})();
