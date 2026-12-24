import { t, initialTarget, preference, type Preference } from "../i18n/index.mjs"
import type { Profile, Service } from "../shared/library"
import { DiskSettings, seal, unlock, secureStorage, hasKey } from "./credentials"
import { isService, services } from "./services"
import Store from "electron-store"
import { EMPTY_CUSTOM, legacyProtocol, customEndpoint, CustomService } from "./services"
import { DEFAULT_MODEL, isBuiltinEndpoint } from "./models"
import type { ShortcutConfig } from "../shared/shortcuts"
import {
  BUILTIN_SOURCE_LANGUAGES,
  BUILTIN_TARGET_LANGUAGES,
  LanguageDef,
} from "./languages"

export type MathOutputFormat = "md" | "tex"

export interface MathSettings {
  outputFormat: MathOutputFormat
}

export interface Settings {
  uiLanguage: Preference
  service: Service
  profiles: Partial<Record<Service,Profile>>
  customService: CustomService
  goApiKey: string
  model: string
  endpoint: string
  launchAtLogin: boolean
  autoStart: boolean
  sourceLanguages: LanguageDef[]
  targetLanguages: LanguageDef[]
  currentSourceId: string
  currentTargetId: string
  shortcuts: ShortcutConfig
  math: MathSettings
}

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: "system",
  service: "openrouter",
  profiles: {},
  customService: EMPTY_CUSTOM,
  goApiKey: "",
  model: DEFAULT_MODEL,
  endpoint: "",
  launchAtLogin: false,
  autoStart: false,
  sourceLanguages: BUILTIN_SOURCE_LANGUAGES,
  targetLanguages: BUILTIN_TARGET_LANGUAGES,
  currentSourceId: "auto",
  currentTargetId: "zh",
  shortcuts: {
    screenshot: "Alt+S",
    selection: "Alt+D",
    quickScreenshot: "Alt+Q",
    math: "Alt+M",
    cycleModel: "Alt+K",
    cycleSource: "Alt+L",
    cycleTarget: "Alt+T",
  },
  math: {
    outputFormat: "md",
  },
}

const store = new Store<DiskSettings>({ name:"settings" })
let currentSettings: Settings | undefined

function persist(next: Settings) {
  if (secureStorage()) store.store = seal(next)
  else if (!hasKey(next) || (!store.store.sealed && !hasKeyChanges(next))) store.store = next
  else throw Error(t("vault.unavailable"))
  currentSettings = next
  return next
}

function hasKeyChanges(next: Settings) {
  const old = currentSettings
  return !old || next.goApiKey !== old.goApiKey || next.customService.apiKey !== old.customService.apiKey ||
    services.some(id => old.profiles[id]?.apiKey !== next.profiles[id]?.apiKey)
}

let systemLanguage = "en"
export function initializeLanguage(tag: string) {
  systemLanguage = tag
}

function defaults() {
  return { ...DEFAULT_SETTINGS, currentTargetId: initialTarget(systemLanguage, BUILTIN_TARGET_LANGUAGES) }
}

export function getSettings(): Settings {
  if (currentSettings) return currentSettings
  const raw = store.store
  // Persist the initial direction even if the user never opens Settings.
  if (!Object.keys(raw).length) return persist(normalizeSettings(defaults()))
  const s = unlock(normalizeSettings(raw), raw.sealed)
  if (!raw.sealed && secureStorage() && hasKey(s)) return persist(s)
  currentSettings = s
  return s
}

// Write only this key, including for old profiles with custom fields or credentials.
export function setLanguage(value: unknown): Settings {
  const previous = getSettings()
  const uiLanguage = preference(value)
  store.set("uiLanguage", uiLanguage)
  currentSettings = { ...previous, uiLanguage }
  return currentSettings
}

export function setSettings(value: unknown): Settings {
  const current = getSettings()
  const patch = asRecord(value)
  const next = normalizeSettings({
    ...current,
    ...patch,
    profiles: { ...current.profiles, ...asRecord(patch.profiles) },
    shortcuts: { ...current.shortcuts, ...asRecord(patch.shortcuts) },
    math: { ...current.math, ...asRecord(patch.math) },
  })
  if (next.service === "custom") customEndpoint(next.customService)
  return persist(next)
}

export function resetSettings(): Settings {
  return persist(normalizeSettings(defaults()))
}

