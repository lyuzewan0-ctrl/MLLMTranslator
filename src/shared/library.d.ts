export type Scene = "screen" | "text" | "math"
export type Mode = "quick" | "thinking"
export type Group = `${Scene}:${Mode}`
export type Outcome = "ok" | "invalid" | "timeout" | "error"
export interface Sample {
  id: string
  group: Group
  at: number
  ms: number
  fixture: "short" | "long" | "text" | "math" | "live"
  result: Outcome
}

export interface Policy {
  automatic: boolean
  fastest: boolean
  refreshHours: number
  fullHours: number
  priorityHours: number
  count: number
  days: number
  budget: number
  lead: number
  rounds: number
}

export interface Choice {
  id: string
  name: string
  pinned: boolean
  ms: number | null
}
export interface Row extends Choice {
  priority: number
  state: "pending" | "offline" | "disabled" | "unstable" | "ready" | "missing"
  rate: number | null
  last: number
  count: number
}
export interface LibraryView {
  policy: Policy
  current: string
  group: Group
  recommended?: string
  rows: Row[]
  used: number
  checked: number
  status: string
  running: boolean
  enabled: boolean
  history?: Sample[]
}
export interface Action {
  type: "view" | "pin" | "disable" | "refresh" | "test" | "stop" | "policy" | "defaults" | "history"
  id?: string
  group?: Group
  policy?: Partial<Policy>
}
export interface SwitchView {
  rows: Choice[]
  current: Choice
  index: number
  expanded: boolean
  more: boolean
  hint: string
  group: Group
  session: number
}
