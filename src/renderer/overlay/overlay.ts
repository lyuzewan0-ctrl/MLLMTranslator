import { t, onLocale, languageName, message } from "../localize.js"
export {}

const loading = document.getElementById("loading") as HTMLDivElement
const content = document.getElementById("content") as HTMLDivElement
const srcEl = document.getElementById("src") as HTMLTextAreaElement
const tgtEl = document.getElementById("tgt") as HTMLDivElement
const srcLabel = document.getElementById("srcLabel") as HTMLSpanElement
const tgtLabel = document.getElementById("tgtLabel") as HTMLSpanElement
const errorEl = document.getElementById("error") as HTMLDivElement
const sourceLanguage = document.getElementById("sourceLanguage") as HTMLSelectElement
const targetLanguage = document.getElementById("targetLanguage") as HTMLSelectElement
const statusEl = document.getElementById("translationStatus") as HTMLSpanElement
const translateBtn = document.getElementById("translate") as HTMLButtonElement
const bridge = window.bridge

let sessionId = 0
let requestSerial = 0
let translatedKey = ""
let pendingKey: string | null = null

function draftKey(): string {
  return JSON.stringify([srcEl.value, sourceLanguage.value, targetLanguage.value])
}

function updateState(): void {
  const dirty = Boolean(translatedKey && translatedKey !== draftKey())
  statusEl.textContent = pendingKey !== null
    ? (pendingKey === draftKey() ? t("result.pending") : t("result.changed"))
    : dirty ? t("result.stale") : ""
  translateBtn.disabled = !srcEl.value.trim() || pendingKey === draftKey()
  translateBtn.querySelector("span")!.textContent = t(tgtEl.textContent ? "result.again" : "result.translate")
  tgtEl.classList.toggle("stale", dirty)
}

function fillLanguages(select: HTMLSelectElement, languages: LanguageDef[], current: string): void {
  select.replaceChildren(...languages.map((language) => {
    const option = document.createElement("option")
    option.value = language.id
    option.textContent = languageName(language)
    return option
  }))
  select.value = current
}

let session: OverlayResultData | undefined
let detected = ""
let translatedTo = ""

function updateLabels() {
  if (!session) return
  if (session.provider) document.getElementById("title")!.textContent = t("result.title")+" · "+session.provider
  srcLabel.textContent = t("result.original") + (detected ? " · "+detected : "")
  const lang = session.targetLanguages.find(l => l.id === translatedTo)
  tgtLabel.textContent = lang ? languageName(lang) : t("result.translated")
}

onLocale(name => {
  if (!session) return
  if (name) session.provider = name
  fillLanguages(sourceLanguage, session.sourceLanguages, sourceLanguage.value)
  fillLanguages(targetLanguage, session.targetLanguages, targetLanguage.value)
  updateLabels()
  updateState()
})

bridge.onOverlayResult((result) => {
  session = result
  requestSerial++
  sessionId = result.sessionId
  pendingKey = null
  translatedKey = ""
  loading.hidden = !result.loading
  content.hidden = Boolean(result.loading)
  srcEl.value = result.recognized || ""
  tgtEl.textContent = result.translated || ""
  detected = result.detected
  translatedTo = result.translated ? result.targetId : ""
  updateLabels()
  fillLanguages(sourceLanguage, result.sourceLanguages, result.sourceId)
  fillLanguages(targetLanguage, result.targetLanguages, result.targetId)
  errorEl.textContent = result.error || ""
  errorEl.hidden = !result.error
  if (result.translated) translatedKey = draftKey()
  updateState()
  if (!result.loading) {
    srcEl.focus()
    srcEl.setSelectionRange(0, 0)
    if (result.autoTranslate) void translate()
  }
})

async function translate(): Promise<void> {
  if (content.hidden || translateBtn.disabled) return
  const serial = ++requestSerial
  const key = draftKey()
  const input = { sessionId, text: srcEl.value, sourceId: sourceLanguage.value, targetId: targetLanguage.value }
  pendingKey = key
  errorEl.hidden = true
  updateState()
  try {
    const result = await bridge.overlay.translate(input)
    if (serial !== requestSerial || !result) return
    // Keep edits made during the request. Only the translation changes.
    tgtEl.textContent = result.translated
    translatedTo = input.targetId
    detected = input.sourceId === "auto" && draftKey() === key ? result.detected_language : ""
    updateLabels()
    translatedKey = key
  } catch (error: unknown) {
    if (serial !== requestSerial) return
    errorEl.textContent = message(error)
    errorEl.hidden = false
  } finally {
    if (serial === requestSerial) {
      pendingKey = null
      updateState()
    }
  }
}

function close(): void {
  requestSerial++
  pendingKey = null
  bridge.overlay.close()
}

document.getElementById("close")!.addEventListener("click", close)
translateBtn.addEventListener("click", () => void translate())
srcEl.addEventListener("input", () => {
  detected = ""
  updateLabels()
  updateState()
})
sourceLanguage.addEventListener("change", () => {
  detected = ""
  updateLabels()
  updateState()
})
targetLanguage.addEventListener("change", updateState)
document.addEventListener("keydown", (event) => {
  if (event.isComposing) return
  if (event.key === "Escape") close()
  if (event.ctrlKey && event.key === "Enter") {
    event.preventDefault()
    void translate()
  }
})

document.querySelectorAll<HTMLButtonElement>(".copy").forEach((button) => {
  button.addEventListener("click", () => {
    const text = button.dataset.target === "src" ? srcEl.value : tgtEl.textContent
    if (!text) return
    bridge.overlay.copy(text)
    button.textContent = t("common.copied")
    setTimeout(() => (button.textContent = t("common.copy")), 900)
  })
})
