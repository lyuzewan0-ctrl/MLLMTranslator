import { ask } from "./confirm.js"
import { t, locale, seconds, type PlainKey } from "../localize.js"
import type { Action, Group, LibraryView, Policy, Row } from "../../shared/library"

const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const api = window.bridge.library
const scene = $<HTMLSelectElement>("scene")
const mode = $<HTMLSelectElement>("mode")
const search = $<HTMLInputElement>("search")
const price = $<HTMLSelectElement>("price")
const sort = $<HTMLSelectElement>("sort")
const fastest = $<HTMLInputElement>("fastest")

const duration = (ms:number|null) => ms === null ? "—" : seconds(ms)
const date = (at:number) => at ? new Date(at).toLocaleString(locale(),{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}) : t("models.untested")
const states = { pending:"state.pending", disabled:"state.disabled", offline:"state.offline", unstable:"state.unstable", missing:"state.missing", ready:"state.ready" } as const
const labels = { short:"fixture.short", long:"fixture.long", text:"fixture.text", math:"fixture.math", live:"fixture.live" } as const
const outcomes = { ok:"outcome.ok", invalid:"outcome.invalid", timeout:"outcome.timeout", error:"outcome.error" } as const
type Numeric = Exclude<keyof Policy,"automatic"|"fastest">
const fields: [Numeric,PlainKey,number,number][] = [
  ["refreshHours","policy.refresh",1,168],["count","policy.count",1,10],
  ["days","policy.days",1,30],["budget","policy.budget",1,500],
  ["lead","policy.lead",0,80],["rounds","policy.rounds",1,5],
]

function button(text:string, title:string, click:()=>void, disabled=false) {
  const b = document.createElement("button")
  b.textContent = text
  b.title = title
  if (text === "★" || text === "☆") b.setAttribute("aria-label", title)
  b.disabled = disabled
  b.onclick = click
  return b
}

