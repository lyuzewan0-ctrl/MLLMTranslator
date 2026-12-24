import { initLibrary } from "./management.js"

const bridge = window.bridge

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

const apiKey = $("apiKey") as HTMLInputElement
const model = $("model") as HTMLSelectElement
const endpoint = $("endpoint") as HTMLInputElement
const service = $<HTMLSelectElement>("service")
const protocol = $<HTMLSelectElement>("protocol")
const customModel = $<HTMLInputElement>("customModel")
const capability = $<HTMLSelectElement>("capability")
const probe = $<HTMLButtonElement>("probe")
const clearKey = $<HTMLInputElement>("clearKey")
const only = $<HTMLInputElement>("only")
const route = $<HTMLSelectElement>("route")
const zdr = $<HTMLInputElement>("zdr")
const denyTraining = $<HTMLInputElement>("denyTraining")
let saved:RendererSettings
let probeVersion = 0
let editedModel = false
let connected = ""
let selected = ""
const active = () => service.value as RendererSettings["service"]

function draft():Partial<RendererSettings> {
  const custom = active() === "custom"
  return {
    service:active(), clearKey:clearKey.checked,
    draft:{ apiKey:apiKey.value.trim(), model:custom ? customModel.value.trim() : selected,
      zdr:zdr.checked, denyTraining:denyTraining.checked, only:only.value.trim(), sort:route.value as "price"|"latency"|"default" },
    ...(custom && { customService:{endpoint:endpoint.value.trim(),apiKey:"",model:customModel.value.trim(),
      protocol:protocol.value === "anthropic" ? "anthropic" as const : "openai" as const,
      capabilities:{text:true,vision:capability.value==="vision"}} }),
  }
}

function showService() {
  const id = active()
  const custom = id === "custom"
  const info = saved.providers?.[id]
  const prefs = saved.profiles?.[id]
  editedModel = false
  connected = ""
  probeVersion++
  probe.disabled = false
  apiKey.disabled = clearKey.checked = false
  apiKey.value = ""
  apiKey.placeholder = prefs?.hasKey || id === "go" && saved.goApiKey ? "已保存 · 留空保留原密钥" :
    custom || info?.local ? "无需鉴权时可留空" : "粘贴 "+(info?.name || "服务")+" 密钥"
  selected = prefs?.model || (id === "go" ? saved.model : info?.defaultModel || "")
  model.replaceChildren(new Option(selected || "保存后自动发现",selected))
  zdr.checked = !!prefs?.zdr
  denyTraining.checked = !!prefs?.denyTraining
  only.value = prefs?.only || ""
  route.value = prefs?.sort || "default"
  $("customCapabilities").hidden = !custom
  capability.value = saved.customService.capabilities?.vision === false ? "text" : "vision"
  $("routing").hidden = !["openrouter","vercel"].includes(id)
  $("trainingRow").hidden = id !== "openrouter"
  $("goLink").hidden = !info?.link
  $("goConfig").hidden = custom
  $("customConfig").hidden = !custom
  $("destination").textContent = (id === saved.service ? "截图和文本发送至 " : "保存后，截图和文本将发送至 ")+(info?.name || id)
  $("billing").textContent = info?.billing || ""
  $("recommendation").textContent = info?.local ? "优先使用视觉模型" : "可在模型管理中搜索和切换"
  $("progress").textContent = id === saved.service ? "" : "切换服务后请保存"
  $<HTMLButtonElement>("manage").disabled = id !== saved.service
}
service.addEventListener("change", () => { showService(); void management.refresh() })
clearKey.onchange = () => { apiKey.disabled = clearKey.checked; apiKey.value = "" }
model.onchange = () => { editedModel = true; selected = model.value }
$("services").addEventListener("input", () => {
  connected = ""
  probeVersion++
  probe.disabled = false
  $("progress").textContent = ""
})
probe.addEventListener("click",async()=>{
  const version = ++probeVersion
  probe.disabled = true
  $("progress").textContent = "正在连接…"
  try {
    const reply = await bridge.settings.connect(draft())
    if (version === probeVersion) $("progress").textContent = connected = reply
  } catch (err) {
    if (version === probeVersion) $("progress").textContent = connected = message(err)
  } finally {
    if (version === probeVersion) probe.disabled = false
  }
})
const shortcutInputs = {
  screenshot: $<HTMLInputElement>("scScreenshot"),
  selection: $<HTMLInputElement>("scSelection"),
  math: $<HTMLInputElement>("scMath"),
  quickScreenshot: $<HTMLInputElement>("scQuick"),
  cycleModel: $<HTMLInputElement>("scModel"),
  cycleSource: $<HTMLInputElement>("scSource"),
  cycleTarget: $<HTMLInputElement>("scTarget"),
}
const shortcutActions = Object.keys(shortcutInputs) as (keyof ShortcutConfig)[]
let savedShortcuts: ShortcutConfig
let checkVersion = 0
let checkTimer: number | undefined
const shortcutLabels = {
  available: "可用", disabled: "未设置", duplicate: "重复", invalid: "格式无效", unavailable: "不可用",
}

