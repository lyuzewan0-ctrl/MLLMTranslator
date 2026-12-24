import { initLibrary } from "./management.js"

const bridge = window.bridge

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

const apiKey = $("apiKey") as HTMLInputElement
const model = $("model") as HTMLSelectElement
const endpoint = $("endpoint") as HTMLInputElement
const service = $<HTMLSelectElement>("service")
const protocol = $<HTMLSelectElement>("protocol")
const customKey = $<HTMLInputElement>("customKey")
const customModel = $<HTMLInputElement>("customModel")
const probe = $<HTMLButtonElement>("probe")
let capabilities: ServiceCapabilities | null = null
let probeVersion = 0
let savedGoModel = ""

function customDraft(): CustomService {
  return {
    endpoint: endpoint.value.trim(), apiKey: customKey.value.trim(), model: customModel.value.trim(),
    protocol: protocol.value === "anthropic" ? "anthropic" : "openai", capabilities,
  }
}

function showCapabilities(detail = "") {
  const label = capabilities
    ? [capabilities.text ? "划词翻译可用" : "划词翻译测试未通过",
       capabilities.vision ? "截图翻译可用" : "截图翻译测试未通过"].join("；")
    : "尚未测试。测试会向当前地址发送内置短文和小图。"
  $("capabilities").textContent = [label, detail].filter(Boolean).join("\n")
}

function showService() {
  $("manageNav").hidden = service.value === "custom"
  $("goConfig").hidden = service.value === "custom"
  $("customConfig").hidden = service.value !== "custom"
}
service.addEventListener("change", showService)
$("customConfig").addEventListener("input", () => {
  probeVersion++
  capabilities = null
  probe.disabled = false
  showCapabilities()
})
probe.addEventListener("click", async () => {
  const version = ++probeVersion
  probe.disabled = true
  $("capabilities").textContent = "正在测试文本与视觉能力…"
  try {
    const result = await bridge.settings.probe(customDraft())
    if (version !== probeVersion) return
    capabilities = { text: result.text, vision: result.vision }
    showCapabilities([result.textError, result.visionError].filter(Boolean).join("\n"))
  } catch (error) {
    if (version === probeVersion) {
      capabilities = null
      $("capabilities").textContent = error instanceof Error ? error.message : String(error)
    }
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

function showError(error: unknown) {
  statusEl.classList.add("error")
  statusEl.textContent = error instanceof Error ? error.message : String(error)
}

const management = initLibrary(() => showPage("management"),showError, () => savedGoModel, id => { savedGoModel = id })

async function load() {
  const s = await bridge.settings.get()
  apiKey.value = s.goApiKey
  model.replaceChildren(...s.availableModels.map(({ id, name }) =>
    new Option(id === s.defaultModel ? name + "（默认）" : name, id)))
  if (!s.availableModels.some(({ id }) => id === s.model)) {
    model.add(new Option(s.model, s.model))
  }
  model.value = s.model
  savedGoModel = s.model
  service.value = s.service
  endpoint.value = s.customService.endpoint
  customKey.value = s.customService.apiKey
  customModel.value = s.customService.model
  protocol.value = s.customService.protocol
  capabilities = s.customService.capabilities
  probeVersion++
  probe.disabled = false
  showService()
  showCapabilities()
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
    goApiKey: apiKey.value.trim(),
    ...(model.value !== savedGoModel ? { model:model.value } : {}),
    service: service.value === "custom" ? "custom" : "go",
    customService: customDraft(),
    ...(model.value !== savedGoModel ? { endpoint: "" } : {}),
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
  savedGoModel = result.model
  model.value = result.model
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
  await bridge.settings.reset()
  await load()
  statusEl.classList.remove("error")
  statusEl.textContent = "已恢复默认"
}

$("save").addEventListener("click", () => void save().catch(showError))
$("reset").addEventListener("click", () => void reset().catch(showError))
$("goLink").addEventListener("click", (e) => {
  e.preventDefault()
  bridge.openExternal()
})

document.querySelector("main")!.addEventListener("input", () => { statusEl.textContent = "" })
void load().then(() => {
  if (service.value === "go" && !apiKey.value && document.activeElement === document.body) showPage("services")
}).catch(showError)
