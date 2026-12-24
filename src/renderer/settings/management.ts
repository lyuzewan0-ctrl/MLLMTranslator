import type { Action, Group, LibraryView, Policy, Row } from "../../shared/library"

const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const api = window.bridge.library
const scene = $<HTMLSelectElement>("scene")
const mode = $<HTMLSelectElement>("mode")
const search = $<HTMLInputElement>("search")
const price = $<HTMLSelectElement>("price")
const sort = $<HTMLSelectElement>("sort")
const fastest = $<HTMLInputElement>("fastest")

const duration = (ms:number|null) => ms === null ? "—" : (ms/1000).toFixed(2)+" 秒"
const date = (at:number) => at ? new Date(at).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "未测试"
const states = { pending:"待验证", disabled:"已禁用", offline:"已下线", unstable:"不稳定", missing:"待复核", ready:"可用" }
const labels = { short:"短句", long:"段落", text:"短文", math:"公式", live:"日常" }
const outcomes = { ok:"成功", invalid:"结果异常", timeout:"超时", error:"失败" }
type Numeric = Exclude<keyof Policy,"automatic"|"fastest">
const fields: [Numeric,string,number,number][] = [
  ["refreshHours","清单检查间隔（小时）",1,168],["count","优先模型数",1,10],
  ["days","保留天数",1,30],["budget","每日请求上限",1,500],
  ["lead","替换需领先（%）",0,80],["rounds","连续领先轮数",1,5],
]

function button(text:string, title:string, click:()=>void, disabled=false) {
  const b = document.createElement("button")
  b.textContent = text
  b.title = title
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
    label.append(title,input)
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
      $("managedProvider").textContent = (info.provider || "当前平台")+" · 管理操作即时生效，耗时不代表质量"
      $("task").textContent = status
      $("budget").textContent = `今日已用 ${info.used} / ${policy.budget} 次`
      const run = $<HTMLButtonElement>("runGroup")
      run.disabled = !enabled || !running && !info.current
      run.textContent = running ? "停止任务" : "测速当前模型"
      $<HTMLButtonElement>("refreshList").disabled = !enabled || running
      if (manage()) render(info)
    } catch (err) { error(err) }
  }

  function test(id:string) {
    if (!view || !id) return
    const remaining = view.policy.budget - view.used
    if (remaining <= 0) return error("今天的测速请求已用完")
    const count = Math.min(remaining,view.service === "go" ? 4 : scene.value === "screen" ? 2 : 1)
    const warning = view.service === "go" ? "Go 供编码代理使用，请先确认订阅条款允许此次测试。\n" : ""
    if (confirm(warning+view.provider+" · "+id+"\n将串行发送内置样本，最多 "+count+" 次请求，每次最多 1024 个输出 token。可能扣费或消耗额度。中止不会退还已发请求的费用。继续吗？"))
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
    $("lastRefresh").textContent = rows.length+" 个模型 · "+(info.checked ? "更新于 "+date(info.checked) : "本地清单")+
      " · 点击名称查看历史。价格为每百万文本 token 的输入 / 输出基价，图片、分档及附加费另计。低价按两项合计 ≤ $1 或 ¥7。"
  }
  search.oninput = sort.onchange = price.onchange = () => {limit=30; if(view) render(view)}
  $("moreRows").onclick = () => {limit+=30; if(view) render(view)}

  function renderRow(r:Row, info:LibraryView) {
    const tr = document.createElement("tr")
    const [name,time,rate,state,actions] = Array.from({length:5}, () => tr.insertCell())
    const title = button(r.name,r.name+" · "+r.id+" · 查看历史", () => void showHistory(r))
    if (r.id === info.current) title.className = "current"
    const note = document.createElement("small")
    note.textContent = [r.priority ? "优先 "+r.priority : "", r.id === info.current ? "当前" : ""].filter(Boolean).join(" · ")
    const pricing = document.createElement("small")
    const fmt = (x:number)=>Number(x.toPrecision(5))
    pricing.textContent = (r.vision ? "视觉" : "文本")+" · "+(r.input !== undefined && r.output !== undefined ?
      (r.currency === "CNY" ? "¥" : "$")+fmt(r.input)+" / "+fmt(r.output) : info.service === "go" ? "订阅" :
        ["ollama","lmstudio"].includes(info.service || "") ? "本地" : "价格未知")
    name.append(title,note,pricing)
    time.textContent = duration(r.ms)
    const stamp = document.createElement("small")
    stamp.textContent = date(r.last)
    time.append(stamp)
    rate.textContent = r.rate === null ? "—" : Math.round(100*r.rate)+"%"
    rate.title = `${r.count} 次记录`
    state.textContent = states[r.state]
    state.dataset.state = r.state
    const disabled = r.state === "disabled"
    const unavailable = disabled || r.state === "offline"
    actions.append(
      button(r.pinned ? "取消置顶" : "置顶","优先保留", () => void refresh({type:"pin",id:r.id}), !r.pinned && unavailable),
      button(disabled ? "启用" : "禁用","从切换列表中移除或恢复", () => void refresh({type:"disable",id:r.id})),
      button("测速","使用固定样本", () => test(r.id),unavailable || info.running || !info.enabled),
      button(r.favorite ? "★" : "☆","跨平台收藏",()=>void refresh({type:"favorite",id:r.id})),
      button("使用","切换至该模型",()=>void choose(r.id).catch(error),unavailable || r.state === "pending"))
    return tr
  }

  async function showHistory(row:Row) {
    try {
      const { history } = await api.action({type:"history",service:view?.service,group:group(),id:row.id})
      $("historyName").textContent = row.name + " · 近期表现"
      $("samples").replaceChildren(...(history ?? []).map(s => {
        const p = document.createElement("div")
        for (const text of [date(s.at),labels[s.fixture],outcomes[s.result],duration(s.ms)]) {
          const span = document.createElement("span")
          span.textContent = text
          p.append(span)
        }
        return p
      }))
      if (!history?.length) $("samples").textContent = "此场景和模式尚无记录"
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
