import type { Action, Group, LibraryView, Policy, Row } from "../../shared/library"

const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const api = window.bridge.library
const scene = $<HTMLSelectElement>("scene")
const mode = $<HTMLSelectElement>("mode")
const automatic = $<HTMLInputElement>("automatic")
const fastest = $<HTMLInputElement>("fastest")
const model = $<HTMLSelectElement>("model")
const duration = (ms:number|null) => ms === null ? "—" : (ms/1000).toFixed(2)+" 秒"
const date = (at:number) => at ? new Date(at).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "未测试"
const states = { pending:"待验证", disabled:"已禁用", offline:"已下线", unstable:"不稳定", missing:"待复核", ready:"可用" }
const labels = { short:"短句", long:"段落", text:"短文", math:"公式", live:"日常" }
const outcomes = { ok:"成功", invalid:"结果异常", timeout:"超时", error:"失败" }
type Numeric = Exclude<keyof Policy,"automatic"|"fastest">
const fields: [Numeric,string,number,number][] = [
  ["refreshHours","清单检查间隔（小时）",1,168],["fullHours","全部测速间隔（小时）",1,168],
  ["priorityHours","优先复测间隔（小时）",1,168],["count","优先模型数",1,10],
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

export function initLibrary(open:()=>void, error:(err:unknown)=>void, saved:()=>string, sync:(id:string)=>void) {
  let view: LibraryView | undefined
  let draft = false
  let customGroup = false
  let serial = 0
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
      const info = await api.action({ group:manage() && customGroup ? group() : undefined, ...action })
      if (token !== serial) return
      view = info
      const { rows,policy,status,running,enabled } = info
      const [scenario,speed] = info.group.split(":")
      scene.value = scenario
      mode.value = speed
      automatic.checked = policy.automatic
      fastest.checked = policy.fastest
      if (!draft) for (const [k,input] of numbers) input.value = String(policy[k])
      const edited = model.value && model.value !== saved() ? model.value : ""
      const candidates = rows.filter(r => ["ready","unstable","missing"].includes(r.state))
      if (model.options.length !== candidates.length || candidates.some((r,i) => model.options[i]?.value !== r.id)) {
        model.replaceChildren(...candidates.map(r => new Option(r.name,r.id)))
      }
      sync(info.current)
      model.value = edited && candidates.some(r => r.id === edited) ? edited : info.current
      const best = rows.find(r => r.id === info.recommended)
      $("recommendation").textContent = best ? "推荐 " + best.name + " · " + duration(best.ms) : "积累有效样本后推荐"
      $("progress").textContent = status
      $("task").textContent = status + "  ·  测速消耗 API 额度，管理操作即时生效"
      $("budget").textContent = `今日已用 ${info.used} / ${policy.budget} 次`
      $("lastRefresh").textContent = (info.checked ? "清单更新于 "+date(info.checked) : "使用本地清单") + " · 点击模型名称查看历史"
      for (const id of ["runGroup","runCurrent"]) {
        const b = $<HTMLButtonElement>(id)
        b.disabled = !enabled
        b.textContent = running ? "停止测速" : id === "runGroup" ? "全部测速" : "立即测速"
      }
      $<HTMLButtonElement>("refreshList").disabled = !enabled || running
      if (manage()) {
        const sorted = [...rows].sort((a,b) => (a.priority || 999)-(b.priority || 999))
        $("models").replaceChildren(...sorted.map(r => renderRow(r,info)))
      }
    } catch (err) { error(err) }
  }

  function renderRow(r:Row, info:LibraryView) {
    const tr = document.createElement("tr")
    const [name,time,rate,state,actions] = Array.from({length:5}, () => tr.insertCell())
    const title = button(r.name,r.id+" · 查看历史", () => void showHistory(r))
    if (r.id === info.current) title.className = "current"
    const note = document.createElement("small")
    note.textContent = [r.priority ? "优先 "+r.priority : "", r.id === info.current ? "当前" : ""].filter(Boolean).join(" · ")
    name.append(title,note)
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
      button("测速","使用固定样本", () => void refresh({type:"test",id:r.id}),unavailable || info.running || !info.enabled))
    return tr
  }

  async function showHistory(row:Row) {
    try {
      const { history } = await api.action({type:"history",group:group(),id:row.id})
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
  automatic.onchange = () => void refresh({type:"policy",policy:{automatic:automatic.checked}})
  fastest.onchange = () => void refresh({type:"policy",policy:{fastest:fastest.checked}})
  $("runCurrent").onclick = () => void refresh(view?.running ? {type:"stop"} : {type:"test",id:model.value})
  $("runGroup").onclick = () => void refresh({type:view?.running ? "stop" : "test"})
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
