import en from "./en.mjs"
import zh from "./zh-CN.mjs"

type Message = string | Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
export type Key = keyof typeof en
export const catalogs = { en, "zh-CN": zh } satisfies Record<string, Record<Key, Message>>
export type Locale = keyof typeof catalogs
export type Preference = Locale | "system"
export const names: Record<Locale, string> = { en: "English", "zh-CN": "简体中文" }

export function preference(input: unknown): Preference {
  return typeof input === "string" && Object.hasOwn(catalogs, input) ? input as Locale : "system"
}

function parse(tag: string) {
  try { return new Intl.Locale(tag.split(/[.@]/)[0].replaceAll("_", "-")) }
  catch { return undefined }
}

export function resolveLocale(value: unknown, system: string): Locale {
  const selected = preference(value)
  if (selected !== "system") return selected
  const locale = parse(system)
  if (locale) {
    for (const candidate of [locale.baseName, locale.language + "-" + locale.maximize().script, locale.language]) {
      const match = preference(candidate)
      if (match !== "system") return match
    }
    if (locale.language === "zh") return "zh-CN"
  }
  return "en"
}

export function initialTarget(system: string, targets: readonly { id: string }[]) {
  const id = parse(system)?.language
  return targets.find(lang => lang.id === id)?.id ?? "en"
}

let current: Locale = "en"
export const locale = () => current
export function setLocale(next: Locale) { current = next }

type Slots<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | Slots<Rest> : never
type Template<M> = M extends { other: infer S } ? S : M
type Args<K extends Key> = Slots<Template<typeof en[K]>> extends never ? [] :
  [values: { [P in Slots<Template<typeof en[K]>>]: P extends "count" ? number : string | number }]

export type PlainKey = { [K in Key]: Args<K> extends [] ? K : never }[Key]

export function format(message: Message, lang: Locale, values: Record<string,string | number> = {}) {
  const text = typeof message === "string" ? message :
    message[new Intl.PluralRules(lang).select(Number(values.count))] ?? message.other
  return text.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : token)
}

export function t<K extends Key>(key: K, ...args: Args<K>): string {
  return format(catalogs[current]?.[key] ?? en[key] ?? key, current, args[0])
}

// Only translate exact built-in records. Custom names and prompt text stay intact.
export function languageName(lang: { id:string; name:string; english:string }) {
  const key = "language." + lang.id as PlainKey
  if (Object.hasOwn(en, key) && zh[key] === lang.name &&
      (lang.id === "auto" ? "Auto" : en[key]) === lang.english) return t(key)
  return lang.name
}

export const seconds = (ms:number) => t("time.seconds", {
  value: (ms/1000).toLocaleString(current, { minimumFractionDigits:2, maximumFractionDigits:2 })
})

export function list(items:string[]) {
  return current === "zh-CN" ? items.join("、") : new Intl.ListFormat(current).format(items)
}
