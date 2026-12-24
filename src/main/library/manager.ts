import { t } from "../../i18n/index.mjs"
import { setTimeout as pause } from "node:timers/promises"
import type { Action, Group, LibraryView, Mode, Scene, Service } from "../../shared/library"
import { activeService, profile, configured, destination, services, providers } from "../services"
import type { Settings } from "../store"
import { setVerified } from "../models"
import { ApiFailure, apiError } from "../api"
import { benchmark, failure } from "./benchmark"
import { reconcile, validId } from "./catalog"
import { discover, initial } from "./discovery"
import { groups, rank } from "./ranking"
import { plan, Job } from "./schedule"
import { available, defaults, HOUR, pick, policyFrom, prune, record, restore, State } from "./state"

interface Environment {
  read(service:Service): Partial<State>
  write(data: State): void
  settings(): Settings
  changed(): void
  online(): boolean
  idle(): boolean
  quick(): boolean
}

export class ModelManager {
  private states = new Map<Service,State>()
  get data() { return this.state(this.env.settings().service || "go") }

  state(id:Service, s=this.env.settings()) {
    const cached = this.states.get(id)
    if (cached) return cached
    const raw = this.env.read(id)
    const seed = id === "go" || !raw.entries?.length ? initial(id,s) : []
    const data = restore(raw,id,seed)
    if (id === "custom" && s.customService?.model) this.custom(data,s)
    this.states.set(id,data)
    return data
  }

  private custom(d:State,s:Settings) {
    const entry = initial("custom",s)[0]
    if (entry && validId(entry.id)) d.entries = [entry,...d.entries.filter(e=>e.id !== entry.id)]
  }
  scene: Scene = "screen"
  private status?: () => string
  private task?: AbortController
  private timer?: NodeJS.Timeout
  private users = 0
  private stopped = false
  private automaticTask = false
  private dirty = false

  constructor(private env: Environment) {
    this.syncModels()
  }

  private syncModels() {
    setVerified(this.state("go").entries.filter(e => e.verified))
  }

  start() {
    this.save()
    this.timer = setInterval(() => this.tick(), 60000)
    this.tick()
  }

  stop() {
    this.stopped = true
    clearInterval(this.timer)
    this.task?.abort()
  }

  interrupt(backgroundOnly = false) {
    if (backgroundOnly && !this.automaticTask) return
    this.task?.abort()
  }

  private save(data=this.data) {
    if (this.stopped) return
    try {
      this.env.write(data)
      this.dirty = false
    } catch {
      this.dirty = true
      this.status = () => t("library.write")
    }
    this.env.changed()
  }

  private mode(): Mode {
    return this.env.quick() ? "quick" : "thinking"
  }

  group(): Group {
    return `${this.scene}:${this.mode()}`
  }

  view(group = this.group(), history?: string): LibraryView {
    const s = this.env.settings()
    const d = this.data
    const { rows, recommended, balanced } = rank(d,group)
    const enabled = Boolean(configured(s))
    const status = !enabled ? t("library.setup") : this.status?.() ||
      (d.cooldown > Date.now() ? t("library.wait") : t("library.idle"))
    return { policy:d.policy, group, rows, recommended:recommended ?? balanced, enabled, status, used:d.used,
      service:s.service, provider:destination(s),
      current:pick(d,profile(s).model,group), checked:d.checked, running:Boolean(this.task),
      history: history ? d.samples.filter(x => x.id === history && x.group === group).slice(-100).reverse() : undefined }
  }

  switchView() {
    const s = this.env.settings()
    const view = this.view()
    const rows = view.rows.filter(r=>r.priority || r.favorite || r.id === view.current ||
      view.rows.length <= 80).map(r=>({...r, name:destination(s)+" · "+r.name, id:JSON.stringify([s.service,r.id])}))
    for (const id of services) {
      if (id === s.service || !configured(s,id)) continue
      const d = this.state(id)
      if (!d.favorites.length) continue
      for (const r of rank(d,view.group).rows) {
        if (r.favorite && r.state === "ready") rows.push({...r,name:providers[id].name+" · "+r.name,
          id:JSON.stringify([id,r.id]), priority:0})
      }
    }
    // Cross-service choices require expanding or clicking a named favorite.
    return {...view,rows,current:JSON.stringify([s.service,view.current])}
  }

