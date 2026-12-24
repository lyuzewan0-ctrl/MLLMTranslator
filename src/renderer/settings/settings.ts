import { t, languageName, names, list, onLocale, message } from "../localize.js"
import { ask } from "./confirm.js"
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

function updateServiceLabels() {
  const id = active()
  const custom = id === "custom"
  const info = saved.providers?.[id]
  const prefs = saved.profiles?.[id]
  apiKey.placeholder = prefs?.hasKey || id === "go" && saved.goApiKey ? t("service.savedKey") :
    custom || info?.local ? t("service.optional") : t("service.paste", { name:info?.name || t("service.name") })
  $("destination").textContent = t(id === saved.service ? "service.destination" : "service.future", { name:info?.name || id })
  $("billing").textContent = info?.billing || ""
  $("recommendation").textContent = info?.local ? t("service.prefer") : t("service.manage")
  $("progress").textContent = id === saved.service ? "" : t("service.saveFirst")
  if (!model.value && model.options.length) model.options[0].text = t("service.discover")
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
  selected = prefs?.model || (id === "go" ? saved.model : info?.defaultModel || "")
  model.replaceChildren(new Option(selected || t("service.discover"),selected))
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
  updateServiceLabels()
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
  $("progress").textContent = t("service.testing")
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
const shortcutLabels = () => ({
  available: t("state.ready"), disabled: t("keys.unset"), duplicate: t("keys.duplicate"), invalid: t("keys.invalid"), unavailable: t("keys.unavailable"),
})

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
    state.textContent = t("keys.checking")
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
        state.textContent = shortcutLabels()[status]
        input.setAttribute("aria-invalid", String(status !== "available" && status !== "disabled"))
        const button = $<HTMLButtonElement>(input.id + "Suggestion")
        button.hidden = !suggestion
        if (suggestion) {
          button.value = suggestion
          button.textContent = t("keys.suggestion", { key:suggestion })
        }
      }
    } catch (error) {
      if (version !== checkVersion) return
      for (const input of Object.values(shortcutInputs)) {
        const state = $(input.id + "State")
        state.textContent = t("keys.failed")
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
    o.textContent = languageName(l)
    if (l.id === currentId) o.selected = true
    sel.appendChild(o)
  }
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
  if (!model.options.length) model.add(new Option(selected || t("service.wait"),selected))
  model.value = current || selected
  if (model.selectedIndex<0) model.selectedIndex=0
  model.title = model.value
  const best = choices.find(r=>r.id === info.recommended)
  $("recommendation").title = best?.name || ""
  $("recommendation").textContent = best ? t("service.recommend", { name:best.name }) : t("service.manageHint")
  $("progress").textContent = connected || info.status
}, async id => {
  if (saved.service !== active()) throw Error(t("service.save"))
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

const uiLanguage = $<HTMLSelectElement>("uiLanguage")
function fillLanguage(value: string) {
  uiLanguage.replaceChildren(new Option(t("prefs.system"), "system"),
    ...Object.entries(names).map(([id,name]) => new Option(name,id)))
  uiLanguage.value = value
}

// Saving a display preference must never submit or discard unrelated drafts.
uiLanguage.onchange = async () => {
  uiLanguage.disabled = true
  try {
    saved = await bridge.language.set(uiLanguage.value)
    fillLanguage(saved.uiLanguage)
    updateServiceLabels()
    await management.refresh()
    scheduleCheck()
  } catch (error) {
    fillLanguage(saved.uiLanguage)
    showError(error)
  } finally { uiLanguage.disabled = false }
}

onLocale(() => {
  if (!saved) return
  fillSelect(curSource, saved.sourceLanguages, curSource.value)
  fillSelect(curTarget, saved.targetLanguages, curTarget.value)
  connected = ""
  statusEl.textContent = ""
})

async function load() {
  const s = await bridge.settings.get()
  fillService(s)
  fillLanguage(s.uiLanguage || "system")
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
      showError(t("keys.conflict"))
      return
    }
  }
  const result = await bridge.settings.set(patch)
  savedShortcuts = result.shortcuts
  fillService(result)
  await management.refresh()
  scheduleCheck()
  if (result.failedShortcuts.length) {
    showError(t("keys.failedSave", { list:list(result.failedShortcuts) }))
    return
  }
  statusEl.classList.remove("error")
  statusEl.textContent = t("prefs.saved")
}

async function reset() {
  if (!await ask(t("prefs.confirm"))) return
  await bridge.settings.reset()
  await load()
  statusEl.classList.remove("error")
  statusEl.textContent = t("prefs.restored")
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
