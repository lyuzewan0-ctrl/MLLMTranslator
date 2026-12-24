import type { Service, Group, Policy, Row, Sample } from "../../shared/library"
import type { Entry } from "./catalog"

export const groups: Group[] = ["screen:quick","screen:thinking","text:quick","text:thinking","math:quick","math:thinking"]
export interface Ranking {
  ids: string[]
  streaks: Record<string, number>
}

export function median(values: number[]) {
  if (!values.length) return null
  const sorted = [...values].sort((a,b) => a-b)
  const mid = Math.floor(sorted.length / 2)
  return Math.round((sorted[mid] + sorted[(sorted.length-1) >> 1]) / 2)
}

export function metrics(samples: Sample[]) {
  const tests = samples.filter(s => s.fixture !== "live")
  const live = samples.filter(s => s.fixture === "live")
  const good = samples.filter(s => s.result === "ok")
  const valid = tests.filter(s => s.result === "ok")
  const recent = samples.slice(-10)
  const times = valid.map(s => s.ms)
  const typical = median(times)
  const rate = samples.length ? good.length / samples.length : null
  // A successful live request cannot overrule a failed reference image.
  const badReference = tests.some((test, i) => test.result === "invalid" &&
    !tests.slice(i+1).some(next => next.fixture === test.fixture && next.result === "ok"))
  const unstable = badReference ||
    (recent.length >= 2 && recent.slice(-2).every(s => s.result !== "ok")) ||
    (recent.length >= 4 && (recent.filter(s => s.result !== "ok").length > recent.length * .25 ||
      recent.filter(s => s.result === "timeout").length > recent.length * .15)) ||
    (tests.length >= 3 && valid.length < tests.length * .75) ||
    (times.length >= 4 && typical !== null && times.filter(ms => ms > typical * 3).length >= times.length / 3)
  const ms = typical ?? median(good.map(s => s.ms))
  const both = !samples[0]?.group.startsWith("screen:") || (valid.some(s => s.fixture === "short") && valid.some(s => s.fixture === "long"))
  const proven = !unstable && (valid.length >= 2 && both || !tests.length && live.length >= 3 && good.length >= 3)
  return { ms, rate, proven, unstable, last: samples.at(-1)?.at ?? 0, count: samples.length }
}

export interface Dataset {
  service?: Service
  favorites?: string[]
  entries: Entry[]
  samples: Sample[]
  disabled: string[]
  pins: string[]
  policy: Policy
  rankings: Partial<Record<Group, Ranking>>
}

// Lower scores prefer inexpensive, stable models. Missing observations have
// neutral latency. This estimates operating cost and responsiveness, not quality.
function score(r: Row) {
  const cost = r.input === undefined || r.output === undefined ? 2 :
    (r.input+r.output)/(r.currency === "CNY" ? 7 : 1)
  return Math.log1p(cost) + Math.log1p((r.ms ?? 2500)/1000) + (1-(r.rate ?? 0.9))*5 +
    (r.vision === false ? 0.2 : 0)
}

export function rank(data: Dataset, group: Group, completed: ReadonlySet<string> = new Set()) {
  const { policy, pins, disabled } = data
  const byModel = new Map<string, Sample[]>()
  for (const s of data.samples) if (s.group === group) {
    if (!byModel.has(s.id)) byModel.set(s.id, [])
    byModel.get(s.id)!.push(s)
  }
  const proven = new Set<string>()
  const rows: Row[] = data.entries.filter(e=>group.startsWith("text") || e.vision !== false).map(e => {
    const { proven: enough, unstable, ...stats } = metrics(byModel.get(e.id) ?? [])
    if (enough) proven.add(e.id)
    return { vision:e.vision !== false, input:e.input, output:e.output, currency:e.currency, extra:e.extra,
      favorite:data.favorites?.includes(e.id), id: e.id, name: e.name, pinned: pins.includes(e.id), priority: 0, ...stats,
      state: disabled.includes(e.id) ? "disabled" : e.offline ? "offline" : !e.verified ? "pending"
        : unstable ? "unstable" : e.missing ? "missing" : "ready" }
  })
  const eligible = rows.filter(r => r.state === "ready")
  for (const r of rows) r.score = score(r)
  if (data.service !== "go") eligible.sort((a,b)=>a.score! - b.score!)
  const balanced = eligible.find(r=> !/contributor|:batch$|^openrouter\//i.test(r.id))?.id
  const fastest = eligible.filter(r => proven.has(r.id)).sort((a,b) => a.ms! - b.ms! || b.rate! - a.rate!)
  const pool = [...fastest, ...eligible.filter(r => !proven.has(r.id))]
  const lookup = new Map(eligible.map(r=>[r.id,r]))
  const pinned = pins.map(id=>lookup.get(id)).filter((r):r is Row=>!!r)
  const previous = data.rankings[group]
  const selected = [...pinned]
  const limit = Math.max(policy.count, selected.length)
  const add = (row: Row) => {
    if (selected.length < limit && !selected.includes(row)) selected.push(row)
  }
  // Fill vacant or unmeasured slots first. Only completed rounds may challenge
  // an established incumbent. Merely opening settings cannot advance a streak.
  const established = (previous?.ids ?? []).filter(id => proven.has(id))
  for (const id of established.length >= limit ? established : []) {
    const row = fastest.find(r => r.id === id)
    if (row) add(row)
  }
  pool.forEach(add)
  const streaks: Record<string, number> = Object.create(null)
  for (const candidate of fastest) {
    if (selected.includes(candidate)) continue
    const slowest = selected.filter(r => !r.pinned).sort((a,b) => b.ms! - a.ms!)[0]
    if (!slowest || candidate.ms! >= slowest.ms! * (1-policy.lead/100)) break
    const key = JSON.stringify([candidate.id,slowest.id])
    const wins = (previous?.streaks[key] ?? 0) + Number(completed.has(candidate.id))
    if (wins >= policy.rounds) selected[selected.indexOf(slowest)] = candidate
    else streaks[key] = wins
  }
  selected.forEach((r,i) => r.priority = i+1)
  const ranking = { ids: selected.map(r => r.id), streaks }
  return { rows, ranking, balanced, recommended: fastest[0]?.id, priority: selected }
}
