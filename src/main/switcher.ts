import { t, locale } from "../i18n/index.mjs"
import { BrowserWindow, globalShortcut, ipcMain, powerMonitor, screen } from "electron"
import path from "node:path"
import type { Choice, LibraryView, SwitchView } from "../shared/library"
import { accelerator, shortcutId } from "./shortcuts"

export function popupBounds(area: Electron.Rectangle, count: number) {
  const width = Math.min(372, area.width-12)
  const height = Math.min(134 + 48*Math.min(8,count), area.height-12)
  return { x:area.x+area.width-width-6, y:area.y+area.height-height-6, width,height }
}

export function choices(view: LibraryView) {
  const item = ({ id,name,pinned,ms }: Choice) => ({ id,name,pinned,ms })
  const priority = view.rows.filter(r => r.priority).sort((a,b) => a.priority-b.priority)
  const rest = view.rows.filter(r => !r.priority && ["ready","missing","unstable"].includes(r.state))
  const all = [...priority,...rest].map(item)
  return { all, first: priority.length || Math.min(5,all.length), current: all.find(r => r.id === view.current) }
}

export function advance(index: number, delta: number, length: number) {
  return index < 0 && delta < 0 ? length-1 : (index+delta+length) % length
}

function windowsKeys() {
  if (process.platform !== "win32") return
  try {
    const user32 = require("koffi").load("user32.dll")
    const state = user32.func("short __stdcall GetAsyncKeyState(int key)")
    const foreground = user32.func("uintptr_t __stdcall GetForegroundWindow()")
    return { down: (key: number) => state(key) < 0, foreground: () => foreground() }
  } catch { return }
}

const modifierKeys: Record<string,number> = { alt:18, ctrl:17, shift:16, meta:91, cmd:91 }
const names: Record<string,string> = { alt:"Alt", ctrl:"Ctrl", shift:"Shift", meta:"Super", cmd:"Command" }

export class Switcher {
  private win?: BrowserWindow
  private ready = false
  private keys = windowsKeys()
  private session?: SwitchView
  private serial = 0
  private all: Choice[] = []
  private count = 0
  private registered: string[] = []
  private poll?: NodeJS.Timeout
  private timer?: NodeJS.Timeout
  private heldSince = 0
  private blocked?: number
  private release?: number

