export type Service = "openrouter" | "go" | "siliconflow" | "vercel" | "zen" | "custom" | "ollama" | "lmstudio"
export interface Profile {
  apiKey: string
  model: string
  zdr: boolean
  denyTraining: boolean
  sort: "default" | "price" | "latency"
  only: string
}
export interface ProviderInfo {
  name: string
  billing: string
  local?: boolean
  link?: string
  defaultModel: string
}
export interface Metadata {
  vision?: boolean
  input?: number
  output?: number
  currency?: "USD" | "CNY"
  extra?: boolean
  thinking?: boolean
}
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
export interface Row extends Choice, Metadata {
  favorite?: boolean
  score?: number
  priority: number
  state: "pending" | "offline" | "disabled" | "unstable" | "ready" | "missing"
  rate: number | null
  last: number
  count: number
}
export interface LibraryView {
  service?: Service
  provider?: string
  quota?: string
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
  service?: Service
  confirmed?: boolean
  type: "favorite" | "view" | "pin" | "disable" | "refresh" | "test" | "stop" | "policy" | "defaults" | "history"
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
