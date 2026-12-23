export interface ShortcutConfig {
  screenshot: string
  selection: string
  quickScreenshot: string
  math: string
  cycleModel: string
  cycleSource: string
  cycleTarget: string
}

export type ShortcutAction = keyof ShortcutConfig
export type ShortcutStatus = "available" | "disabled" | "duplicate" | "invalid" | "unavailable"
export type ShortcutReport = Record<ShortcutAction, {
  status: ShortcutStatus
  suggestion?: string
}>
