# Screenshot Translator

Multimodal screenshot translator desktop app (Electron + TypeScript).
Uses OpenCode Go vision models to OCR + translate screen captures.
Also supports math OCR: screenshot → Markdown/LaTeX code with format switching.

## Architecture

- `src/main/` — Electron main process (CommonJS): tray, windows, global shortcuts, IPC, screenshot capture, API client, settings store.
- `src/preload/preload.ts` — contextBridge IPC API exposed to renderers.
- `src/renderer/` — renderer pages (ES modules): `selector/` (drag-select overlay), `overlay/` (translation result popup), `math/` (math parse result window with MD/TeX toggle), `settings/` (config window), `switcher/` (non-activating model picker).

Two TypeScript configs: `tsconfig.main.json` (CommonJS, no DOM) and `tsconfig.renderer.json` (ES2022 modules + DOM). The root `tsconfig.json` is a project-references umbrella.

## Commands

- `npm run build` — clean + compile main + compile renderer + copy static assets (html/css/png) to `dist/`.
- `npm start` — build then launch Electron.
- `npm run dist` — build then package a Windows installer with electron-builder into `release/`.

## Typecheck

```
npm run build
```

`tsc` is the typecheck; build fails on any type error.

## Notes

- Electron binary download may need `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` on restricted networks.
- Settings (API key, shortcuts, languages, math output format) persist via `electron-store` to `settings.json` in the user data dir.
- Default shortcuts: `Alt+S` screenshot translate, `Alt+M` math parse, `Alt+Q` quick/thinking toggle, `Alt+K` model picker, `Alt+D` selection, `Alt+L` cycle source language, `Alt+T` cycle target language.
- Default target language: 简体中文. Default source: 自动识别 (auto).
- Default math output format: Markdown (switchable to LaTeX in result window or settings).
- `src/main/models.ts` defines the built-in Go endpoints, vision models, quick-mode settings and default model.
- `screenshot.ts` supports capture modes (`translate` | `math`); the mode is set before starting selection and routed in the `onCaptured` callback.
- `api.ts` has a shared `callVision()` router; `translateScreenshot()` and `parseMath()` are the two public API functions.

## Model management

- src/main/library/ owns Go discovery, validation, scheduling, ranking and model-library.json. Never accept endpoints from the catalog or store user payloads in statistics.
- Run npm run build, npm test and npm run test:ui. The Windows-only scripts/test-switcher-windows.js uses Alt+F9 in a disposable foreground window. Real API checks consume quota.
- npm run dist:win packages the Windows NSIS installer.
