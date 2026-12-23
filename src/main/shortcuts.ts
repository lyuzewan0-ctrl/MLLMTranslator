import type { globalShortcut } from "electron"
import type { ShortcutAction, ShortcutConfig, ShortcutReport, ShortcutStatus } from "../shared/shortcuts"

type Registry = Pick<typeof globalShortcut, "isRegistered" | "register" | "unregister">

const aliases = new Map([
  ["control", "ctrl"], ["option", "alt"], ["command", "cmd"], ["super", "meta"],
  ["commandorcontrol", process.platform === "darwin" ? "cmd" : "ctrl"],
  ["cmdorctrl", process.platform === "darwin" ? "cmd" : "ctrl"],
  ["return", "enter"], ["escape", "esc"],
])

const modifiers = new Set(["ctrl", "cmd", "alt", "altgr", "shift", "meta"])

// Electron accepts multiple non-modifier keys but silently drops all except one.
// Check the shape here and let Electron validate individual key names.
export function shortcutId(accel: string): string {
  if (!accel || accel.length > 128) return ""
  const parts = accel.toLowerCase().split("+").map(part => aliases.get(part) ?? part)
  if (parts.includes("") || parts.filter(part => !modifiers.has(part)).length !== 1) return ""
  return [...new Set(parts)].sort().join("+")
}

export function accelerator(value: unknown): string {
  return typeof value === "string" ? value.split("+").map(part => part.trim()).join("+") : ""
}

function probe(registry: Registry, accel: string): ShortcutStatus {
  if (!accel) return "disabled"
  if (!shortcutId(accel)) return "invalid"
  try {
    // isRegistered only sees our own bindings. Never release a live callback.
    if (registry.isRegistered(accel)) return "available"
    if (!registry.register(accel, () => {})) return "unavailable"
  } catch {
    return "invalid"
  }
  registry.unregister(accel)
  return "available"
}

function* candidates(accel: string, defaultAccel: string) {
  const preferred = accel.split("+").at(-1)?.toUpperCase()
  const fallback = defaultAccel.split("+").at(-1)
  for (const letter of new Set([preferred, fallback])) {
    if (!letter || !/^[A-Z0-9]$/.test(letter)) continue
    for (const prefix of ["Ctrl+Alt", "Ctrl+Alt+Shift", "Alt+Shift", "Ctrl+Shift"]) {
      yield prefix + "+" + letter
    }
  }
  for (let n = 1; n <= 9; n++) yield "Ctrl+Alt+Shift+" + n
}

export function checkShortcuts(registry: Registry, draft: ShortcutConfig, defaults: ShortcutConfig): ShortcutReport {
  const actions = Object.keys(defaults) as ShortcutAction[]
  const reserved = new Set<string>()
  const duplicates = new Set<string>()
  for (const action of actions) {
    const key = shortcutId(accelerator(draft[action]))
    if (!key) continue
    if (reserved.has(key)) duplicates.add(key)
    reserved.add(key)
  }

  const report = {} as ShortcutReport
  for (const action of actions) {
    const accel = accelerator(draft[action])
    const status = duplicates.has(shortcutId(accel)) ? "duplicate" : probe(registry, accel)
    report[action] = { status }
    if (status === "available" || status === "disabled") continue

    for (const candidate of candidates(accel, defaults[action])) {
      const key = shortcutId(candidate)
      if (reserved.has(key) || probe(registry, candidate) !== "available") continue
      report[action].suggestion = candidate
      reserved.add(key)
      break
    }
  }
  return report
}
