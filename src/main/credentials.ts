import { t } from "../i18n/index.mjs"
import { safeStorage } from "electron"
import type { Settings } from "./store"
import { services } from "./services"
import type { Service } from "../shared/library"

type Sealed = Partial<Record<Service,string>>
export type DiskSettings = Settings & { sealed?: Sealed }

export function secureStorage() {
  return !!safeStorage?.isEncryptionAvailable() &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")
}

function keys(s: Settings) {
  return { go:s.goApiKey, custom:s.customService.apiKey, ...Object.fromEntries(
    Object.entries(s.profiles).map(([id,p]) => [id,p.apiKey])) } as Record<Service,string>
}
function assign(s: Settings, id: Service, value:string) {
  if (id === "go") s.goApiKey = value
  else if (id === "custom") s.customService.apiKey = value
  else if (s.profiles[id]) s.profiles[id]!.apiKey = value
}

// Verify every encrypted value before the single atomic electron-store write.
// Never replace an unreadable vault with empty keys.
export function seal(settings: Settings): DiskSettings {
  const copy: DiskSettings = structuredClone(settings)
  const sealed: Sealed = {}
  for (const [key,plain] of Object.entries(keys(settings))) {
    const id = key as Service
    if (!plain) continue
    const bytes = safeStorage.encryptString(plain)
    if (safeStorage.decryptString(bytes) !== plain) throw Error(t("vault.verify"))
    sealed[id] = bytes.toString("base64")
    assign(copy,id,"")
  }
  return { ...copy,sealed }
}

export function unlock(s: Settings, sealed: Sealed = {}) {
  for (const id of services) {
    const cipher = sealed[id]
    if (!cipher) continue
    try {
      if (!secureStorage()) throw Error()
      assign(s,id,safeStorage.decryptString(Buffer.from(cipher,"base64")))
    } catch {
      throw Error(t("vault.unlock"))
    }
  }
  return s
}

export function hasKey(s: Settings) {
  return Object.values(keys(s)).some(Boolean)
}