  constructor(private choose: (id:string) => void) {
    ipcMain.on("switch:pick", (event, serial, id) => {
      if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents ||
          !this.session || serial !== this.session.session) return
      if (id === null) this.expand()
      else if (this.session.rows.some(r => r.id === id)) this.finish(id)
    })
    powerMonitor.on("lock-screen", () => this.cancel())
    powerMonitor.on("suspend", () => this.cancel())
    screen.on("display-removed", () => this.cancel())
    this.prepare()
  }

  private prepare() {
    const win = new BrowserWindow({
      title:t("picker.title"), frame:false, show:false, focusable:false, skipTaskbar:true,
      transparent:true, hasShadow:false, resizable:false, alwaysOnTop:true,
      backgroundColor:"#00000000", width:372, height:374,
      webPreferences:{ preload:path.join(__dirname,"../preload/preload.js"), sandbox:true, additionalArguments:["--ui-locale=" + locale()], contextIsolation:true },
    })
    this.win = win
    win.setAlwaysOnTop(true,"pop-up-menu")
    win.once("closed", () => { this.win = undefined; this.ready = false; this.cancel() })
    win.webContents.on("render-process-gone", () => win.destroy())
    void win.loadFile(path.join(__dirname,"../renderer/switcher/index.html")).then(() => {
      if (this.win !== win) return
      this.ready = true
      this.paint()
    }).catch(() => win.destroy())
  }

  trigger(view: LibraryView, shortcut: string) {
    if (this.blocked && this.keys?.down(this.blocked)) return
    this.blocked = undefined
    if (this.session) {
      if (this.heldSince && Date.now()-this.heldSince > 200) return
      return this.move(1)
    }
    const {all,first,current} = choices(view)
    if (!current || !all.length) return
    if (!this.win) this.prepare()
    const parts = shortcutId(accelerator(shortcut)).split("+")
    const modifiers = parts.filter(k => modifierKeys[k])
    const key = parts.find(k => !modifierKeys[k])
    const held = modifiers.find(k => k !== "shift") ?? modifiers[0]
    this.release = this.keys && held ? modifierKeys[held] : undefined
    const rows = all.slice(0,first)
    this.count = first
    this.all = all
    this.session = { rows, current, session:++this.serial, expanded:false, more:first<all.length,
      index:advance(rows.findIndex(r => r.id === current.id),1,first),
      hint:this.release ? t("picker.release", { key:names[held] }) : t("picker.pause"), group:view.group }
    const keys = this.keys
    if (keys && this.release && !keys.down(this.release)) return this.confirm()
    // Only claim navigation chords for this session. Never unregister an
    // accelerator owned by another application or the user's other bindings.
    const prefix = modifiers.map(k => names[k]).join("+")
    const bind = (suffix:string, fn:()=>void) => {
      const accel = prefix + "+" + suffix
      try {
        if (!globalShortcut.isRegistered(accel) && globalShortcut.register(accel,fn)) this.registered.push(accel)
      } catch { /* unsupported accelerator on this desktop */ }
    }
    if (prefix) {
      if (!modifiers.includes("shift") && key) bind("Shift+" + key, () => this.move(-1))
      bind("Up", () => this.move(-1))
      bind("Down", () => this.move(1))
      bind("Escape", () => this.cancel())
      bind("Right", () => this.expand())
      for (let n=0; n<Math.min(5,first); n++) bind(String(n+1), () => this.move(0,n))
    }
    if (keys && this.release) {
      const foreground = keys.foreground()
      const vk = key && /^[a-z0-9]$/.test(key) ? key.toUpperCase().charCodeAt(0) : 0
      this.heldSince = vk && keys.down(vk) ? Date.now() : 0
      this.poll = setInterval(() => {
        if (vk && !keys.down(vk)) this.heldSince = 0
        if (keys.down(27) || keys.foreground() !== foreground) this.cancel()
        else if (!keys.down(this.release!)) this.confirm()
      }, 16)
    }
    this.paint()
  }

  private expand() {
    const s = this.session
    if (!s) return
    s.expanded = !s.expanded
    s.rows = this.all.slice(0,s.expanded ? this.all.length : this.count)
    if (s.index >= s.rows.length) s.index = 0
    this.paint()
  }

  private move(delta: number, index?: number) {
    const s = this.session
    if (!s) return
    s.index = index ?? advance(s.index,delta,s.rows.length)
    this.paint()
  }

  private paint() {
    const s = this.session
    if (!s) return
    clearTimeout(this.timer)
    this.timer = this.release ? setTimeout(() => this.cancel(),15000) : setTimeout(() => this.confirm(),1450)
    if (!this.win || !this.ready) return
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    this.win.setBounds(popupBounds(display.workArea,s.rows.length))
    this.win.webContents.send("switch:view",s)
    if (!this.win.isVisible()) this.win.showInactive()
  }

  private confirm() {
    this.finish(this.session?.rows[this.session.index].id)
  }

  cancel() {
    this.finish()
  }

  private finish(id?: string) {
    if (!this.session) return
    this.session = undefined
    clearInterval(this.poll)
    clearTimeout(this.timer)
    this.win?.hide()
    for (const accel of this.registered.splice(0)) globalShortcut.unregister(accel)
    if (this.release && this.keys?.down(this.release)) {
      this.blocked = this.release
      const until = Date.now()+15000
      const reset = setInterval(() => {
        if (!this.blocked || !this.keys?.down(this.blocked) || Date.now()>until) {
          this.blocked = undefined
          clearInterval(reset)
        }
      },20)
      reset.unref()
    }
    if (id) this.choose(id)
  }
}
