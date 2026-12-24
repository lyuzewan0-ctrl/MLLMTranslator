import { setTimeout as pause } from "node:timers/promises"
import type { Action, Group, LibraryView, Mode, Scene, Service } from "../../shared/library"
import { activeService, profile, configured, destination, services, providers } from "../services"
import type { Settings } from "../store"
import { setVerified } from "../models"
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
  private status = ""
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
      this.status = "统计暂时无法保存，已暂停测速"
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
    const status = !enabled ? "请先保存服务和密钥" : this.status ||
      (d.cooldown > Date.now() ? "测速冷却中，稍后再试" : "仅记录正常请求的耗时与结果状态")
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
    if (!action || typeof action !== "object") throw Error("无效操作")
    const d = this.data
    if (action.service && action.service !== d.service) throw Error("服务已改变，请重新操作")
    prune(d)
    const group = action.group && groups.includes(action.group) ? action.group : this.group()
    const id = action.id
    const entry = d.entries.find(e => e.id === id)
    if (id !== undefined && !entry) throw Error("模型清单已更新")
    const s = this.env.settings()
    switch (action.type) {
      case "view": break
      case "history": return this.view(group,id)
      case "stop":
        this.interrupt()
        break
      case "refresh":
      case "test":
        if (!configured(s)) throw Error("请先保存服务和密钥")
        if (action.type === "test" && (action.confirmed !== true || !id || !entry || entry.offline || d.disabled.includes(id) ||
            (!group.startsWith("text") && entry.vision === false))) throw Error("请确认费用并选择一个适用模型")
        if (this.task || this.users) throw Error("有任务正在运行，请稍后再试")
        if (!providers[s.service].local && s.service !== "custom" && !this.env.online()) throw Error("当前离线，已保留本地模型")
        if (action.type === "test" && d.cooldown > Date.now()) throw Error("服务冷却中，请稍后再试")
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
          if (!entry || !id) throw Error("请选择模型")
          const list = action.type === "favorite" ? d.favorites : action.type === "pin" ? d.pins : d.disabled
          if (list.includes(id)) list.splice(list.indexOf(id),1)
          else {
            if (action.type === "disable" && available(d).every(e => e.id === id)) throw Error("请至少保留一个可用模型")
            list.push(id)
          }
        }
        if (action.type === "disable" || action.type === "defaults") this.interrupt()
        else if (!d.policy.automatic) this.interrupt(true)
        this.status = ""
        prune(d)
        for (const key of groups) d.rankings[key] = rank(d,key).ranking
        this.save()
        break
      }
      default: throw Error("未知操作")
    }
    return this.view(group)
  }

  settingsChanged(previous: Settings, current: Settings) {
    const switched = previous.service !== current.service
    const customChanged = current.service === "custom" && (previous.customService?.endpoint !== current.customService?.endpoint ||
      previous.customService?.protocol !== current.customService?.protocol)
    const keyChanged = profile(previous).apiKey !== profile(current).apiKey
    this.interrupt()
    this.status = ""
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
        id === s.customService.model) throw Error("当前自定义模型未通过文本验证，请在设置中更新能力")
    if (!configured(s)) throw Error("请先在设置中配置模型服务")
    const entry = available(d).find(e=>e.id === id && (scene === "text" || e.vision !== false))
    if (!entry) throw Error(scene === "text" ? "没有可用模型，请刷新清单" : "当前平台没有可用视觉模型，请刷新清单或选择支持图片的模型")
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
    if (day !== d.day) this.status = ""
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
    this.status = "准备测速…"
    void this.run(controller.signal,request).catch(() => {
      this.status = controller.signal.aborted ? "任务已停止" : "任务中断，已保留本地模型"
    }).finally(() => {
      this.task = undefined
      if (d !== this.data) {
        this.status = ""
        this.tick(true)
      }
      this.save(d)
    })
  }

  private async run(signal:AbortSignal, request:"refresh" | {group:Group;id?:string}) {
    const d = this.data
    if (request === "refresh") {
      this.status = "正在检查模型清单…"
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
        this.status = "清单已更新 · "+incoming.length+" 个模型"
      } catch (err) {
        signal.throwIfAborted()
        d.retry = Date.now()+HOUR
        this.status = err instanceof Error && err.message.startsWith("API error") ? err.message : "清单更新失败，继续使用本地模型"
      }
      return
    }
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
        this.status = network ? "网络异常，稍后重试" : "请检查密钥、额度或限流，已暂停测速 1 小时"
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
        this.status = "请求连续失败，已暂停测速 30 分钟"
        return
      }
    }
    if (done) d.cooldown = Date.now()+30000
    if (done) this.status = `测速完成 · ${done-failures}/${done} 有效`
    else if (this.status === "准备测速…") this.status = "暂无待测模型"
  }

  private async attempt(job: Job, settings: Settings, signal: AbortSignal, n: number, total: number) {
    const d = this.data
    const entry = d.entries.find(e => e.id === job.id)!
    for (const fallback of [false,true]) {
      prune(d)
      if (d.used >= d.policy.budget || this.dirty) {
        if (!this.dirty) this.status = "今日测速预算已用完"
        return
      }
      d.used++
      d.cooldown = Date.now()+30000
      this.status = `测速 ${n}/${total} · ${entry.name}`
      this.save()
      if (this.dirty) return
      signal.throwIfAborted()
      const target = fallback ? {...entry,quick:"default" as const} : entry
      const opts = activeService(settings,target)
      const response = await benchmark(target,job.group,job.fixture,opts.apiKey,signal,opts)
      signal.throwIfAborted()
      if (d.service === "go" && !fallback && job.group.endsWith(":quick") && entry.quick !== "default" && [400,422].includes(response.status)) {
        await pause(1500,undefined,{signal})
        if (!this.env.online() || (this.automaticTask && !this.env.idle())) { this.status = "测速已暂停"; return }
        continue
      }
      if (fallback && response.sample.result === "ok") entry.quick = "default"
      return response
    }
  }
}
