import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  globalShortcut,
  ipcMain,
  shell,
  clipboard,
  screen,
  dialog,
  Notification,
} from "electron"
import path from "node:path"
import fs from "node:fs"
import { isDeepStrictEqual } from "node:util"
import {
  DEFAULT_SETTINGS,
  getSettings,
  setSettings,
  resetSettings,
} from "./store"
import { accelerator, checkShortcuts, shortcutId } from "./shortcuts"
import type { ShortcutConfig } from "../shared/shortcuts"
import { CustomService } from "./services"
import { probeService } from "./probe"
import { DEFAULT_MODEL } from "./models"
import { createLibrary, createSwitcher } from "./library/runtime"
import { available } from "./library/state"
import type { Action } from "../shared/library"
import {
  cycleLanguage,
  findLanguage,
} from "./languages"
import { translateScreenshot, translateText, parseMath } from "./api"
import { captureSelectedText } from "./selection"
import { syncLinuxAutoStart } from "./autostart"
import {
  initScreenshotModule,
  startSelection,
  closeSelection,
  CaptureMode,
  CaptureRect,
} from "./screenshot"

type CaptureBounds = Pick<CaptureRect, "x" | "y" | "width" | "height">

interface OverlayResultData {
  detected: string
  recognized: string
  translated: string
  sourceLabel: string
  targetLabel: string
  loading?: boolean
  error?: string
  autoTranslate?: boolean
}

interface MathResultData {
  imageBase64?: string
  markdown: string
  latex: string
  loading?: boolean
  error?: string
  defaultFormat?: "md" | "tex"
}

const IS_LINUX = process.platform === "linux"

const MODE_TRAY_ICONS = {
  quick: {
    oneX: "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAADsSURBVDhPY2CgNtCf72qgO98pQXe+cwMqdkoAyaGrhwP9+fYCuguctustcP6PHzsd15lvr4Gun0FvgdN+ZIUWS3z+R2zORMFI8tfl59tzwDXrznexQLcJpAEEHn588n/vw8NgjCyvM98pAMkApwJcBrSdmIQiDsOgcEEywLkBXQHMgAVXVoLZvuviyTMA5oVJZ+eSZwDFXiDKAL35jhXoCkB+Bjk9b28thmYsBjh7oCsghEEpE24AKFHoLnC+j64ID/6uNd9eAm4ACEAT03MsitHxd735ThEommEAnB/mOxVgZiR4hirAsJlSAABJ1nfwF4U31wAAAABJRU5ErkJggg==",
    twoX: "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAFjSURBVFhH7ZctTANBEIUrkUgcSNJ095B1BzPgIEHWUQmuEllXj0GRWUGCwyBQBIFAoZEEhUQijww0zd27vZZrd5vmwks+0eybzrufvcy2WqusjqTbRqhvhIfzQf1EDnbwf6dqU9I143hkHX9Zx1kojOObtqQb2K8gTWsdv2JxQD4S4V3s+6Pxlb95ioJiHH9674RxfInmWBhH94XmevWhn/ksEkm3JgHGz75kiklH6HgSwAgN0BAb3aa5ADxEg4+j25Ps4f1pKurBOh9zBejdnWWzpB6s89GMAPob6V4flup8BAmA63VoRgDcARcvV6WaKoIEQGkIrKmiGQFwB/z1I6QECYDrdfgPsFoBrOydo8FHtAA6KKLBh37n8289rtdBR/ZcgHQdDbEpnReso0c0xUKn70JzlZ6CljWYVp4NrFAvdgidP7FvQb93gp6xMADVpyKfjOx3rdCpbpfFoEGtxsvWN46uM7mFtoOuAAAAAElFTkSuQmCC",
  },
  thinking: {
    oneX: "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAADVSURBVDhPY2CgNrhZwmpwvZw14WY5awMyBouVsBqgq4eD+/kMAjfLWbffLGf7TwAfv1HJpoGun+FmGdt+mKKHkyww8P1ubYQhZazX79czcMA1XytjsUC25fOVDWAMAyD26x21KC65UcoWADfgRhlbARanwjWji0MwawPcAEhAoSsYWQbcKGerwFQAiQ300MduQAm7B6YC/BiUMuEGgBLFzTLW++iKcOEbZWzfr5RwScANAAFIYmJ9jq4YHYM03yxjjUDRDAOg/ABJVKgZCYZBchg2UwoAEzSkNmGupwkAAAAASUVORK5CYII=",
    twoX: "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAFkSURBVFhHY2AYzOBGJZvG9XLWhJvlrA3kYLDeElYDdHPxgvv1DBw3y1jbb5Sxfb9ZzvafWvhGOdvyKyVcEuj2oQCQa2+WsV5H10w9zPr8ejm7A7q9YAD1+X1MTdTFN8rZ3mMNiZvlbNPRFdMOs25HsRzke2rHOSF8vZxdAeF7UNxjUURLfKOULQDugBtlbAXoCmiPWRsQIQDOt+gKUPHrHbX/P1/ZQDRG14+JSXQAyFBSALp+TDzUHHC/W/v/w0kWcPzuYB/csm/3j6DIgTC6fkxMogPQ8csNeXAHEBfn6HjUAaMOGHXAqAMGkwNulLNVYCrAj6nqAFBDEVMBfny3RQ5e7oPqCXR5QhjUZIc74H4+gwC6Appj9P7CzTK2/RiKaIXLWO+jWA4CoF4QvRqmOPsGN8tYI2jtCFD7E91eFAAKiZvlbMfRNVKO8fSKsIFrZSwW10tZMiBlBPkY5GOSLKY3AAAZAvwtBptmOAAAAABJRU5ErkJggg==",
  },
} as const