export function initLibrary(open:()=>void, error:(err:unknown)=>void, update:(v:LibraryView)=>void, choose:(id:string)=>Promise<void>) {
  let view: LibraryView | undefined
  let draft = false
  let customGroup = false
  let serial = 0
  let limit = 30
  const group = () => (scene.value+":"+mode.value) as Group
  const manage = () => !$("management").hidden
  const numbers = new Map<Numeric,HTMLInputElement>()
  for (const [key,title,min,max] of fields) {
    const label = document.createElement("label")
    const input = document.createElement("input")
    Object.assign(input,{ type:"number",min,max,required:true })
    input.oninput = () => { draft = true }
    numbers.set(key,input)
    const caption = document.createElement("span")
    caption.dataset.i18nText = title
    caption.textContent = t(title)
    label.append(caption,input)
    $("numbers").append(label)
  }

  async function refresh(action:Action = {type:"view"}) {
    const token = ++serial
    try {
      const info = await api.action({ service:action.type === "view" ? undefined : view?.service, group:manage() && customGroup ? group() : undefined, ...action })
      if (token !== serial) return
      if (view?.service !== info.service) { draft = false; limit = 30; search.value = ""; price.value = "all" }
      view = info
      const { policy,status,running,enabled } = info
      const [scenario,speed] = info.group.split(":")
      scene.value = scenario
      mode.value = speed

      fastest.checked = policy.fastest
      if (!draft) for (const [k,input] of numbers) input.value = String(policy[k])
      update(info)
      $("managedProvider").textContent = t("models.info", { provider:info.provider || t("models.provider") })
      $("task").textContent = status
      $("budget").textContent = t("models.budget", { used:info.used, limit:policy.budget })
      const run = $<HTMLButtonElement>("runGroup")
      run.disabled = !enabled || !running && !info.current
      run.textContent = running ? t("models.stop") : t("models.run")
      $<HTMLButtonElement>("refreshList").disabled = !enabled || running
      if (manage()) render(info)
    } catch (err) { error(err) }
  }

  async function test(id:string) {
    if (!view || !id) return
    const remaining = view.policy.budget - view.used
    if (remaining <= 0) return error(t("models.used"))
    const count = Math.min(remaining,view.service === "go" ? 4 : scene.value === "screen" ? 2 : 1)
    const warning = view.service === "go" ? t("models.terms")+"\n" : ""
    const originalService = view.service
    const originalGroup = group()
    if (!await ask(warning+view.provider+" · "+id+"\n"+t("models.confirm", { count }))) return
    if (view.service === originalService && group() === originalGroup)
      void refresh({type:"test",id,confirmed:true})
  }

  function render(info:LibraryView) {
    const term = search.value.toLowerCase().trim()
    const cost = (r:Row) => (r.input ?? Infinity)+(r.output ?? Infinity)
    const metric = (r:Row) => {
      switch (sort.value) {
        case "cost":return cost(r)
        case "rate":return -(r.rate ?? -1)
        case "ms":return r.ms ?? Infinity
        case "value":return r.score ?? Infinity
        default:return r.priority || (r.favorite ? 100 : 999)
      }
    }
    const rows = info.rows.filter(r => (r.name+" "+r.id).toLowerCase().includes(term) &&
      (price.value === "all" || (price.value === "favorites" && r.favorite) ||
       (price.value === "free" && !r.extra && cost(r) === 0) ||
       (price.value === "low" && cost(r) <= (r.currency === "CNY" ? 7 : 1))))
      .sort((a,b)=>metric(a)-metric(b))
    $("models").replaceChildren(...rows.slice(0,limit).map(r=>renderRow(r,info)))
    $("moreRows").hidden = rows.length <= limit
    $("lastRefresh").textContent = t("models.count", { count:rows.length })+" · "+(info.checked ? t("models.updated", { date:date(info.checked) }) : t("models.cached"))+
      " · "+t("models.pricing")
  }
  search.oninput = sort.onchange = price.onchange = () => {limit=30; if(view) render(view)}
  $("moreRows").onclick = () => {limit+=30; if(view) render(view)}

  function renderRow(r:Row, info:LibraryView) {
    const tr = document.createElement("tr")
    const [name,time,rate,state,actions] = Array.from({length:5}, () => tr.insertCell())
    const title = button(r.name,r.name+" · "+r.id+" · "+t("models.history"), () => void showHistory(r))
    if (r.id === info.current) title.className = "current"
    const note = document.createElement("small")
    note.textContent = [r.priority ? t("models.rank", { rank:r.priority }) : "", r.id === info.current ? t("models.current") : ""].filter(Boolean).join(" · ")
    const pricing = document.createElement("small")
    const fmt = (x:number)=>Number(x.toPrecision(5))
    pricing.textContent = (r.vision ? t("models.vision") : t("models.text"))+" · "+(r.input !== undefined && r.output !== undefined ?
      (r.currency === "CNY" ? "¥" : "$")+fmt(r.input)+" / "+fmt(r.output) : info.service === "go" ? t("models.subscription") :
        ["ollama","lmstudio"].includes(info.service || "") ? t("models.local") : t("models.noPrice"))
    name.append(title,note,pricing)
    time.textContent = duration(r.ms)
    const stamp = document.createElement("small")
    stamp.textContent = date(r.last)
    time.append(stamp)
    rate.textContent = r.rate === null ? "—" : Math.round(100*r.rate)+"%"
    rate.title = t("models.samples", { count:r.count })
    state.textContent = t(states[r.state])
    state.dataset.state = r.state
    const disabled = r.state === "disabled"
    const unavailable = disabled || r.state === "offline"
    actions.append(
      button(r.pinned ? t("models.unpin") : t("models.pin"),t("models.keep"), () => void refresh({type:"pin",id:r.id}), !r.pinned && unavailable),
      button(disabled ? t("models.enable") : t("models.disable"),t("models.toggle"), () => void refresh({type:"disable",id:r.id})),
      button(t("models.test"),t("models.sample"), () => test(r.id),unavailable || info.running || !info.enabled),
      button(r.favorite ? "★" : "☆",t("models.favorite"),()=>void refresh({type:"favorite",id:r.id})),
      button(t("models.use"),t("models.select"),()=>void choose(r.id).catch(error),unavailable || r.state === "pending"))
    return tr
  }

  async function showHistory(row:Row) {
    try {
      const { history } = await api.action({type:"history",service:view?.service,group:group(),id:row.id})
      $("historyName").textContent = row.name + " · "+t("models.recent")
      $("samples").replaceChildren(...(history ?? []).map(s => {
        const p = document.createElement("div")
        for (const text of [date(s.at),t(labels[s.fixture]),t(outcomes[s.result]),duration(s.ms)]) {
          const span = document.createElement("span")
          span.textContent = text
          p.append(span)
        }
        return p
      }))
      if (!history?.length) $("samples").textContent = t("models.empty")
      $<HTMLDialogElement>("historyDialog").showModal()
    } catch (err) { error(err) }
  }

  $("manage").onclick = open
  $("closeHistory").onclick = () => $<HTMLDialogElement>("historyDialog").close()
  scene.onchange = mode.onchange = () => { customGroup = true; void refresh() }
  fastest.onchange = () => void refresh({type:"policy",policy:{fastest:fastest.checked}})
  $("runGroup").onclick = () => view?.running ? void refresh({type:"stop"}) : test(view?.current || "")
  $("refreshList").onclick = () => void refresh({type:"refresh"})
  $("policy").onsubmit = event => {
    event.preventDefault()
    const policy: Partial<Policy> = {}
    for (const [k,input] of numbers) policy[k] = input.valueAsNumber
    draft = false
    void refresh({type:"policy",policy})
  }
  $("resetPolicy").onclick = () => { draft = false; void refresh({type:"defaults"}) }
  api.onChanged(() => void refresh())
  api.onOpen(open)
  return { refresh }
}
