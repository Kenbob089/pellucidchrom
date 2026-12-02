# Pellucid

A Safari-inspired desktop browser built on **Chromium** (through Electron). Its own app, name, icon and UI,
not a theme. Window controls (close / minimise / maximise) are on the **left** on every platform.

> **Status: v0.1.0, uncompiled source.** The code has not been run inside Electron yet. The UI was
> render-checked in Chrome with a mocked bridge, and the URL logic has unit tests. Expect first-run fixes.
> The liquid-glass visual pass is planned for the next iteration.

## Run it
    npm install
    npm start            # dev run
    npm test             # URL parsing tests
    npm run dist         # installers in ./dist (use dist:mac / dist:win / dist:linux)

After installing, run `npm i -D electron@latest` to move to the current Chromium.
Rename the app: change `APP_NAME` in `src/main/main.js` and `productName` in `package.json`.

## What works
Tabs (drag to reorder, mute, context menu, reopen closed), single address/search pill, back/forward/reload,
bookmarks and history sidebar, find in page, zoom, downloads (saved to Downloads), private windows,
session restore, light/dark/system theme, search engine choice, New Tab page, settings page, native menus and
shortcuts, permission prompts for camera/mic/location/notifications, default-browser registration.

## Layout
    src/main/    main process (windows, tabs, menus, IPC, storage)
    src/ui/      browser UI: toolbar, tabs, sidebar   (glass.css = design tokens)
    src/pages/   pellucid://newtab, settings, error
    build/       icon

## Known limits
- Built on Electron, so no Chrome extension store and no Widevine DRM (Netflix/Spotify web will not play protected media).
- Frameless window dragging uses `-webkit-app-region`; if it fails on your Electron version, tell me and I will add a fallback.
- Not code-signed or notarised.
- Autofill, password manager, sync, and the address-bar suggestion dropdown are not built yet.

## Next
1. Liquid-glass pass: vibrancy/Mica backdrop, specular rims, glass popovers and suggestion dropdown.
2. Suggestions dropdown, downloads panel, tab groups.

## Build with GitHub Actions (no command prompt)
Put this folder in a GitHub repository (see the LibreWolf kit README for the click-by-click), then
**Actions → Build Pellucid (Chromium app) → Run workflow**. When it finishes, download the installers from the run's
**Artifacts**: `.exe` (Windows), `.dmg` (macOS), `.AppImage` (Linux). Builds are unsigned, so Windows SmartScreen and macOS
Gatekeeper will warn on first launch.
