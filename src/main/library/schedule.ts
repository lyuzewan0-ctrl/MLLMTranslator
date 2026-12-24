import type { Group, Mode } from "../../shared/library"
import type { Fixture } from "./benchmark"
import { HOUR, State } from "./state"
import { rank } from "./ranking"

export interface Job { id: string; group: Group; fixture: Fixture }

export function plan(data: State, mode: Mode, manual?: { group: Group; id?: string }, now = Date.now()) {
  const jobs: Job[] = []
  const last = new Map<string, number>()
  for (const s of data.samples) if (s.fixture !== "live") last.set(s.group + ":" + s.id + ":" + s.fixture, s.at)
  const { policy } = data
  const entries = data.entries.filter(e => !data.disabled.includes(e.id) && !e.offline && (!e.missing || manual) &&
    (!manual?.id || e.id === manual.id))
  for (const e of entries) {
    if (!e.verified && (!manual || manual.id || manual.group === "screen:quick") &&
        (manual || !e.attempted || now-e.attempted >= policy.fullHours*HOUR)) {
      if (e.vision === false) jobs.push({id:e.id,group:"text:quick",fixture:"text"})
      else jobs.push({ id:e.id, group:"screen:quick", fixture:"short" }, { id:e.id, group:"screen:quick", fixture:"long" })
    }
  }
  const groups: Group[] = manual ? [manual.group] : [`screen:${mode}`, `text:${mode}`, `math:${mode}`]
  const due: (Job & { last: number })[] = []
  for (const group of groups) {
    const priority = rank(data,group).ranking.ids
    const fixtures: Fixture[] = group.startsWith("screen") ? ["short","long"] : group.startsWith("math") ? ["math"] : ["text"]
    for (const e of entries) {
      if (!e.verified || (!group.startsWith("text") && e.vision === false)) continue
      const hours = priority.includes(e.id) ? Math.min(policy.priorityHours,policy.fullHours) : policy.fullHours
      for (const fixture of fixtures) {
        const at = last.get(group + ":" + e.id + ":" + fixture) ?? 0
        if (manual || !at || now-at >= hours*HOUR) due.push({ id:e.id, group, fixture, last:at })
      }
    }
  }
  // Oldest first prevents starvation on small daily budgets.
  return jobs.concat(due.sort((a,b) => a.last-b.last))
}