app.setName("Screenshot Translator")
if (process.platform === "win32") {
  app.setAppUserModelId("ai.opencode.screenshot-translator")
}
if (IS_LINUX) {
  // Electron 36+ defaults to GTK 4 on GNOME, while Ubuntu's Ayatana
  // AppIndicator integration currently uses GTK 3. Keep the native tray on
  // the GNOME top bar instead of falling back to an invisible GtkStatusIcon.
  app.commandLine.appendSwitch("gtk-version", "3")
}
if (IS_LINUX && process.env.XDG_SESSION_TYPE?.toLowerCase() === "x11") {
  // Electron normally auto-detects X11; pinning Ozone here avoids selecting a
  // Wayland backend when the app is launched from a desktop entry on X11.
  app.commandLine.appendSwitch("ozone-platform", "x11")
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // app.quit() does not prevent whenReady from resolving in a second process.
  void app.whenReady().then(startApplication)
  app.on("second-instance", () => {
    if (app.isReady()) openSettings()
  })
}

let library: ReturnType<typeof createLibrary>
let switcher: ReturnType<typeof createSwitcher>
let tray: Tray | null = null
let overlayWindow: BrowserWindow | null = null
let mathWindow: BrowserWindow | null = null
let settingsWindow: BrowserWindow | null = null
let failedShortcuts: string[] = []
let pendingOverlayData: OverlayResultData | null = null
let pendingMathData: MathResultData | null = null
let translationRequestId = 0
let overlaySessionId = 0
let selectionInProgress = false
let overlayLanguages: Pick<ReturnType<typeof getSettings>,
  "sourceLanguages" | "targetLanguages" | "currentSourceId" | "currentTargetId"> | null = null
let mathRequestId = 0
let translationAbortController: AbortController | null = null
let mathAbortController: AbortController | null = null

// Captures start without reasoning; users can toggle thinking mode at runtime.
let quickMode = true

function getAsset(name: string): string {
  return path.join(__dirname, "..", "..", "assets", name)
}

function makeTrayIcon(): Electron.NativeImage {
  if (process.platform === "win32") {
    const iconData = quickMode ? MODE_TRAY_ICONS.quick : MODE_TRAY_ICONS.thinking
    const image = nativeImage.createFromDataURL(`data:image/png;base64,${iconData.oneX}`)
    image.addRepresentation({
      scaleFactor: 2,
      dataURL: `data:image/png;base64,${iconData.twoX}`,
    })
    if (!image.isEmpty()) return image
  }
  const preferred = IS_LINUX ? "tray-icon-linux.png" : "tray-icon.png"
  const image = nativeImage.createFromPath(getAsset(preferred))
  if (!image.isEmpty()) return image
  return nativeImage.createFromPath(getAsset("tray-icon.png"))
}

function loadRenderer(win: BrowserWindow, page: string): void {
  const file = path.join(__dirname, "..", "renderer", page, "index.html")
  void win.loadFile(file).catch((error: unknown) => {
    console.error(`[${page}] failed to load renderer:`, errorMessage(error))
  })
}