  action(action: Action) {
    if (!action || typeof action !== "object") throw Error(t("library.invalid"))
    const d = this.data
    if (action.service && action.service !== d.service) throw Error(t("library.changed"))
    prune(d)
    const group = action.group && groups.includes(action.group) ? action.group : this.group()
    const id = action.id
    const entry = d.entries.find(e => e.id === id)
    if (id !== undefined && !entry) throw Error(t("library.updated"))
    const s = this.env.settings()
    switch (action.type) {
      case "view": break
      case "history": return this.view(group,id)
      case "stop":
        this.interrupt()
        break
      case "refresh":
      case "test":
        if (!configured(s)) throw Error(t("library.setup"))
        if (action.type === "test" && (action.confirmed !== true || !id || !entry || entry.offline || d.disabled.includes(id) ||
            (!group.startsWith("text") && entry.vision === false))) throw Error(t("library.confirm"))
        if (this.task || this.users) throw Error(t("library.busy"))
        if (!providers[s.service].local && s.service !== "custom" && !this.env.online()) throw Error(t("library.offline"))
        if (action.type === "test" && d.cooldown > Date.now()) throw Error(t("library.cooldown"))
        this.launch(action.type === "refresh" ? "refresh" : {group,id})
        break
      case "policy":
      case "defaults":
      case "favorite":
      case "pin":
      case "disable": {
        if (action.type === "defaults") {
          d.policy = { ...defaults }
          d.disabled = []
          d.pins = []
          d.favorites = []
          d.rankings = {}
        } else if (action.type === "policy") {
          d.policy = policyFrom(action.policy ?? {}, d.policy)
        } else {
          if (!entry || !id) throw Error(t("library.select"))
          const list = action.type === "favorite" ? d.favorites : action.type === "pin" ? d.pins : d.disabled
          if (list.includes(id)) list.splice(list.indexOf(id),1)
          else {
            if (action.type === "disable" && available(d).every(e => e.id === id)) throw Error(t("library.last"))
            list.push(id)
          }
        }
        if (action.type === "disable" || action.type === "defaults") this.interrupt()
        else if (!d.policy.automatic) this.interrupt(true)
        this.status = undefined
        prune(d)
        for (const key of groups) d.rankings[key] = rank(d,key).ranking
        this.save()
        break
      }
      default: throw Error(t("library.unknown"))
    }
    return this.view(group)
  }

  settingsChanged(previous: Settings, current: Settings) {
    const switched = previous.service !== current.service
    const customChanged = current.service === "custom" && (previous.customService?.endpoint !== current.customService?.endpoint ||
      previous.customService?.protocol !== current.customService?.protocol)
    const keyChanged = profile(previous).apiKey !== profile(current).apiKey
    this.interrupt()
    this.status = undefined
    const d = this.data
    if (current.service === "custom") {
      if (customChanged) {
        d.entries = []
        d.samples = []
        d.favorites = []
        d.disabled = []
        d.pins = []
        d.checked = 0
        d.rankings = {}
      }
      this.custom(d,current)
    }
    if (profile(previous,current.service).model !== profile(current).model) d.policy.fastest = false
    this.save()
    if (configured(current) && current.service !== "custom" && (switched || keyChanged || !d.checked)) {
      this.tick(true)
    }
  }

  // User requests preempt both scheduled and manual tests. Keep only a bounded
  // timing record. No user payload, endpoint, key or API error enters it.
  async user<T extends { translated?: string; markdown?: string; latex?: string }>(
    scene: Scene, s: Settings, quick: boolean, signal: AbortSignal,
    call: (opts: ReturnType<typeof activeService>) => Promise<T>,
  ) {
    this.interrupt()
    this.scene = scene
    const group: Group = `${scene}:${quick ? "quick" : "thinking"}`
    const d = this.state(s.service,s)
    const id = pick(d,profile(s).model,group)
    if (s.service === "custom" && scene === "text" && s.customService.capabilities?.text === false &&
        id === s.customService.model) throw Error(t("library.custom"))
    if (!configured(s)) throw Error(t("library.configure"))
    const entry = available(d).find(e=>e.id === id && (scene === "text" || e.vision !== false))
    if (!entry) throw Error(scene === "text" ? t("library.empty") : t("library.vision"))
    const opts = activeService(s,entry)
    this.users++
    const start = performance.now()
    let result: import("../../shared/library").Outcome = "error"
    try {
      const reply = await call(opts)
      result = (scene === "math" ? reply.markdown?.trim() && reply.latex?.trim() : reply.translated?.trim()) ? "ok" : "invalid"
      return reply
    } catch (err) {
      result = failure(err)
      throw err
    } finally {
      this.users--
      if (!signal.aborted && !this.stopped && this.states.get(s.service) === d) {
        record(d, { id, group, fixture:"live", at:Date.now(), ms:Math.round(performance.now()-start), result }, false)
        this.save(d)
      }
    }
  }

  tick(force=false) {
    if (this.stopped || this.task || this.users) return
    const d = this.data
    const day = d.day
    const before = d.samples.length
    prune(d)
    if (day !== d.day) this.status = undefined
    if (this.dirty || before !== d.samples.length || day !== d.day) this.save()
    const s = this.env.settings()
    if (this.dirty || !configured(s) || s.service === "custom" || !providers[s.service].local && !this.env.online()) return
    if (force || this.env.idle() && Date.now() >= Math.max(d.retry,d.checked+d.policy.refreshHours*HOUR)) this.launch("refresh")
  }

