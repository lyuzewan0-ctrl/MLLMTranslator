import { locale, resolveLocale, setLocale, t, type PlainKey } from "../i18n/index.mjs"

export * from "../i18n/index.mjs"

function localize(tag: string) {
  setLocale(resolveLocale(tag, tag))
  document.documentElement.lang = locale()
  for (const attr of ["text", "aria-label", "placeholder", "title", "alt"]) {
    const name = "data-i18n-" + attr
    for (const node of document.querySelectorAll("[" + name + "]")) {
      const text = t(node.getAttribute(name) as PlainKey)
      if (attr === "text") node.textContent = text
      else node.setAttribute(attr, text)
    }
  }
}

const listeners = new Set<(provider?: string) => void>()
export function onLocale(listener: (provider?: string) => void) { listeners.add(listener) }

localize(window.bridge.language.current)
window.bridge.language.onChanged((tag, provider) => {
  localize(tag)
  for (const update of listeners) update(provider)
})

export function message(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method .*?: Error: /,"")
}