function showNotification(title: string, body: string, silent = false): void {
  if (!Notification.isSupported()) return
  new Notification({ title, body, silent }).show()
}

function settingsForRenderer() {
  return {
    ...getSettings(),
    failedShortcuts,
    availableModels: available(library.data).map(({ id, name }) => ({ id, name })),
    defaultModel: DEFAULT_MODEL,
    autoStartSupported: IS_LINUX,
    launchAtLoginSupported: process.platform === "win32",
  }
}

async function applySettingsChange(
  change: () => ReturnType<typeof getSettings>,
) {
  const previous = getSettings()
  const result = change()

  if (previous.autoStart !== result.autoStart) {
    try {
      await syncLinuxAutoStart(result.autoStart)
    } catch (error: unknown) {
      setSettings(previous)
      await syncLinuxAutoStart(previous.autoStart).catch((rollbackError: unknown) => {
        console.error(
          "[autostart] failed to restore previous state:",
          errorMessage(rollbackError),
        )
      })
      throw new Error(`设置 Linux 开机自启动失败：${errorMessage(error)}`)
    }
  }

  if (failedShortcuts.length || !isDeepStrictEqual(previous.shortcuts, result.shortcuts)) {
    registerShortcuts()
  }
  switcher.cancel()
  library.settingsChanged(previous, result)
  syncLaunchAtLogin(result.launchAtLogin)
  return settingsForRenderer()
}

let settingsChangeQueue = Promise.resolve()

