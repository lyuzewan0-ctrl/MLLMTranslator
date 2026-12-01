export {}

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
const scScreenshot = $("scScreenshot") as HTMLInputElement
const scSelection = $("scSelection") as HTMLInputElement
const scMath = $("scMath") as HTMLInputElement
const scQuick = $("scQuick") as HTMLInputElement
const scModel = $("scModel") as HTMLInputElement
const scSource = $("scSource") as HTMLInputElement
const scTarget = $("scTarget") as HTMLInputElement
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
  document.querySelector("main")!.scrollTop = 0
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
  scScreenshot.value = s.shortcuts.screenshot
  scSelection.value = s.shortcuts.selection
  scMath.value = s.shortcuts.math || ""
  scQuick.value = s.shortcuts.quickScreenshot || ""
  scModel.value = s.shortcuts.cycleModel || ""
  scSource.value = s.shortcuts.cycleSource
  scTarget.value = s.shortcuts.cycleTarget
  fillSelect(curSource, s.sourceLanguages, s.currentSourceId)
  fillSelect(curTarget, s.targetLanguages, s.currentTargetId)
  mathFormat.value = s.math?.outputFormat || "md"
  launchAtLogin.checked = s.launchAtLogin
  $("windowsAutoStartSection").hidden = !s.launchAtLoginSupported
}

async function save() {
  const patch: Partial<RendererSettings> = {
    goApiKey: apiKey.value.trim(),
    model: model.value,
    service: service.value === "custom" ? "custom" : "go",
    customService: customDraft(),
    ...(model.value !== savedGoModel ? { endpoint: "" } : {}),
    launchAtLogin: launchAtLogin.checked,
    currentSourceId: curSource.value,
    currentTargetId: curTarget.value,
    math: {
      outputFormat: (mathFormat.value as "md" | "tex") || "md",
    },
    shortcuts: {
      screenshot: scScreenshot.value.trim(),
      selection: scSelection.value.trim(),
      math: scMath.value.trim(),
      quickScreenshot: scQuick.value.trim(),
      cycleModel: scModel.value.trim(),
      cycleSource: scSource.value.trim(),
      cycleTarget: scTarget.value.trim(),
    },
  }
  if (!autoStartSection.hidden) patch.autoStart = autoStart.checked
  await bridge.settings.set(patch)
  savedGoModel = patch.model!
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
