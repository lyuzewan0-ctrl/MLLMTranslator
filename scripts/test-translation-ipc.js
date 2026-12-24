// Run after npm run build: node --test scripts/test-translation-ipc.js
const assert = require("node:assert/strict")
const { test } = require("node:test")
const { EventEmitter } = require("node:events")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

function setup({ primary = true, blocked = new Set() } = {}) {
  const handlers = new Map()
  const events = new Map()
  const shortcuts = new Map()
  const menus = []
  const notifications = []
  const windows = []
  const requests = []
  const captures = []
  const languages = [{ id: "en", name: "English", english: "English" }, { id: "zh", name: "中文", english: "Chinese" }]
  const settings = { service:"go", goApiKey: "test", model: "minimax-m3", sourceLanguages: languages, targetLanguages: languages, currentSourceId: "en", currentTargetId: "zh", shortcuts: { screenshot: "Alt+S", selection: "Alt+D", cycleModel: "Alt+K" } }
  class Window extends EventEmitter {
    constructor() {
      super(); this.visible = false; this.messages = []
      this.webContents = new EventEmitter()
      this.webContents.isLoading = () => false
      this.webContents.send = (channel, data) => this.messages.push({ channel, data })
      windows.push(this)
    }
    loadFile() { return Promise.resolve() }
    static getAllWindows() { return windows }
    setTitle(title) { this.title = title }
    removeMenu() {}
    show() { this.visible = true }
    hide() { this.visible = false }
    isVisible() { return this.visible }
    isDestroyed() { return false }
    getSize() { return [480, 480] }
    getMinimumSize() { return [360, 360] }
    getBounds() { return {} }
    setBounds() {}
    focus() {}
    moveTop() {}
  }
  const app = new EventEmitter()
  Object.assign(app, { getPreferredSystemLanguages: () => ["zh-CN"], setName() {}, setAppUserModelId() {}, setLoginItemSettings() {}, requestSingleInstanceLock: () => primary,
    quit() { this.quitRequested = true }, isReady: () => true, whenReady: () => Promise.resolve(), commandLine: { appendSwitch() {} } })
  const electron = {
    app, BrowserWindow: Window,
    nativeTheme: { shouldUseDarkColors: false },
    Tray: class { setImage() {} setContextMenu(menu) { menus.push(menu) } setToolTip() {} },
    Menu: { buildFromTemplate: (x) => x },
    nativeImage: { createFromDataURL: () => ({ addRepresentation() {}, isEmpty: () => false }) },
    globalShortcut: {
      unregisterAll: () => shortcuts.clear(),
      isRegistered: key => shortcuts.has(key),
      unregister: key => shortcuts.delete(key),
      register(key, fn) {
        if (blocked.has(key) || shortcuts.has(key)) return false
        shortcuts.set(key, fn)
        return true
      },
    },
    ipcMain: { on: (key, fn) => events.set(key, fn), handle: (key, fn) => handlers.set(key, fn) },
    screen: { getCursorScreenPoint: () => ({ x: 10, y: 10 }), getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    Notification: class {
      static isSupported() { return true }
      constructor(options) { this.options = options }
      show() { notifications.push(this.options) }
    },
  }
  const modules = {
    electron,
    "./autostart": { syncLinuxAutoStart: async () => {} },
    "./shortcuts": require("../dist/main/shortcuts"),
    "../i18n/index.mjs": require("../dist/i18n/index.mjs"),
    "./store": { initializeLanguage() {}, setLanguage: uiLanguage => Object.assign(settings, {uiLanguage}), DEFAULT_SETTINGS: structuredClone(settings), getSettings: () => structuredClone(settings), setSettings: (patch) => Object.assign(settings, patch) },
    "./library/discovery": require("../dist/main/library/discovery"),
    "./library/catalog": require("../dist/main/library/catalog"),
    "./library/state": require("../dist/main/library/state"),
    "./library/runtime": {
      createLibrary(quick,changed) {
        const { ModelManager } = require("../dist/main/library/manager")
        const lib = new ModelManager({ settings: () => settings, quick, changed, online:()=>false, read: () => ({}), write() {} })
        lib.start = () => {}
        return lib
      },
      createSwitcher(select) {
        const { choices, advance } = require("../dist/main/switcher")
        return { cancel(){}, trigger(view) {
          const { all, first, current } = choices(view)
          select(all[advance(all.indexOf(current),1,first)].id)
        } }
      },
    },
    "./models": require("../dist/main/models"),
    "./services": require("../dist/main/services"),
    "./probe": require("../dist/main/probe"),
    "./languages": { findLanguage: (list, id) => list.find((l) => l.id === id) },
    "./selection": { captureSelectedText: () => new Promise((resolve, reject) => captures.push({ resolve, reject })) },
    "./api": { translateText: (text, source, target, opts) => new Promise((resolve, reject) => requests.push({ text, source, target, opts, resolve, reject })) },
    "./screenshot": { initScreenshotModule() {}, closeSelection() {}, startSelection: () => Promise.resolve() },
  }
  const context = vm.createContext({
    require: (name) => modules[name] || require(name), exports: {}, __dirname: path.join(__dirname, "../dist/main"),
    process: { platform: "win32", execPath: "test.exe" }, console: { log() {}, error() {} }, AbortController,
  })
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../dist/main/index.js"), "utf8"), context)
  return { app, menus, notifications, handlers, events, shortcuts, windows, requests, captures, settings }
}
const tick = () => new Promise((resolve) => setImmediate(resolve))

test("a secondary launch exits without registering shortcuts or installing IPC", async () => {
  const h = setup({ primary: false })
  await tick()
  assert.equal(h.app.quitRequested, true)
  assert.equal(h.handlers.size, 0)
  assert.equal(h.shortcuts.size, 0)
  assert.equal(h.notifications.length, 0)
})

test("shortcut conflicts share one notification and can be retried from settings", async () => {
  const blocked = new Set(["Alt+S", "Alt+D"])
  const h = setup({ blocked })
  await tick()
  assert.equal(h.notifications.length, 1)
  assert.match(h.notifications[0].body, /Alt\+S、Alt\+D/)
  h.app.emit("second-instance")
  const event = { sender: h.windows[0].webContents }
  const check = h.handlers.get("settings:check-shortcuts")
  assert.throws(() => check({ sender: {} }, h.settings.shortcuts), /Unauthorized/)
  const callback = h.shortcuts.get("Alt+K")
  const report = check(event, h.settings.shortcuts)
  assert.equal(report.cycleModel.status, "available")
  assert.equal(report.screenshot.status, "unavailable")
  assert.equal(report.screenshot.suggestion, "Ctrl+Alt+S")
  assert.equal(h.shortcuts.size, 1)
  assert.equal(h.shortcuts.get("Alt+K"), callback)
  const save = h.handlers.get("settings:set")
  assert.equal((await save(event, {})).failedShortcuts.length, 2)
  assert.equal(h.notifications.length, 1)
  blocked.clear()
  assert.equal((await save(event, {})).failedShortcuts.length, 0)
  assert.equal(h.shortcuts.size, 3)
  const saved = h.shortcuts.get("Alt+S")
  h.windows[0].emit("closed")
  assert.equal(h.shortcuts.get("Alt+S"), saved)
})

test("shortcut drafts detect aliases and keep suggestions distinct from all draft bindings", async () => {
  const h = setup({ blocked: new Set(["Ctrl+Alt+Shift+S"]) })
  await tick()
  h.app.emit("second-instance")
  const check = draft => h.handlers.get("settings:check-shortcuts")({ sender: h.windows[0].webContents }, draft)
  const report = check({ screenshot: "Alt+S", selection: "alt + s", cycleModel: "Alt+Control+S" })
  assert.equal(report.selection.status, "duplicate")
  assert.equal(report.screenshot.status, "duplicate")
  assert.equal(report.screenshot.suggestion, "Alt+Shift+S")
  assert.equal(report.selection.suggestion, "Ctrl+Shift+S")
  const other = check({ screenshot: "Ctrl+A+B", selection: " ", cycleModel: "Ctrl+" })
  assert.equal(other.screenshot.status, "invalid")
  assert.equal(other.selection.status, "disabled")
  assert.equal(other.cycleModel.status, "invalid")
  assert.equal(h.shortcuts.size, 3)
  assert.equal(h.notifications.length, 0)
})

test("model shortcut cycles through the five default priorities and wraps", async () => {
  const { MODELS } = require("../dist/main/models")
  const h = setup()
  await tick()
  const initial = h.settings.model
  const seen = new Set()
  for (const _ of MODELS.slice(0,5)) {
    h.shortcuts.get("Alt+K")()
    seen.add(h.settings.model)
  }
  assert.deepEqual(seen, new Set(MODELS.slice(0,5).map(model => model.id)))
  assert.equal(h.settings.model, initial)
})

async function open(h) {
  await tick()
  h.shortcuts.get("Alt+D")()
  assert.equal(h.windows.length, 0, "must not steal foreground focus before copy finishes")
  h.captures[0].resolve("Selected text")
  await tick()
  const win = h.windows[0]
  const data = win.messages.at(-1).data
  return { win, event: { sender: win.webContents }, input: { sessionId: data.sessionId, text: data.recognized, sourceId: "en", targetId: "zh" } }
}

test("translation IPC validates sender and draft, supersedes requests, and cancels on close", async () => {
  const h = setup()
  const { win, event, input } = await open(h)
  const translate = h.handlers.get("overlay:translate")
  await assert.rejects(translate({ sender: {} }, input), /Unauthorized/)
  for (const bad of [{ text: " " }, { text: "x".repeat(50001) }, { sourceId: "invalid" }]) {
    await assert.rejects(translate(event, { ...input, ...bad }))
  }
  assert.equal(h.requests.length, 0)
  const first = translate(event, input)
  const second = translate(event, { ...input, text: "Edited source" })
  assert.equal(h.requests[0].opts.signal.aborted, true)
  h.requests[1].resolve({ translated: "最新译文" })
  assert.equal((await second).translated, "最新译文")
  h.requests[0].resolve({ translated: "过期译文" })
  assert.equal(await first, null)
  const third = translate(event, input)
  h.events.get("overlay:close")(event)
  assert.equal(h.requests[2].opts.signal.aborted, true)
  assert.equal(win.visible, false)
  h.requests[2].resolve({ translated: "关闭后的结果" })
  assert.equal(await third, null)
  assert.equal(await translate(event, input), null)
})

test("selection shortcut uses the custom service with an empty Go key", async () => {
  const h = setup()
  Object.assign(h.settings, { service: "custom", goApiKey: "", customService: {
    model: "minimax-m3", protocol: "openai", apiKey: "custom-key", endpoint: "http://localhost:8080/v1",
  } })
  const { event, input } = await open(h)
  const translation = h.handlers.get("overlay:translate")(event, input)
  const [request] = h.requests
  assert.equal(request.text, "Selected text")
  assert.equal(request.opts.endpoint, "http://localhost:8080/v1/chat/completions")
  assert.equal(request.opts.protocol, "openai")
  assert.equal(request.opts.apiKey, "custom-key")
  request.resolve({ translated: "选中的文字" })
  assert.equal((await translation).translated, "选中的文字")
})

test("failed selection opens an empty editor and repeated shortcuts do not overlap copies", async () => {
  const h = setup()
  await tick()
  h.shortcuts.get("Alt+D")()
  h.shortcuts.get("Alt+D")()
  assert.equal(h.captures.length, 1)
  h.captures[0].reject(new Error("未获取到选中文字"))
  await tick()
  const data = h.windows[0].messages.at(-1).data
  assert.equal(data.recognized, "")
  assert.equal(data.autoTranslate, false)
  assert.match(data.error, /未获取到/)
})

test("a new selection invalidates the previous window session", async () => {
  const h = setup()
  const { event, input } = await open(h)
  h.shortcuts.get("Alt+D")()
  h.captures[1].resolve("Another selection")
  await tick()
  assert.equal(await h.handlers.get("overlay:translate")(event, input), null)
  assert.equal(h.requests.length, 0)
})

test("language IPC checks the sender and refreshes the tray without touching shortcuts or direction", async () => {
  const h = setup()
  await tick()
  h.app.emit("second-instance")
  const win = h.windows[0]
  const change = h.handlers.get("language:set")
  const previous = h.shortcuts.get("Alt+K")
  assert.throws(() => change({ sender:{} }, "en"), /Unauthorized/)
  await change({ sender:win.webContents }, "en")
  assert.equal(h.menus.at(-1).at(-1).label, "Quit")
  assert.equal(win.title, "Screenshot Translator · Settings")
  assert.equal(win.messages.at(-1).channel, "language:changed")
  assert.equal(h.settings.currentTargetId, "zh")
  assert.equal(h.shortcuts.get("Alt+K"),previous)
  await change({ sender:win.webContents }, "system")
  assert.equal(h.menus.at(-1).at(-1).label, "退出")
})
