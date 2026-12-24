// Run after npm run build: electron scripts/test-shortcut-settings.js
// The renderer and preload are real. Keep preferences and registrations in memory.
const { app, BrowserWindow, ipcMain } = require("electron")
const path = require("node:path")
const assert = require("node:assert/strict")
const { checkShortcuts } = require("../dist/main/shortcuts")

app.setPath("userData", path.join(__dirname, "../dist/test-shortcut-profile"))
const shortcuts = {
  screenshot: "Alt+S", selection: "Alt+D", math: "Alt+M", quickScreenshot: "Alt+Q",
  cycleModel: "Alt+K", cycleSource: "Alt+L", cycleTarget: "Alt+T",
}
const settings = {
  shortcuts, failedShortcuts: ["Alt+S"], availableModels: [], goApiKey: "test", model: "test",
  sourceLanguages: [], targetLanguages: [], customService: {}, service: "go",
}
const active = new Set(Object.values(shortcuts).slice(1))
const registry = {
  isRegistered: key => active.has(key),
  register(key) {
    if (key === "Alt+S") return false
    active.add(key)
    return true
  },
  unregister: key => active.delete(key),
}
ipcMain.handle("library:action", () => ({
  policy:{}, rows:[{id:"test",name:"test",state:"ready"}], current:"test", group:"screen:quick",
}))
ipcMain.handle("settings:get", () => settings)
ipcMain.handle("settings:check-shortcuts", (_, draft) => checkShortcuts(registry, draft, shortcuts))
ipcMain.handle("settings:set", (_, patch) => Object.assign(settings, patch, { failedShortcuts: [] }))

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 860, height: 650, show: false, webPreferences: {
    preload: path.join(__dirname, "../dist/preload/preload.js"),
    contextIsolation: true, nodeIntegration: false, sandbox: true, additionalArguments:["--ui-locale=zh-CN"], backgroundThrottling: false,
  } })
  win.removeMenu()
  await win.loadFile(path.join(__dirname, "../dist/renderer/settings/index.html"))
  const run = code => win.webContents.executeJavaScript(code)
  async function until(condition) {
    for (let i = 0; i < 100; i++) {
      if (await run(condition)) return
      await new Promise(resolve => setTimeout(resolve, 30))
    }
    throw new Error("Timed out waiting for " + condition)
  }
  await until("scScreenshot.value === 'Alt+S'")
  await run(`document.querySelector('[aria-controls="shortcuts"]').click()`)
  await until("!scScreenshotSuggestion.hidden")
  assert.equal(await run("scScreenshotSuggestion.value"), "Ctrl+Alt+S")
  assert.equal(await run("scSelectionState.dataset.status"), "available")
  await run("scScreenshot.value = 'Alt+D'; scScreenshot.dispatchEvent(new Event('input'))")
  await until("scSelectionState.dataset.status === 'duplicate'")
  await run("save.click()")
  await until("document.getElementById('status').classList.contains('error')")
  assert.equal(settings.shortcuts.screenshot, "Alt+S")
  await until("!scScreenshotSuggestion.hidden")
  await run("scScreenshotSuggestion.click()")
  await until("scScreenshotState.dataset.status === 'available'")
  assert.equal(settings.shortcuts.screenshot, "Alt+S")
  await run("scMath.value = ''; scMath.dispatchEvent(new Event('input'))")
  await until("scMathState.dataset.status === 'disabled'")
  await run("save.click()")
  await until("document.getElementById('status').textContent === '设置已保存'")
  assert.equal(settings.shortcuts.screenshot, "Ctrl+Alt+D")
  assert.equal(settings.shortcuts.math, "")
  assert.equal(active.size, 6)
  console.log("Shortcut settings passed")
  app.quit()
}).catch(error => {
  console.error(error)
  app.exit(1)
})
