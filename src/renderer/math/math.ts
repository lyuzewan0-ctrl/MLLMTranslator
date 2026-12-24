import { t, onLocale, message } from "../localize.js"
export {}

const bridge = window.bridge

const loading = document.getElementById("loading") as HTMLDivElement
const content = document.getElementById("content") as HTMLDivElement
const codeEl = document.getElementById("code") as HTMLPreElement
const preview = document.getElementById("preview")!
const original = document.getElementById("original") as HTMLImageElement
const errorEl = document.getElementById("error") as HTMLDivElement
const closeBtn = document.getElementById("close") as HTMLButtonElement
const copyBtn = document.getElementById("copyBtn") as HTMLButtonElement
const saveBtn = document.getElementById("saveBtn") as HTMLButtonElement
const tabs = document.querySelectorAll<HTMLButtonElement>(".tab")

let currentFormat: "md" | "tex" = "md"
let mathData: { markdown: string; latex: string } = { markdown: "", latex: "" }

function currentText(): string {
  return currentFormat === "md" ? mathData.markdown : mathData.latex
}

const delimiters = [
  { left: "$$", right: "$$", display: true },
  { left: "$", right: "$", display: false },
  { left: "\\(", right: "\\)", display: false },
  { left: "\\[", right: "\\]", display: true },
  ...["equation", "equation*", "align", "align*", "alignat", "alignat*", "gather", "gather*",
      "aligned", "matrix", "pmatrix", "bmatrix", "cases"].map(env => ({
    left: "\\begin{" + env + "}", right: "\\end{" + env + "}", display: true,
  })),
]
declare function renderMathInElement(element: HTMLElement, options: {
  delimiters: typeof delimiters; trust: false; throwOnError: false; maxSize: number
}): void
declare const katex: { render(text: string, element: HTMLElement, options: {
  displayMode: boolean; trust: false; throwOnError: false; maxSize: number
}): void }

function render() {
  const source = currentText()
  codeEl.textContent = source
  copyBtn.disabled = saveBtn.disabled = !source
  const documentBody = currentFormat === "tex" && /\\begin\{document\}([\s\S]*?)\\end\{document\}/.exec(source)
  preview.textContent = documentBody ? documentBody[1].trim() : source
  const options = { trust: false, throwOnError: false, maxSize: 12 } as const
  const hasMathDelimiters = ["$", "\\(", "\\["].some(left => source.includes(left))
  if (source && currentFormat === "tex" && !documentBody && !hasMathDelimiters) {
    katex.render(source, preview, { ...options, displayMode: true })
  } else {
    renderMathInElement(preview, { ...options, delimiters })
  }
}

function setFormat(fmt: "md" | "tex") {
  currentFormat = fmt
  tabs.forEach((t) => {
    t.setAttribute("aria-pressed", String(t.dataset.format === fmt))
  })
  render()
}

let provider = ""
function updateTitle() {
  if (provider) document.getElementById("title")!.textContent = t("prefs.math")+" · "+provider
}
onLocale(name => {
  if (name) provider = name
  updateTitle()
})
bridge.math.onResult((r) => {
  provider = r.provider || ""
  updateTitle()
  original.hidden = !r.imageBase64
  if (r.imageBase64) original.src = "data:image/png;base64," + r.imageBase64
  else original.removeAttribute("src")
  if (r.loading) {
    loading.hidden = false
    content.hidden = true
    return
  }
  loading.hidden = true
  content.hidden = false
  if (r.error) {
    errorEl.hidden = false
    errorEl.textContent = r.error
    mathData = { markdown: "", latex: "" }
    render()
    return
  }
  errorEl.hidden = true
  mathData = { markdown: r.markdown || "", latex: r.latex || "" }
  const preferred: "md" | "tex" = r.defaultFormat === "tex" ? "tex" : "md"
  setFormat(preferred)
})

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const fmt = (tab.dataset.format as "md" | "tex") ?? "md"
    setFormat(fmt)
    try {
      bridge.math.setFormat(fmt)
    } catch {
      /* persist is best-effort */
    }
  })
})

closeBtn.addEventListener("click", () => bridge.math.close())

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") bridge.math.close()
})

copyBtn.addEventListener("click", () => {
  const text = currentText()
  if (text) bridge.math.copy(text)
  copyBtn.textContent = t("common.copied")
  setTimeout(() => (copyBtn.textContent = t("common.copy")), 900)
})

saveBtn.addEventListener("click", async () => {
  const text = currentText()
  if (!text) return
  try {
    if (!await bridge.math.save(text, currentFormat)) return
    saveBtn.textContent = t("common.saved")
    setTimeout(() => (saveBtn.textContent = t("common.save")), 900)
  } catch (e: unknown) {
    errorEl.hidden = false
    errorEl.textContent = message(e)
  }
})