  private launch(request: "refresh" | {group: Group; id?: string}) {
    const controller = new AbortController()
    this.task = controller
    this.automaticTask = request === "refresh"
    const d = this.data
    this.status = () => t("library.preparing")
    void this.run(controller.signal,request).catch(() => {
      const stopped = controller.signal.aborted
      this.status = () => stopped ? t("library.stopped") : t("library.interrupted")
    }).finally(() => {
      this.task = undefined
      if (d !== this.data) {
        this.status = undefined
        this.tick(true)
      }
      this.save(d)
    })
  }

  private async run(signal:AbortSignal, request:"refresh" | {group:Group;id?:string}) {
    const d = this.data
    if (request === "refresh") {
      this.status = () => t("library.check")
      try {
        const incoming = await discover(this.env.settings(),signal)
        signal.throwIfAborted()
        if (d.service === "go") d.entries = reconcile(d.entries,incoming,Date.now())
        else {
          const ids = new Set(incoming.map(e=>e.id))
          const missing = d.entries.filter(e=>!ids.has(e.id) && (d.favorites.includes(e.id) ||
            d.pins.includes(e.id) || d.samples.some(s=>s.id===e.id))).map(e=>({...e,offline:true}))
          d.entries = [...incoming,...missing].slice(0,4096)
        }
        d.checked = Date.now()
        d.retry = 0
        this.syncModels()
        const count = incoming.length
        this.status = () => t("library.total", { count })
      } catch (err) {
        signal.throwIfAborted()
        d.retry = Date.now()+HOUR
        const status = err instanceof ApiFailure ? err.status : 0
        this.status = () => status ? apiError(status).message : t("library.failed")
      }
      return
    }
    const preparing = this.status
    const queue = plan(d,this.mode(),request).slice(0,2)
    const rejected = new Set<string>()
    let done = 0
    let failures = 0
    let consecutive = 0
    for (const job of queue) {
      if (rejected.has(job.id)) continue
      signal.throwIfAborted()
      if (done) await pause(1500,undefined,{signal})
      const s = this.env.settings()
      if (s.service !== d.service || !configured(s) || this.users) return
      const entry = d.entries.find(e => e.id === job.id)!
      const pending = !entry.verified
      const reply = await this.attempt(job,s,signal,done+1,queue.length)
      if (!reply) return
      const { sample, status, network } = reply
      if (network || [401,402,403,429].includes(status)) {
        d.cooldown = Date.now() + (network ? HOUR/4 : HOUR)
        this.status = () => network ? t("library.network") : t("library.pauseHour")
        return
      }
      if (pending) {
        entry.attempted = Date.now()
        if (sample.result === "ok") {
          entry.verified = true
          this.syncModels()
        } else rejected.add(job.id)
      }
      if (sample.result !== "ok") failures++
      consecutive = sample.result === "error" || sample.result === "timeout" ? consecutive + 1 : 0
      record(d,sample,job.fixture !== "short")
      done++
      this.save()
      if (consecutive >= 3) {
        d.cooldown = Date.now() + HOUR/2
        this.status = () => t("library.pauseHalf")
        return
      }
    }
    if (done) d.cooldown = Date.now()+30000
    if (done) this.status = () => t("library.complete", { ok:done-failures, total:done })
    else if (this.status === preparing) this.status = () => t("library.none")
  }

  private async attempt(job: Job, settings: Settings, signal: AbortSignal, n: number, total: number) {
    const d = this.data
    const entry = d.entries.find(e => e.id === job.id)!
    for (const fallback of [false,true]) {
      prune(d)
      if (d.used >= d.policy.budget || this.dirty) {
        if (!this.dirty) this.status = () => t("library.used")
        return
      }
      d.used++
      d.cooldown = Date.now()+30000
      this.status = () => t("library.testing", { index:n, total, name:entry.name })
      this.save()
      if (this.dirty) return
      signal.throwIfAborted()
      const target = fallback ? {...entry,quick:"default" as const} : entry
      const opts = activeService(settings,target)
      const response = await benchmark(target,job.group,job.fixture,opts.apiKey,signal,opts)
      signal.throwIfAborted()
      if (d.service === "go" && !fallback && job.group.endsWith(":quick") && entry.quick !== "default" && [400,422].includes(response.status)) {
        await pause(1500,undefined,{signal})
        if (!this.env.online() || (this.automaticTask && !this.env.idle())) { this.status = () => t("library.paused"); return }
        continue
      }
      if (fallback && response.sample.result === "ok") entry.quick = "default"
      return response
    }
  }
}
