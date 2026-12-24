**English · [简体中文](README.zh-CN.md)**

<p align="center">
  <img src="assets/mmtranslator-icon.png" width="76" height="76" alt="MMTranslator icon" />
</p>

<h1 align="center">Screenshot Translator</h1>

![Example of English calculus notes translated into Simplified Chinese with an integral and LaTeX source](docs/readme-banner.svg)

Capture a region of your screen to translate text or turn mathematics into Markdown and LaTeX. Edit the recognized text and translate it again, or check rendered equations against the original image. Screenshot Translator (MMTranslator) runs in the system tray on Windows and Linux.

[Released builds](https://github.com/lyuzewan0-ctrl/MLLMTranslator/releases/latest) · [Changelog](CHANGELOG.md) · [Contribute a language](docs/i18n.md)

## Quick start

1. **Install the x64 build for your OS.** Check the version on the release page. The instructions below describe 0.7.0. You can also [build from source](#development).
   - **Windows**. Run the single NSIS installer. It initially matches the system language, falling back to English. Choose any of the 26 included languages. Keep the existing installation scope and directory when upgrading. Setup remembers your choice for updates and removal. You can change it during an interactive update.
   - **Ubuntu 24.04 LTS**. Install the downloaded package with `sudo apt install ./ScreenshotTranslator-0.7.0-linux-amd64.deb`, adjusting the filename for your version. Alternatively, make the AppImage executable with `chmod +x` and run it. Linux uses native package and locale handling.
2. **Choose a provider** in **Settings → Services**. First launch opens settings if a provider needs configuring. OpenRouter is the default for new users. Choose **Get API key**, paste the key and save. **Test connection** checks a catalog or quota. For Ollama or LM Studio, start the local server and download a vision model first. Leave the key blank if authentication is disabled.
3. **Check your target language** under **Preferences**. Press **Alt+S** and drag over text. Release to submit or press **Esc** to cancel. Use **Alt+M** for math. The app starts in Quick mode.
4. **Reopen settings** from the tray or launch the app again. Closing a window leaves the tray app running. Choose **Quit** to exit completely.

## Interface and translation languages

**Settings → Preferences → Languages** puts all three choices together. If the app starts in Chinese, choose **翻译偏好 → 界面语言 → English**.

| Setting | Behavior |
| --- | --- |
| Interface language | Follow system, English or 简体中文. Chinese regional variants use Simplified Chinese. Other unsupported locales fall back to English. Changes are saved immediately and update the tray and windows. |
| Source language | Detect language by default, or choose English, Korean, Hebrew or French. |
| Target language | Simplified Chinese, English, Korean, Japanese or French. A fresh profile or explicit reset matches the system language when available, otherwise English. |

Save changes to your translation defaults with **Save settings**. Upgrades retain your existing direction. Changing interface language leaves translation preferences and unsaved provider edits alone. The installer’s language is independent. UI resources are local and incur no API costs.

## Translation and math OCR

### Screenshots and selected text

The results window shows the recognized source and translation with separate copy buttons. On Windows, select text in another application, release the mouse and press **Alt+D**. This triggers a copy and translates the selection. You can also choose **Translate pasted text** from the tray on either platform.

- Edit the source or change either language for this window. Use **Translate again** or **Ctrl+Enter** to submit. Enter inserts a line break. Changes dim the old translation until a new one succeeds.
- Retranslating sends only the edited text, up to 50,000 characters. Your screenshot is not resent. The next capture uses the saved defaults.
- Selection capture looks for a fresh clipboard write and tries to restore its previous contents unless another app writes to it. Unsupported formats, copy restrictions and different privilege levels can prevent capture. An empty editor lets you paste manually without sending stale clipboard text.
- Resize the result windows as needed. Subsequent captures reuse their size during the session and try to stay within the active display.

### Math OCR

Capture equations or notes with **Alt+M**. Compare the screenshot and local KaTeX preview side by side. Switch between Markdown and LaTeX to see each format’s own source and preview. Copy the active source or save it as `.md` or `.tex`. The last selected format becomes the default. Check subscripts, fractions and matrices carefully, particularly in low-resolution or complex material.

### Keyboard shortcuts

| Default | Action |
| --- | --- |
| Alt+S | Translate a screenshot |
| Alt+D | Translate selected text on Windows |
| Ctrl+Enter | Translate the current text in the editor |
| Alt+M | Capture math |
| Alt+Q | Toggle Quick and Thinking |
| Alt+K | Tap for the next priority model or hold Alt to preview |
| Alt+L | Cycle source language |
| Alt+T | Cycle target language |

Edit global shortcuts under **Shortcuts**. Leave a binding empty to disable it or click an available suggestion and save. Startup conflicts appear in one notification. Use **Check again** after opening or closing other apps. Registration checks cannot detect application-specific shortcuts.

### Model switching and management

On Windows, hold Alt and press K to see the switcher near the bottom right of the pointer’s display. Press K again to advance, Shift+K to go back, or use the arrow keys and digits 1–5. Release Alt to accept or press Escape to cancel. Click a row to choose it or press Right to expand favorites and other models. Additional keys are registered temporarily. If another app owns them, use the main shortcut or mouse. On Linux, or without a usable modifier or native helper, pausing for about 1.45 seconds confirms the choice.

- The tray submenu follows the latest task and reasoning mode. In **Models**, filter by task, mode, price, name or ID. Pin, disable, favorite across services or select a model immediately.
- **Refresh list** updates the current provider cache. Idle checks default to every 24 hours. A public listing does not guarantee access. Newly discovered Go models need verification.
- Click a model for up to 100 recent records in the selected group. The default retention period is seven days, with up to 20,000 records. Ranking considers latency, reliability and base prices. Speed does not measure translation quality. Optional automatic selection stays within the current service and turns off on manual selection.
- The default manual benchmark budget is six requests per provider per day. Upgrades keep existing budgets. Resetting model policy clears pins, favorites and disabled flags while retaining history and daily usage. Resetting **all settings** also removes saved keys.
- Go retains `model-library.json`. Other services use `model-library-<service>.json`. See the [historical Go comparison](README.zh-CN.md#内置模型历史对照) for the original timing tables. On 2026-11-25 Qwen3.7 Plus had a 2.61 s median across six Quick-mode samples versus 3.45 s for MiniMax M3, which was faster on short text. Availability and latency vary.

## Providers, privacy and costs

The app sends selected image regions to the configured vision service for translation and math OCR. Text requests send the submitted text. It does not switch providers on failure. A gateway may route requests to upstream services. Check their current terms, retention policies, eligibility and billing before sending sensitive content.

| Provider | Setup and billing |
| --- | --- |
| [OpenRouter](https://openrouter.ai/settings/keys) | Usage pricing and some free models. Advanced settings cover routing, allowed providers, data collection and zero retention. Unsupported restrictions can prevent requests. |
| [OpenCode Go](https://opencode.ai/docs/go/) | Shared subscription limits and possible balance charges. Intended for coding agents. Check permitted uses before translating. Existing Go profiles remain available. |
| [SiliconFlow](https://cloud.siliconflow.cn/me/account/ak) | CNY usage pricing, sometimes tiered. Check identity requirements and rate limits. |
| [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/getting-started) | Team credits. Routing and zero retention depend on account and model support. |
| [OpenCode Zen / Console](https://opencode.ai/docs/zen/) | Workspace credits separate from Go. Some free models may use content for training. |
| Custom API | OpenAI Chat Completions or Anthropic Messages. Enter a full endpoint or a base ending in `/v1`, model ID and optional key. Use HTTPS remotely. Re-enter or clear the key after changing the address. Manual IDs work without a standard catalog. |
| Ollama / LM Studio | Local servers on ports 11434 / 1234. Use downloaded models and check server configuration. Known Ollama cloud models are excluded. |

Keys are stored locally with OS-backed encryption when available. Unlock Secret Service or KWallet on Linux. Legacy keys migrate when secure storage is available. Model statistics keep timing and outcome metadata without screenshots, prompts, translations or keys. Catalog checks and connection tests do not run inference. **Translation, OCR and confirmed manual benchmarks may cost money.** Stopping a test cannot refund requests already sent. Gateway rates, image fees and tier pricing can differ from text base prices. See the [detailed provider guide in Chinese](docs/providers.md).

## Desktop integration and troubleshooting

- **Windows**. A green F denotes Quick mode and an orange T denotes Thinking. Hover for the model and direction. Check hidden icons if the tray icon is missing. Enable startup under Preferences instead of adding a duplicate startup shortcut.
- **Ubuntu**. The supported desktop is GNOME/X11. Install missing tray support with `sudo apt install libayatana-appindicator3-1 gnome-shell-extension-appindicator`. Login startup manages `~/.config/autostart/ai.opencode.screenshot-translator.desktop`. Other desktops and Wayland may restrict capture, positioning or shortcuts.
- **No result**. Check the active model’s vision support, key, endpoint and network. API requests time out after 60 seconds. For a shortcut conflict, try the tray or another binding.
- **Reasoning and headers**. Supported settings depend on the protocol and model. Unknown models use provider defaults. Kimi K2.7 Code retains its default reasoning behavior. Go requests include OpenCode-specific session headers. Custom endpoints do not. If an older instance reports a missing `x-opencode-session`, quit from the tray and start the updated app.

## Development

Use Node.js 22.12 or newer and npm 10 or newer. Install from the lockfile with `npm ci`. If Electron downloads are restricted, set `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` before installation. In PowerShell use `$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"`.

```sh
npm start           # Build and launch
npm run build       # Clean, type-check both projects and copy assets
npm test            # Offline checks after building
npm run test:ui     # Electron tests with a desktop session
npm run dist:win    # Windows x64 NSIS
npm run dist:linux  # Linux x64 AppImage and deb
npm run dist        # Package for the host
```

Packages go to `release/`. Cross-building Windows on Linux requires Wine. Some standalone developer scripts can make billable API calls. The test suites above use local fixtures.

The Electron main process in `src/main/` owns tray, shortcuts, capture, providers and settings. `src/main/library/` handles discovery and ranking. The sandboxed preload in `src/preload/` exposes narrow IPC methods to the selector, overlay, math, switcher and settings pages in `src/renderer/`. The CommonJS main and browser ES modules share [local resources](src/i18n/) and compile under separate TypeScript configurations. KaTeX handles offline previews, electron-store persists settings, Koffi provides optional Windows key state support and electron-builder packages the app.

## License

MIT
