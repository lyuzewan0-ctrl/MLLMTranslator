import type { Service, Group, Policy, Sample } from "../../shared/library"
import { Entry, restoreEntries, validId } from "./catalog"
import { Dataset, groups, rank } from "./ranking"

export const HOUR = 3600_000
export const defaults: Policy = {
  automatic: false, fastest: false, refreshHours: 24, fullHours: 24, priorityHours: 6,
  count: 5, days: 7, budget: 6, lead: 15, rounds: 2,
}

export function policyFrom(p: Partial<Policy> = {}, fallback = defaults): Policy {
  function number(k: keyof Policy, min: number, max: number) {
    const value = p[k]
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
      ? value : fallback[k] as number
  }
  return {
    automatic: false,
    fastest: typeof p.fastest === "boolean" ? p.fastest : fallback.fastest,
    refreshHours: number("refreshHours", 1, 168), fullHours: number("fullHours", 1, 168),
    priorityHours: number("priorityHours", 1, 168), count: number("count", 1, 10),
    days: number("days", 1, 30), budget: number("budget", 1, 500),
    lead: number("lead", 0, 80), rounds: number("rounds", 1, 5),
  }
}

export interface State extends Dataset {
  favorites: string[]
  service: Service
  checked: number
  retry: number
  cooldown: number
  day: string
  used: number
}

function ids(list: unknown) {
  return Array.isArray(list) ? [...new Set(list.filter(validId))].slice(0,4096) : []
}

export function prune(data: State, now = Date.now()) {
  const cutoff = now - data.policy.days * 24 * HOUR
  data.samples = data.samples.filter(s => s.at > cutoff && s.at <= now).slice(-20000)
  const day = new Date(now).toDateString()
  if (day !== data.day) {
    data.day = day
    data.used = 0
  }
}

function validSample(s: Sample) {
  return validId(s?.id) && groups.includes(s.group) && Number.isFinite(s.at) && Number.isFinite(s.ms) && s.ms >= 0 &&
    ["ok","invalid","timeout","error"].includes(s.result) && ["short","long","text","math","live"].includes(s.fixture)
}

export function restore(raw: Partial<State> = {}, service:Service = "go", seed?: Entry[]): State {
  const state: State = {
    service, favorites:ids(raw.favorites), policy: policyFrom(raw.policy ?? {}), pins: ids(raw.pins), disabled: ids(raw.disabled),
    entries: restoreEntries(raw.entries,seed), checked: Number(raw.checked) || 0, retry: Number(raw.retry) || 0,
    cooldown: Number(raw.cooldown) || 0, used: Math.max(0, Number(raw.used) || 0), day: raw.day ?? "",
    samples: Array.isArray(raw.samples) ? raw.samples.filter(validSample) : [], rankings: {},
  }
  prune(state)
  for (const group of groups) {
    const previous = raw.rankings?.[group]
    if (previous) state.rankings[group] = { ids: ids(previous.ids), streaks: previous.streaks ?? {} }
    state.rankings[group] = rank(state, group).ranking
  }
  return state
}

export function available(data: State) {
  return data.entries.filter(e => e.verified && !e.offline && !data.disabled.includes(e.id))
}

export function pick(data: State, id: string, group: Group) {
  const { priority, recommended, rows, balanced } = rank(data,group)
  const current = rows.find(r => r.id === id)
  if (data.policy.fastest && recommended) return recommended
  if (data.service === "custom" && !current) return ""
  if (data.service !== "go" && (!current || ["offline","disabled"].includes(current.state))) {
    return balanced ?? priority[0]?.id ?? ""
  }
  if (current && (current.state === "ready" || current.state === "missing")) return id
  if (current?.state === "unstable") {
    const recent = data.samples.filter(s => s.group === group && s.id === id).slice(-4)
    if (recent.filter(s => s.result !== "ok").length < 2 || recent.at(-1)?.result === "ok") return id
  }
  // Do not rewrite the stored preference on outage. If all tests failed, allow
  // the user to retry the configured model rather than locking out the app.
  return priority[0]?.id ?? available(data).find(m => m.id === id)?.id ?? available(data)[0]?.id ?? id
}

export function record(data: State, sample: Sample, complete: boolean) {
  data.samples.push(sample)
  prune(data)
  const group = sample.group
  data.rankings[group] = rank(data, group, new Set(complete ? [sample.id] : [])).ranking
}