function queueSettingsChange(
  change: () => ReturnType<typeof getSettings>,
) {
  const task = settingsChangeQueue.then(() => applySettingsChange(change))
  settingsChangeQueue = task.then(() => undefined, () => undefined)
  return task
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function cancelTranslationRequest(): void {
  translationRequestId++
  translationAbortController?.abort()
  translationAbortController = null
}

function cancelMathRequest(): void {
  mathRequestId++
  mathAbortController?.abort()
  mathAbortController = null
}

function isWindowSender(
  sender: Electron.WebContents,
  win: BrowserWindow | null,
): boolean {
  return Boolean(win && !win.isDestroyed() && sender === win.webContents)
}

function assertWindowSender(
  sender: Electron.WebContents,
  win: BrowserWindow | null,
): void {
  if (!isWindowSender(sender, win)) throw new Error("Unauthorized IPC sender")
}

function updateTrayMenu() {
  if (!tray) return
  const s = getSettings()
  const src = findLanguage(s.sourceLanguages, s.currentSourceId)
  const tgt = findLanguage(s.targetLanguages, s.currentTargetId)
  const custom = s.service === "custom"
  const view = library.view()
  const model = custom ? s.customService.model : view.current
  const preferred = view.rows.filter(row => row.priority).sort((a,b) => a.priority-b.priority)
  const menu = Menu.buildFromTemplate([
    { label: `源语言: ${src.name}`, enabled: false },
    { label: `目标语言: ${tgt.name}`, enabled: false },
    { type: "separator" },
    {
      label: "截图翻译",
      click: () => triggerScreenshot(),
    },
    {
      label: "文本翻译（粘贴原文）",
      click: () => openTextTranslation(""),
    },
    {
      label: "数学解析 (MD/TeX)",
      click: () => triggerMathCapture(),
    },
    {
      label: `模式: ${quickMode ? "快速 (F)" : "思考 (T)"} — 点击切换`,
      click: () => toggleQuickMode(),
    },
    {
      label: custom ? `自定义模型: ${model}` : `模型: ${model}`,
      enabled: !custom,
      submenu: custom ? undefined : [
        ...preferred.map(r => ({
          label: (r.pinned ? "★ " : "") + r.name + (r.ms ? "   " + (r.ms/1000).toFixed(2) + " 秒" : ""),
          type: "checkbox" as const, checked: r.id === model, click: () => chooseModel(r.id),
        })),
        { type: "separator" },
        { label: "模型管理…", click: () => openSettings(true) },
      ],
    },
    {
      label: "切换源语言",
      click: () => cycleSource(),
    },
    {
      label: "切换目标语言",
      click: () => cycleTarget(),
    },
    { type: "separator" },
    {
      label: "设置...",
      click: () => openSettings(),
    },
    {
      label: "退出",
      click: () => app.quit(),
    },
  ])
  tray.setImage(makeTrayIcon())
  tray.setContextMenu(menu)
  tray.setToolTip(
    `截图翻译 · ${quickMode ? "快速" : "思考"} · ${model} · ${src.name} → ${tgt.name}`,
  )
}

function registerShortcuts() {
  const s = getSettings()
  const failures: string[] = []
  switcher.cancel()
  globalShortcut.unregisterAll()
  const tryReg = (value: string, fn: () => void) => {
    const accel = accelerator(value)
    if (!accel) return
    let ok = false
    try {
      ok = !!shortcutId(accel) && globalShortcut.register(accel, () => {
        if (fn !== cycleModel) switcher.cancel()
        fn()
      })
    } catch (error: unknown) {
      console.error(`[shortcut] register ${accel} threw:`, errorMessage(error))
    }
    console.log(`[shortcut] register ${accel}: ${ok ? "OK" : "FAILED"}`)
    if (!ok) failures.push(accel)
  }
  tryReg(s.shortcuts.screenshot, triggerScreenshot)
  tryReg(s.shortcuts.selection, () => void triggerSelectionTranslation())
  tryReg(s.shortcuts.quickScreenshot, toggleQuickMode)
  tryReg(s.shortcuts.math, triggerMathCapture)
  tryReg(s.shortcuts.cycleModel, cycleModel)
  tryReg(s.shortcuts.cycleSource, cycleSource)
  tryReg(s.shortcuts.cycleTarget, cycleTarget)
  if (failures.length && !isDeepStrictEqual(failures, failedShortcuts)) {
    showNotification(
      `${failures.length} 个快捷键未生效`,
      `${failures.join("、")}。请在设置的“快捷键”页查看冲突和推荐组合。`,
    )
  }
  failedShortcuts = failures
}

function needsGoKey(): boolean {
  const s = getSettings()
  return s.service !== "custom" && !s.goApiKey
}

function triggerScreenshot() {
  library.interrupt()
  if (selectionInProgress) return
  console.log("[screenshot] Alt+S triggered, quickMode:", quickMode)
  if (needsGoKey()) {
    console.log("[screenshot] no API key, opening settings")
    showNotification("未配置 API Key", "请先在设置中填入 OpenCode Go API Key。")
    openSettings()
    return
  }
  cancelTranslationRequest()
  startSelection("translate").catch((error: unknown) => {
    const message = errorMessage(error)
    console.error("[screenshot] start selection failed", message)
    showNotification("截图启动失败", message)
  })
}

function openTextTranslation(text: string, error?: string): void {
  cancelTranslationRequest()
  const point = screen.getCursorScreenPoint()
  showOverlayLoading({ ...point, width: 1, height: 1 })
  showOverlayResult({
    detected: "", recognized: text, translated: "", sourceLabel: "原文", targetLabel: "译文",
    error, autoTranslate: Boolean(text.trim()),
  })
}

async function triggerSelectionTranslation(): Promise<void> {
  library.interrupt()
  if (selectionInProgress) return
  selectionInProgress = true
  cancelTranslationRequest()
  const requestId = translationRequestId
  try {
    // Do not show/focus our window until copying from the foreground app finishes.
    const text = await captureSelectedText()
    if (requestId !== translationRequestId) return
    openTextTranslation(text)
  } catch (error: unknown) {
    if (requestId !== translationRequestId) return
    openTextTranslation("", errorMessage(error))
  } finally {
    selectionInProgress = false
  }
}

function triggerMathCapture() {
  library.interrupt()
  if (selectionInProgress) return
  console.log("[math] Alt+M triggered, quickMode:", quickMode)
  if (needsGoKey()) {
    console.log("[math] no API key, opening settings")
    showNotification("未配置 API Key", "请先在设置中填入 OpenCode Go API Key。")
    openSettings()
    return
  }
  startSelection("math").catch((error: unknown) => {
    const message = errorMessage(error)
    console.error("[math] start selection failed", message)
    showNotification("数学截图启动失败", message)
  })
}

function toggleQuickMode() {
  quickMode = !quickMode
  console.log("[mode] quickMode toggled to:", quickMode)
  refreshModels()
  showNotification(
    quickMode ? "快速模式" : "思考模式",
    quickMode ? "已切换至快速模式（部分模型仍需思考）。" : "已切换至思考模式。",
    true,
  )
}

function cycleSource() {
  const s = getSettings()
  const cur = findLanguage(s.sourceLanguages, s.currentSourceId)
  const next = cycleLanguage(s.sourceLanguages, cur.id)
  setSettings({ currentSourceId: next.id })
  updateTrayMenu()
  notifyLangChange("源语言", next.name)
}

function cycleModel() {
  const s = getSettings()
  if (s.service === "custom") {
    showNotification("当前使用自定义模型", "可在设置的“模型与服务”中修改模型 ID。", true)
    return
  }
  library.interrupt(true)
  switcher.trigger(library.view(),s.shortcuts.cycleModel)
}

function refreshModels() {
  updateTrayMenu()
  settingsWindow?.webContents.send("library:changed")
}

function chooseModel(id: string) {
  if (getSettings().service !== "go" || !available(library.data).some(m => m.id === id)) return
  setSettings({ model:id, endpoint:"" })
  if (library.data.policy.fastest) library.action({ type:"policy", policy:{ fastest:false } })
  refreshModels()
}

function cycleTarget() {
  const s = getSettings()
  const cur = findLanguage(s.targetLanguages, s.currentTargetId)
  const next = cycleLanguage(s.targetLanguages, cur.id)
  setSettings({ currentTargetId: next.id })
  updateTrayMenu()
  notifyLangChange("目标语言", next.name)
}

function notifyLangChange(kind: string, name: string) {
  showNotification(kind, name, true)
}

function positionResultWindow(
  win: BrowserWindow,
  near: CaptureBounds,
): void {
  const display = screen.getDisplayMatching(near)
  const workArea = display.workArea
  const margin = 8
  const [currentWidth, currentHeight] = win.getSize()
  const width = Math.min(currentWidth, Math.max(win.getMinimumSize()[0], workArea.width - margin * 2))
  const height = Math.min(currentHeight, Math.max(win.getMinimumSize()[1], workArea.height - margin * 2))

  let x = near.x + near.width + margin
  let y = near.y
  if (x + width > workArea.x + workArea.width - margin) {
    x = near.x - width - margin
  }
  x = Math.max(
    workArea.x + margin,
    Math.min(x, workArea.x + workArea.width - width - margin),
  )
  y = Math.max(
    workArea.y + margin,
    Math.min(y, workArea.y + workArea.height - height - margin),
  )

  win.setBounds({ x, y, width, height })
}

function ensureOverlay(): BrowserWindow {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow
  overlayWindow = new BrowserWindow({
    width: 480,
    height: 480,
    frame: false,
    transparent: false,
    resizable: true,
    minWidth: 360,
    minHeight: 360,
    skipTaskbar: IS_LINUX,
    show: false,
    title: "翻译结果",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#202226" : "#f6f7f9",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  loadRenderer(overlayWindow, "overlay")
  overlayWindow.webContents.once("did-finish-load", () => {
    console.log("[overlay] renderer did-finish-load")
    overlayWindow?.webContents.on("console-message", (_e, _level, msg) => {
      console.log("[overlay:renderer]", msg)
    })
    if (pendingOverlayData) {
      console.log("[overlay] sending pending data after load")
      overlayWindow?.webContents.send("overlay:result", pendingOverlayData)
      pendingOverlayData = null
    }
  })
  overlayWindow.on("closed", () => {
    cancelTranslationRequest()
    pendingOverlayData = null
    overlayWindow = null
  })
  return overlayWindow
}

function sendToOverlay(data: OverlayResultData): void {
  const win = ensureOverlay()
  const s = overlayLanguages || getSettings()
  const payload = {
    ...data, sessionId: overlaySessionId,
    sourceLanguages: s.sourceLanguages, targetLanguages: s.targetLanguages,
    sourceId: s.currentSourceId, targetId: s.currentTargetId,
  }
  if (win.webContents.isLoading()) {
    pendingOverlayData = payload
  } else {
    win.webContents.send("overlay:result", payload)
  }
}

function showOverlayLoading(near: CaptureBounds): void {
  overlaySessionId++
  overlayLanguages = getSettings()
  console.log("[overlay] showOverlayLoading near:", JSON.stringify(near))
  const win = ensureOverlay()
  positionResultWindow(win, near)
  win.show()
  win.focus()
  win.moveTop()
  console.log("[overlay] window shown, isVisible:", win.isVisible(), "bounds:", JSON.stringify(win.getBounds()))
  sendToOverlay({
    detected: "",
    recognized: "",
    translated: "",
    sourceLabel: "",
    targetLabel: "",
    loading: true,
  })
}

function showOverlayResult(r: OverlayResultData): void {
  console.log("[overlay] showOverlayResult, recognized len:", r.recognized.length, "translated len:", r.translated.length, "error:", r.error ?? "none")
  const win = ensureOverlay()
  if (!win.isVisible()) {
    win.show()
    win.focus()
    win.moveTop()
  }
  sendToOverlay({ ...r, loading: false })
}

function ensureMathWindow(): BrowserWindow {
  if (mathWindow && !mathWindow.isDestroyed()) return mathWindow
  mathWindow = new BrowserWindow({
    width: 880,
    height: 640,
    frame: false,
    transparent: false,
    resizable: true,
    minWidth: 360,
    minHeight: 240,
    skipTaskbar: IS_LINUX,
    show: false,
    title: "数学解析结果",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#202226" : "#f6f7f9",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  loadRenderer(mathWindow, "math")
  mathWindow.webContents.once("did-finish-load", () => {
    console.log("[math] renderer did-finish-load")
    mathWindow?.webContents.on("console-message", (_e, _level, msg) => {
      console.log("[math:renderer]", msg)
    })
    if (pendingMathData) {
      console.log("[math] sending pending data after load")
      mathWindow?.webContents.send("math:result", pendingMathData)
      pendingMathData = null
    }
  })
  mathWindow.on("closed", () => {
    cancelMathRequest()
    pendingMathData = null
    mathWindow = null
  })
  return mathWindow
}

function sendToMath(data: MathResultData): void {
  const win = ensureMathWindow()
  if (win.webContents.isLoading()) {
    pendingMathData = data
  } else {
    win.webContents.send("math:result", data)
  }
}

function showMathLoading(near: CaptureBounds): void {
  console.log("[math] showMathLoading near:", JSON.stringify(near))
  const win = ensureMathWindow()
  positionResultWindow(win, near)
  win.show()
  win.focus()
  win.moveTop()
  sendToMath({
    markdown: "",
    latex: "",
    loading: true,
    defaultFormat: getSettings().math.outputFormat,
  })
}

function showMathResult(r: MathResultData): void {
  console.log("[math] showMathResult, md len:", r.markdown.length, "tex len:", r.latex.length, "error:", r.error ?? "none")
  const win = ensureMathWindow()
  if (!win.isVisible()) {
    win.show()
    win.focus()
    win.moveTop()
  }
  sendToMath({
    ...r,
    loading: false,
    defaultFormat: getSettings().math.outputFormat,
  })
}

async function onMathCaptured(
  base64: string,
  rect: CaptureBounds,
) {
  console.log("[onMathCaptured] rect:", JSON.stringify(rect), "base64 len:", base64.length)
  cancelMathRequest()
  const requestId = mathRequestId
  const controller = new AbortController()
  mathAbortController = controller
  const s = getSettings()
  showMathLoading(rect)
  try {
    const quick = quickMode
    const res = await library.user("math", s, quick, controller.signal,
      opts => parseMath(base64, { ...opts, quickMode:quick, signal:controller.signal }))
    if (requestId !== mathRequestId) return
    console.log("[onMathCaptured] API result: md len:", res.markdown.length, "tex len:", res.latex.length)
    showMathResult({ markdown: res.markdown, latex: res.latex, imageBase64: base64 })
  } catch (error: unknown) {
    if (requestId !== mathRequestId) return
    const message = errorMessage(error)
    console.error("[onMathCaptured] API error:", message)
    showMathResult({
      imageBase64: base64,
      markdown: "",
      latex: "",
      error: message,
    })
  } finally {
    if (mathAbortController === controller) mathAbortController = null
  }
}

async function onCaptured(
  base64: string,
  rect: CaptureBounds,
) {
  console.log("[onCaptured] rect:", JSON.stringify(rect), "base64 len:", base64.length)
  cancelTranslationRequest()
  const requestId = translationRequestId
  const controller = new AbortController()
  translationAbortController = controller
  const s = getSettings()
  showOverlayLoading(rect)
  try {
    const src = findLanguage(s.sourceLanguages, s.currentSourceId)
    const tgt = findLanguage(s.targetLanguages, s.currentTargetId)
    const quick = quickMode
    const res = await library.user("screen", s, quick, controller.signal,
      opts => translateScreenshot(base64,src,tgt,{ ...opts, quickMode:quick, signal:controller.signal }))
    if (requestId !== translationRequestId) return
    console.log("[onCaptured] translation completed")
    showOverlayResult({
      detected: res.detected_language,
      recognized: res.recognized,
      translated: res.translated,
      sourceLabel: src.id === "auto" ? res.detected_language || "识别结果" : src.name,
      targetLabel: tgt.name,
    })
  } catch (error: unknown) {
    if (requestId !== translationRequestId) return
    const message = errorMessage(error)
    console.error("[onCaptured] API error:", message)
    showOverlayResult({
      detected: "",
      recognized: "",
      translated: "",
      sourceLabel: "",
      targetLabel: "",
      error: message,
    })
  } finally {
    if (translationAbortController === controller) {
      translationAbortController = null
    }
  }
}

function openSettings(manage = false) {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show()
    settingsWindow.focus()
    if (manage) settingsWindow.webContents.send("library:open")
    return
  }
  settingsWindow = new BrowserWindow({
    width: 946,
    height: 740,
    minWidth: 480,
    minHeight: 380,
    title: "截图翻译 · 设置",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#202226" : "#f6f7f9",
    skipTaskbar: IS_LINUX,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  settingsWindow.removeMenu()
  if (manage) settingsWindow.webContents.once("did-finish-load", () => settingsWindow?.webContents.send("library:open"))
  loadRenderer(settingsWindow, "settings")
  settingsWindow.on("closed", () => {
    settingsWindow = null
  })
}

function showCaptureError(
  error: Error,
  rect: CaptureRect | null,
  mode: CaptureMode,
): void {
  if (!rect) {
    showNotification("截图失败", error.message)
    return
  }
  if (mode === "math") {
    cancelMathRequest()
    showMathLoading(rect)
    showMathResult({ markdown: "", latex: "", error: error.message })
  } else {
    cancelTranslationRequest()
    showOverlayLoading(rect)
    showOverlayResult({
      detected: "",
      recognized: "",
      translated: "",
      sourceLabel: "",
      targetLabel: "",
      error: error.message,
    })
  }
}

function setupIpc() {
  initScreenshotModule((base64, rect, mode: CaptureMode) => {
    if (mode === "math") onMathCaptured(base64, rect)
    else onCaptured(base64, rect)
  }, showCaptureError)

  ipcMain.on("overlay:close", (event) => {
    if (!isWindowSender(event.sender, overlayWindow)) return
    cancelTranslationRequest()
    overlayWindow?.hide()
  })
  ipcMain.on("overlay:copy", (event, text: unknown) => {
    if (!isWindowSender(event.sender, overlayWindow)) return
    if (typeof text === "string" && text) clipboard.writeText(text)
  })
  ipcMain.handle("overlay:translate", async (event, input: unknown) => {
    assertWindowSender(event.sender, overlayWindow)
    if (!input || typeof input !== "object") throw new Error("无效的翻译请求")
    const data = input as Record<string, unknown>
    if (data.sessionId !== overlaySessionId || !overlayWindow?.isVisible()) return null
    if (typeof data.text !== "string" || !data.text.trim()) throw new Error("请先输入原文")
    if (data.text.length > 50_000) throw new Error("原文过长，请分段翻译（最多 50,000 字符）")
    const s = getSettings()
    const src = s.sourceLanguages.find((language) => language.id === data.sourceId)
    const tgt = s.targetLanguages.find((language) => language.id === data.targetId)
    if (!src || !tgt) throw new Error("语言配置已变化，请重新打开翻译窗口")
    if (s.service !== "custom" && !s.goApiKey) throw new Error("请先在设置中填写 OpenCode Go API Key，再重试")
    cancelTranslationRequest()
    const requestId = translationRequestId
    const controller = new AbortController()
    translationAbortController = controller
    try {
      const text = data.text
      const result = await library.user("text", s, quickMode, controller.signal,
        opts => translateText(text,src,tgt,{ ...opts, quickMode, signal:controller.signal }))
      return requestId === translationRequestId ? result : null
    } catch (error: unknown) {
      if (requestId !== translationRequestId) return null
      throw error
    } finally {
      if (translationAbortController === controller) translationAbortController = null
    }
  })

  ipcMain.on("math:close", (event) => {
    if (!isWindowSender(event.sender, mathWindow)) return
    cancelMathRequest()
    mathWindow?.hide()
  })
  ipcMain.on("math:copy", (event, text: unknown) => {
    if (!isWindowSender(event.sender, mathWindow)) return
    if (typeof text === "string" && text) clipboard.writeText(text)
  })
  ipcMain.on("math:set-format", (event, format: unknown) => {
    if (!isWindowSender(event.sender, mathWindow)) return
    const fmt = format === "tex" ? "tex" : "md"
    const cur = getSettings().math?.outputFormat
    if (cur === fmt) return
    setSettings({ math: { outputFormat: fmt } })
    console.log("[math] persisted default format:", fmt)
  })
  ipcMain.handle("math:save", async (event, content: unknown, format: unknown) => {
    assertWindowSender(event.sender, mathWindow)
    const win = mathWindow
    if (!win || win.isDestroyed() || typeof content !== "string" || !content) return
    const ext = format === "tex" ? "tex" : "md"
    const label = format === "tex" ? "LaTeX" : "Markdown"
    const result = await dialog.showSaveDialog(win, {
      defaultPath: `math-output.${ext}`,
      filters: [{ name: label, extensions: [ext] }],
    })
    if (!result.canceled && result.filePath) {
      try {
        await fs.promises.writeFile(result.filePath, content, "utf-8")
        return result.filePath
      } catch (error: unknown) {
        const message = errorMessage(error)
        console.error("[math:save] write failed:", message)
        throw new Error(message)
      }
    }
    return null
  })

  ipcMain.handle("library:action", (event, action: Action) => {
    assertWindowSender(event.sender, settingsWindow)
    return library.action(action)
  })
  ipcMain.handle("settings:get", (event) => {
    assertWindowSender(event.sender, settingsWindow)
    return settingsForRenderer()
  })
  ipcMain.handle("settings:check-shortcuts", (event, draft: ShortcutConfig) => {
    assertWindowSender(event.sender, settingsWindow)
    return checkShortcuts(globalShortcut, draft, DEFAULT_SETTINGS.shortcuts)
  })
  ipcMain.handle("settings:probe", (event, config: CustomService) => {
    assertWindowSender(event.sender, settingsWindow)
    return probeService(config)
  })
  ipcMain.handle("settings:set", async (event, patch: unknown) => {
    assertWindowSender(event.sender, settingsWindow)
    return queueSettingsChange(() => {
      const input = patch as Partial<ReturnType<typeof getSettings>>
      if (input?.model && input.service !== "custom" && input.model !== getSettings().model) {
        if (!available(library.data).some(e => e.id === input.model)) throw Error("模型不可用，请重新选择")
        if (library.data.policy.fastest) library.action({type:"policy",policy:{fastest:false}})
      }
      return setSettings(patch)
    })
  })
  ipcMain.handle("settings:reset", async (event) => {
    assertWindowSender(event.sender, settingsWindow)
    return queueSettingsChange(() => resetSettings())
  })

  ipcMain.on("open-external", (event) => {
    if (!isWindowSender(event.sender, settingsWindow)) return
    void shell.openExternal("https://opencode.ai/auth").catch((error: unknown) => {
      console.error("[external] failed to open URL:", errorMessage(error))
    })
  })

}

function syncLaunchAtLogin(enabled: boolean): void {
  if (process.platform !== "win32") return
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
  })
}

async function startApplication() {
  library = createLibrary(() => quickMode, refreshModels)
  switcher = createSwitcher(chooseModel)
  try {
    syncLaunchAtLogin(getSettings().launchAtLogin)
    await syncLinuxAutoStart(getSettings().autoStart)
  } catch (error: unknown) {
    console.error("[autostart] failed to synchronize:", errorMessage(error))
  }

  tray = new Tray(makeTrayIcon())
  setupIpc()
  updateTrayMenu()
  registerShortcuts()
  library.start()

  // First-run: prompt for API key
  if (needsGoKey()) {
    openSettings()
  }

  app.on("activate", () => {
    openSettings()
  })
}

app.on("will-quit", () => {
  library?.stop()
  switcher?.cancel()
  globalShortcut.unregisterAll()
  closeSelection()
  cancelTranslationRequest()
  cancelMathRequest()
})

// Keep running in tray even when all windows closed
app.on("window-all-closed", () => {
  // do nothing; stay in tray
})
