import { setTimeout as pause } from "node:timers/promises"
import type { Action, Group, LibraryView, Mode, Scene } from "../../shared/library"
import { activeService } from "../services"
import type { Settings } from "../store"
import { setVerified } from "../models"
import { benchmark, failure } from "./benchmark"
import { downloadCatalog, reconcile } from "./catalog"
import { groups, rank } from "./ranking"
import { plan, Job } from "./schedule"
import { available, defaults, HOUR, pick, policyFrom, prune, record, restore, State } from "./state"

interface Environment {
  read(): Partial<State>
  write(data: State): void
  settings(): Settings
  changed(): void
  online(): boolean
  idle(): boolean
  quick(): boolean
}

export class ModelManager {
  readonly data: State
  scene: Scene = "screen"
  private status = ""
  private task?: AbortController
  private timer?: NodeJS.Timeout
  private users = 0
  private stopped = false
  private automaticTask = false
  private dirty = false

  constructor(private env: Environment) {
    this.data = restore(env.read())
    this.syncModels()
  }

  private syncModels() {
    setVerified(this.data.entries.filter(e => e.verified))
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

  private save() {
    if (this.stopped) return
    try {
      this.env.write(this.data)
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
    const { rows, recommended } = rank(d,group)
    const enabled = s.service === "go" && Boolean(s.goApiKey)
    const status = !enabled ? "请先保存 Go 服务和密钥" : this.status ||
      (d.used >= d.policy.budget ? "今日测速预算已用完" : d.cooldown > Date.now() ? "服务暂不可用，稍后重试" :
      !rows.some(r => r.priority) ? "暂无稳定模型，可手动重测" :
      !d.policy.automatic ? "已关闭自动测速" : recommended ? "已按近期表现推荐" : "等待空闲测速")
    return { policy: d.policy, group, rows, recommended, enabled, status, used:d.used,
      current: pick(d,s.model,group), checked:d.checked, running:Boolean(this.task),
      history: history ? d.samples.filter(x => x.id === history && x.group === group).slice(-100).reverse() : undefined }
  }

  action(action: Action) {
    if (!action || typeof action !== "object") throw Error("无效操作")
    const d = this.data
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
        if (s.service !== "go" || !s.goApiKey) throw Error("请先保存 Go 服务和密钥")
        if (this.task || this.users) throw Error("有任务正在运行，请稍后再试")
        if (!this.env.online()) throw Error("当前离线，已保留本地模型")
        if (action.type === "test" && d.cooldown > Date.now()) throw Error("服务冷却中，请稍后再试")
        this.launch(action.type === "refresh" ? "refresh" : {group,id})
        break
      case "policy":
      case "defaults":
      case "pin":
      case "disable": {
        if (action.type === "defaults") {
          d.policy = { ...defaults }
          d.disabled = []
          d.pins = []
          d.rankings = {}
        } else if (action.type === "policy") {
          d.policy = policyFrom(action.policy ?? {}, d.policy)
        } else {
          if (!entry || !id) throw Error("请选择模型")
          const list = action.type === "pin" ? d.pins : d.disabled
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
    if (previous.service !== current.service || previous.goApiKey !== current.goApiKey) {
      this.interrupt()
      this.status = ""
      this.data.cooldown = 0
    }
    this.env.changed()
  }

  // User requests preempt both scheduled and manual tests. Keep only a bounded
  // timing record. No user payload, API error text or custom provider ID enters it.
  async user<T extends { translated?: string; markdown?: string; latex?: string }>(
    scene: Scene, s: Settings, quick: boolean, signal: AbortSignal,
    call: (opts: ReturnType<typeof activeService>) => Promise<T>,
  ) {
    this.interrupt()
    this.scene = scene
    const group: Group = `${scene}:${quick ? "quick" : "thinking"}`
    const id = s.service === "custom" ? s.model : pick(this.data,s.model,group)
    const opts = activeService(id === s.model ? s : { ...s, model:id, endpoint:"" })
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
      if (!opts.custom && !signal.aborted && !this.stopped) {
        record(this.data, { id, group, fixture:"live", at:Date.now(), ms:Math.round(performance.now()-start), result }, false)
        this.save()
      }
    }
  }

  tick() {
    if (this.stopped || this.task || this.users) return
    const d = this.data
    const day = d.day
    const before = d.samples.length
    prune(d)
    if (day !== d.day) this.status = ""
    if (this.dirty || before !== d.samples.length || day !== d.day) this.save()
    const s = this.env.settings()
    if (this.dirty || s.service !== "go" || !s.goApiKey || !this.env.online() || !this.env.idle()) return
    if (Date.now() >= Math.max(d.retry,d.checked + d.policy.refreshHours*HOUR)) this.launch("auto")
    else if (d.policy.automatic && d.used < d.policy.budget && Date.now() >= d.cooldown && plan(d,this.mode()).length) {
      this.launch("auto")
    }
  }

  private launch(request: "auto" | "refresh" | {group: Group; id?: string}) {
    const controller = new AbortController()
    this.task = controller
    this.automaticTask = request === "auto"
    this.status = "准备测速…"
    void this.run(controller.signal,request).catch(() => {
      this.status = controller.signal.aborted ? "测速已暂停" : "任务中断，已保留本地模型"
    }).finally(() => {
      this.task = undefined
      this.save()
    })
  }

  private async run(signal: AbortSignal, request: "auto" | "refresh" | {group: Group; id?: string}) {
    const d = this.data
    const automatic = typeof request === "string"
    if (request === "refresh" || (request === "auto" && Date.now() >= Math.max(d.retry,d.checked+d.policy.refreshHours*HOUR))) {
      this.status = "正在检查官方清单…"
      try {
        const incoming = await downloadCatalog(signal)
        signal.throwIfAborted()
        const entries = reconcile(d.entries,incoming,Date.now())
        if (!entries.some(e => e.verified && !e.offline && !d.disabled.includes(e.id))) throw Error("清单中没有已启用模型")
        d.entries = entries
        d.checked = Date.now()
        d.retry = 0
        this.syncModels()
        this.status = "清单已更新"
      } catch {
        signal.throwIfAborted()
        d.retry = Date.now()+HOUR
        this.status = "清单更新失败，继续使用本地模型"
        return
      }
      this.save()
      if (request === "refresh") return
    }
    if (automatic && (!d.policy.automatic || d.cooldown > Date.now())) return
    const queue = plan(d,this.mode(),automatic ? undefined : request)
    const rejected = new Set<string>()
    let done = 0
    let failures = 0
    let consecutive = 0
    for (const job of queue) {
      if (rejected.has(job.id)) continue
      signal.throwIfAborted()
      if (done) await pause(1500,undefined,{signal})
      const s = this.env.settings()
      if (s.service !== "go" || !s.goApiKey || this.users || !this.env.online() ||
          (automatic && (!d.policy.automatic || !this.env.idle()))) {
        this.status = "测速已暂停"
        return
      }
      const entry = d.entries.find(e => e.id === job.id)!
      const pending = !entry.verified
      const reply = await this.attempt(job,s.goApiKey,signal,done+1,queue.length)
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
    if (done) this.status = `测速完成 · ${done-failures}/${done} 有效`
    else if (this.status === "准备测速…") this.status = "暂无待测模型"
  }

  private async attempt(job: Job, key: string, signal: AbortSignal, n: number, total: number) {
    const d = this.data
    const entry = d.entries.find(e => e.id === job.id)!
    for (const fallback of [false,true]) {
      prune(d)
      if (d.used >= d.policy.budget || this.dirty) {
        if (!this.dirty) this.status = "今日测速预算已用完"
        return
      }
      d.used++
      this.status = `测速 ${n}/${total} · ${entry.name}`
      this.save()
      if (this.dirty) return
      signal.throwIfAborted()
      const response = await benchmark(fallback ? {...entry,quick:"default"} : entry,job.group,job.fixture,key,signal)
      signal.throwIfAborted()
      if (!fallback && job.group.endsWith(":quick") && entry.quick !== "default" && [400,422].includes(response.status)) {
        await pause(1500,undefined,{signal})
        if (!this.env.online() || (this.automaticTask && !this.env.idle())) { this.status = "测速已暂停"; return }
        continue
      }
      if (fallback && response.sample.result === "ok") entry.quick = "default"
      return response
    }
  }
}