function shortcutDraft(): ShortcutConfig {
  const draft = {} as ShortcutConfig
  for (const action of shortcutActions) draft[action] = shortcutInputs[action].value.trim()
  return draft
}

for (const action of shortcutActions) {
  const input = shortcutInputs[action]
  const state = document.createElement("span")
  state.id = input.id + "State"
  state.className = "binding-state"
  state.setAttribute("role", "status")
  input.setAttribute("aria-describedby", state.id)
  input.maxLength = 128
  const suggestion = document.createElement("button")
  suggestion.id = input.id + "Suggestion"
  suggestion.hidden = true
  suggestion.addEventListener("click", () => {
    input.value = suggestion.value
    input.dispatchEvent(new Event("input", { bubbles: true }))
    input.focus()
  })
  input.after(state, suggestion)
  input.addEventListener("input", () => scheduleCheck(input))
}

function scheduleCheck(edited?: HTMLInputElement) {
  clearTimeout(checkTimer)
  const version = ++checkVersion
  if ($("shortcuts").hidden) return
  // Keep other rows in place while the user types, including their suggestions.
  if (edited) {
    const state = $(edited.id + "State")
    state.textContent = "检测中…"
    state.dataset.status = ""
    $(edited.id + "Suggestion").hidden = true
    edited.removeAttribute("aria-invalid")
  }
  checkTimer = window.setTimeout(async () => {
    try {
      const report = await bridge.settings.checkShortcuts(shortcutDraft())
      if (version !== checkVersion) return
      for (const action of shortcutActions) {
        const input = shortcutInputs[action]
        const { status, suggestion } = report[action]
        const state = $(input.id + "State")
        state.dataset.status = status
        state.textContent = shortcutLabels[status]
        input.setAttribute("aria-invalid", String(status !== "available" && status !== "disabled"))
        const button = $<HTMLButtonElement>(input.id + "Suggestion")
        button.hidden = !suggestion
        if (suggestion) {
          button.value = suggestion
          button.textContent = "改用 " + suggestion
        }
      }
    } catch (error) {
      if (version !== checkVersion) return
      for (const input of Object.values(shortcutInputs)) {
        const state = $(input.id + "State")
        state.textContent = "检测失败"
        state.dataset.status = ""
        input.removeAttribute("aria-invalid")
        $(input.id + "Suggestion").hidden = true
      }
      showError(error)
    }
  }, edited ? 220 : 0)
}

window.addEventListener("focus", () => scheduleCheck())
$("recheck").addEventListener("click", () => scheduleCheck())
const curSource = $("curSource") as HTMLSelectElement
const curTarget = $("curTarget") as HTMLSelectElement
const mathFormat = $("mathFormat") as HTMLSelectElement
const launchAtLogin = $("launchAtLogin") as HTMLInputElement
const autoStartSection = $("autoStartSection") as HTMLElement
const autoStart = $("autoStart") as HTMLInputElement
const statusEl = $("status") as HTMLDivElement
const navigation = document.querySelectorAll<HTMLButtonElement>("nav button[aria-controls]")

function showPage(id: string) {
  for (const button of navigation) {
    const page = $(button.getAttribute("aria-controls")!)
    page.hidden = page.id !== id
    if (page.hidden) button.removeAttribute("aria-current")
    else button.setAttribute("aria-current", "page")
  }
  $("reset").hidden = id === "management"
  $("save").hidden = id === "management"
  if (id === "management" || id === "services") void management.refresh()
  document.querySelector("main")!.scrollTop = 0
  scheduleCheck()
}

for (const button of navigation) {
  button.addEventListener("click", () => showPage(button.getAttribute("aria-controls")!))
}

function fillSelect(sel: HTMLSelectElement, langs: LanguageDef[], currentId: string) {
  sel.innerHTML = ""
  for (const l of langs) {
    const o = document.createElement("option")
    o.value = l.id
    o.textContent = l.name
    if (l.id === currentId) o.selected = true
    sel.appendChild(o)
  }
}

function message(error:unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method .*?: Error: /,"")
}
function showError(error: unknown) {
  statusEl.classList.add("error")
  statusEl.textContent = message(error)
}