function normalizeSettings(value: unknown): Settings {
  const data = asRecord(value)
  const shortcuts = asRecord(data.shortcuts)
  const math = asRecord(data.math)
  const requestedModel = stringValue(data.model, DEFAULT_MODEL, true).trim()
  const endpoint = stringValue(data.endpoint, DEFAULT_SETTINGS.endpoint).trim()
  // An old top-level non-Go endpoint identifies an unmigrated custom service.
  const legacyCustom = !isBuiltinEndpoint(endpoint)
  const custom = asRecord(data.customService)
  const caps = asRecord(custom.capabilities)
  const customService: CustomService = legacyCustom ? {
    endpoint, apiKey: stringValue(data.goApiKey, ""), model: requestedModel,
    protocol: legacyProtocol(endpoint, requestedModel),
    capabilities: null,
  } : {
    endpoint: stringValue(custom.endpoint, "").trim(), apiKey: stringValue(custom.apiKey, "").trim(),
    model: stringValue(custom.model, "").trim(),
    protocol: custom.protocol === "anthropic" ? "anthropic" : "openai",
    capabilities: typeof caps.text === "boolean" && typeof caps.vision === "boolean"
      ? { text: caps.text, vision: caps.vision } : null,
  }
  const profiles: Settings["profiles"] = {}
  for (const id of services) {
    if (id === "go" || id === "custom") continue
    const p = asRecord(asRecord(data.profiles)[id])
    const only = stringValue(p.only,"").trim()
    if (only && !/^[a-zA-Z0-9_./, -]{1,250}$/.test(only)) throw Error(t("service.invalidProvider"))
    profiles[id] = {
      apiKey:stringValue(p.apiKey,"").trim(), model:stringValue(p.model,"").trim(),
      zdr:p.zdr === true, denyTraining:p.denyTraining === true, only,
      sort:p.sort === "latency" || p.sort === "price" ? p.sort : "default",
    }
  }
  const sourceLanguages = normalizeLanguages(
    data.sourceLanguages,
    DEFAULT_SETTINGS.sourceLanguages,
  )
  const targetLanguages = normalizeLanguages(
    data.targetLanguages,
    DEFAULT_SETTINGS.targetLanguages,
  )
  const requestedSourceId = stringValue(
    data.currentSourceId,
    DEFAULT_SETTINGS.currentSourceId,
  )
  const requestedTargetId = stringValue(
    data.currentTargetId,
    DEFAULT_SETTINGS.currentTargetId,
  )

  return {
    uiLanguage: preference(data.uiLanguage),
    service: legacyCustom ? "custom" : isService(data.service) ? data.service : "go",
    profiles,
    customService,
    goApiKey: legacyCustom ? "" : stringValue(data.goApiKey, DEFAULT_SETTINGS.goApiKey),
    model: legacyCustom ? DEFAULT_MODEL : requestedModel,
    endpoint: legacyCustom ? "" : endpoint,
    launchAtLogin: booleanValue(data.launchAtLogin, DEFAULT_SETTINGS.launchAtLogin),
    autoStart: data.autoStart === true,
    sourceLanguages,
    targetLanguages,
    currentSourceId: sourceLanguages.some(({ id }) => id === requestedSourceId)
      ? requestedSourceId
      : sourceLanguages[0].id,
    currentTargetId: targetLanguages.some(({ id }) => id === requestedTargetId)
      ? requestedTargetId
      : targetLanguages[0].id,
    shortcuts: {
      selection: stringValue(shortcuts.selection, DEFAULT_SETTINGS.shortcuts.selection),
      screenshot: stringValue(
        shortcuts.screenshot,
        DEFAULT_SETTINGS.shortcuts.screenshot,
      ),
      quickScreenshot: stringValue(
        shortcuts.quickScreenshot,
        DEFAULT_SETTINGS.shortcuts.quickScreenshot,
      ),
      math: stringValue(shortcuts.math, DEFAULT_SETTINGS.shortcuts.math),
      cycleModel: stringValue(
        shortcuts.cycleModel,
        DEFAULT_SETTINGS.shortcuts.cycleModel,
      ),
      cycleSource: stringValue(
        shortcuts.cycleSource,
        DEFAULT_SETTINGS.shortcuts.cycleSource,
      ),
      cycleTarget: stringValue(
        shortcuts.cycleTarget,
        DEFAULT_SETTINGS.shortcuts.cycleTarget,
      ),
    },
    math: {
      outputFormat: math.outputFormat === "tex" ? "tex" : "md",
    },
  }
}

function normalizeLanguages(value: unknown, fallback: LanguageDef[]): LanguageDef[] {
  if (!Array.isArray(value)) return fallback.map((language) => ({ ...language }))
  const seen = new Set<string>()
  const languages: LanguageDef[] = []
  for (const candidate of value.slice(0, 100)) {
    const record = asRecord(candidate)
    const id = stringValue(record.id, "", true)
    const name = stringValue(record.name, "", true)
    const english = stringValue(record.english, "", true)
    if (!id || !name || !english || seen.has(id)) continue
    seen.add(id)
    languages.push({ id, name, english })
  }
  return languages.length
    ? languages
    : fallback.map((language) => ({ ...language }))
}

function stringValue(value: unknown, fallback: string, requireValue = false): string {
  if (typeof value !== "string" || value.length > 10_000) return fallback
  return requireValue && !value.trim() ? fallback : value
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