const management = initLibrary(() => showPage("management"), showError, info => {
  if (!saved || active() !== saved.service || info.service && info.service !== active()) return
  const choices = info.rows.filter(r=>["ready","unstable","missing"].includes(r.state))
  const current = editedModel ? selected : info.current
  const shortList = choices.filter(r=>r.id === current || r.priority || r.favorite || choices.length<=30)
  model.replaceChildren(...shortList.map(r=>new Option(r.name,r.id)))
  if (!model.options.length) model.add(new Option(selected || "等待发现视觉模型",selected))
  model.value = current || selected
  if (model.selectedIndex<0) model.selectedIndex=0
  model.title = model.value
  const best = choices.find(r=>r.id === info.recommended)
  $("recommendation").title = best?.name || ""
  $("recommendation").textContent = best ? "推荐 "+best.name : "管理中可搜索、收藏或测速"
  $("progress").textContent = connected || info.status
}, async id => {
  if (saved.service !== active()) throw Error("请先保存服务选择")
  saved = await bridge.settings.set({service:active(),draft:{model:id}})
  if (active() === "custom") { customModel.value = id; capability.value = saved.customService.capabilities?.vision === false ? "text" : "vision" }
  selected = id
  editedModel = false
  await management.refresh()
})

function fillService(s:RendererSettings) {
  saved = s
  service.value = s.service
  endpoint.value = s.customService.endpoint || ""
  customModel.value = s.customService.model || ""
  protocol.value = s.customService.protocol || "openai"
  $("version").textContent = s.version ? "v"+s.version : ""
  showService()
}

async function load() {
  const s = await bridge.settings.get()
  fillService(s)
  autoStartSection.hidden = !s.autoStartSupported
  autoStart.checked = s.autoStart
  savedShortcuts = s.shortcuts
  for (const action of shortcutActions) shortcutInputs[action].value = s.shortcuts[action]
  scheduleCheck()
  fillSelect(curSource, s.sourceLanguages, s.currentSourceId)
  fillSelect(curTarget, s.targetLanguages, s.currentTargetId)
  mathFormat.value = s.math?.outputFormat || "md"
  launchAtLogin.checked = s.launchAtLogin
  $("windowsAutoStartSection").hidden = !s.launchAtLoginSupported
  await management.refresh()
}

async function save() {
  const shortcuts = shortcutDraft()
  const patch: Partial<RendererSettings> = {
    ...draft(),
    launchAtLogin: launchAtLogin.checked,
    currentSourceId: curSource.value,
    currentTargetId: curTarget.value,
    math: {
      outputFormat: (mathFormat.value as "md" | "tex") || "md",
    },
    shortcuts,
  }
  if (!autoStartSection.hidden) patch.autoStart = autoStart.checked
  const edited = shortcutActions.filter(action => shortcuts[action] !== savedShortcuts[action])
  if (edited.length) {
    const report = await bridge.settings.checkShortcuts(shortcuts)
    const problem = edited.find(action => !["available", "disabled"].includes(report[action].status))
    if (problem) {
      showPage("shortcuts")
      shortcutInputs[problem].focus()
      showError("快捷键不可用，请修改或留空后再保存。")
      return
    }
  }
  const result = await bridge.settings.set(patch)
  savedShortcuts = result.shortcuts
  fillService(result)
  await management.refresh()
  scheduleCheck()
  if (result.failedShortcuts.length) {
    showError("设置已保存，未生效的快捷键有 " + result.failedShortcuts.join("、"))
    return
  }
  statusEl.classList.remove("error")
  statusEl.textContent = "设置已保存"
}

async function reset() {
  if (!confirm("将清除全部平台密钥并恢复默认设置，是否继续？")) return
  await bridge.settings.reset()
  await load()
  statusEl.classList.remove("error")
  statusEl.textContent = "已恢复默认"
}

$("save").addEventListener("click", () => void save().catch(showError))
$("reset").addEventListener("click", () => void reset().catch(showError))
$("goLink").addEventListener("click", (e) => {
  e.preventDefault()
  bridge.openExternal(active())
})

document.querySelector("main")!.addEventListener("input", () => { statusEl.textContent = "" })
bridge.settings.onChanged(() => void bridge.settings.get().then(s=>{fillService(s);void management.refresh()}))
void load().then(() => {
  if (!saved.profiles?.[active()]?.hasKey && !saved.goApiKey && active() !== "custom" && !saved.providers?.[active()]?.local && document.activeElement === document.body) showPage("services")
}).catch(showError)
