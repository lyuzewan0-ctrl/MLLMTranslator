import { t } from "../i18n/index.mjs"
import { DEFAULT_MODEL, findModel, GO_ENDPOINTS } from "./models"
import type { Profile, ProviderInfo, Service } from "../shared/library"
import type { GoModel } from "./models"
import type { Settings } from "./store"

export type Protocol = "openai" | "anthropic"
export interface CustomService {
  endpoint: string
  apiKey: string
  model: string
  protocol: Protocol
  capabilities: { text: boolean; vision: boolean } | null
}

export const EMPTY_CUSTOM: CustomService = {
  endpoint: "", apiKey: "", model: "", protocol: "openai", capabilities: null,
}

// These retired models used Messages before explicit service selection existed.
const legacyMessages = ["minimax-m2.7", "minimax-m2.5", "qwen3.7-max", "qwen3.6-plus", "qwen3.5-plus"]
export function modelKind(model: string): Protocol {
  return findModel(model)?.protocol ?? (legacyMessages.includes(model) ? "anthropic" : "openai")
}

export function legacyProtocol(endpoint: string, model: string): Protocol {
  const path = endpoint.split(/[?#]/, 1)[0].replace(/\/+$/, "")
  if (path.endsWith("/chat/completions")) return "openai"
  if (path.endsWith("/messages")) return "anthropic"
  return modelKind(model)
}

export function customEndpoint(config: CustomService): string {
  if (!config.model.trim()) throw new Error(t("service.missingId"))
  let url: URL
  try {
    url = new URL(config.endpoint)
  } catch {
    throw new Error(t("service.missingUrl"))
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
    throw new Error(t("service.invalidUrl"))
  }
  const route = config.protocol === "anthropic" ? "messages" : "chat/completions"
  const path = url.pathname.replace(/\/+$/, "")
  if (!path || path.endsWith("/v1")) url.pathname = (path || "/v1") + "/" + route
  return url.href
}

export interface Provider extends ProviderInfo {
  base: string
  catalog: string
  quota?: string
}

const router = "https://openrouter.ai/api/v1"
const gateway = "https://ai-gateway.vercel.sh/v1"
const consoleBase = "https://opencode.ai/inference"
const silicon = "https://api.siliconflow.cn/v1"
const lite = "google/gemini-2.5-flash-lite"
export const providers: Record<Service, Provider> = {
  openrouter: {
    name:"OpenRouter", defaultModel:lite, link:"https://openrouter.ai/settings/keys",
    get billing() { return t("billing.router") }, base:router,
    catalog:router+"/models", quota:router+"/key",
  },
  go: {
    name:"OpenCode Go", defaultModel:DEFAULT_MODEL, link:"https://opencode.ai/auth",
    get billing() { return t("billing.go") },
    base:consoleBase+"/go", catalog:consoleBase+"/go/v1/models", quota:consoleBase+"/go/v1/usage",
  },
  siliconflow: {
    get name() { return t("service.siliconName") }, defaultModel:"Qwen/Qwen3.5-35B-A3B", link:"https://cloud.siliconflow.cn/me/account/ak",
    get billing() { return t("billing.silicon") },
    base:silicon, catalog:silicon+"/models?sub_type=chat", quota:silicon+"/user/info",
  },
  vercel: {
    name:"Vercel AI Gateway", defaultModel:lite, link:"https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys",
    get billing() { return t("billing.vercel") }, base:gateway,
    catalog:gateway+"/models", quota:gateway+"/credits",
  },
  zen: {
    name:"OpenCode Zen / Console", defaultModel:"qwen3.8-flash", link:"https://opencode.ai/auth",
    get billing() { return t("billing.zen") }, base:consoleBase,
    catalog:consoleBase+"/v1/models",
  },
  custom: { get name() { return t("service.custom") }, defaultModel:"", get billing() { return t("billing.custom") }, base:"", catalog:"" },
  ollama: {
    name:"Ollama", defaultModel:"", local:true, base:"http://127.0.0.1:11434/v1",
    catalog:"http://127.0.0.1:11434/api/tags", get billing() { return t("billing.ollama") },
  },
  lmstudio: {
    name:"LM Studio", defaultModel:"", local:true, base:"http://127.0.0.1:1234/v1",
    catalog:"http://127.0.0.1:1234/api/v1/models", get billing() { return t("billing.studio") },
  },
}
export const services = Object.keys(providers) as Service[]
export function isService(value: unknown): value is Service {
  return typeof value === "string" && Object.hasOwn(providers,value)
}
export function profile(s: Settings, id = s.service): Profile {
  const p = s.profiles?.[id]
  return {
    apiKey:id === "go" ? s.goApiKey : id === "custom" ? s.customService?.apiKey : p?.apiKey || "",
    model:id === "go" ? s.model : id === "custom" ? s.customService?.model : p?.model || providers[id]?.defaultModel,
    zdr:p?.zdr === true, denyTraining:p?.denyTraining === true, only:p?.only || "", sort:p?.sort || "default",
  }
}
export function configured(s: Settings, id = s.service) {
  return id === "custom" ? Boolean(s.customService?.endpoint && s.customService.model)
    : providers[id]?.local || Boolean(profile(s,id).apiKey)
}
export function destination(s: Settings) {
  if (s.service === "custom") {
    try { return t("service.customName")+" · " + new URL(s.customService.endpoint).host } catch { return t("service.custom") }
  }
  return providers[s.service]?.name || "OpenCode Go"
}
export function activeService(settings: Settings, entry?: GoModel) {
  const service = settings.service
  const p = profile(settings)
  const model = entry?.id ?? p.model
  if (service === "custom") {
    const config = { ...settings.customService, model }
    return { model, apiKey:p.apiKey, protocol:config.protocol, endpoint:customEndpoint(config), custom:true }
  }
  if (service !== "go") {
    const provider = providers[service]
    const protocol:Protocol = service === "zen" && entry?.protocol === "anthropic" ? "anthropic" : "openai"
    const endpoint = service === "zen"
      ? provider.base + (protocol === "anthropic" ? "/anthropic/v1/messages" : "/openai/v1/chat/completions")
      : provider.base + "/chat/completions"
    const only = p.only.split(",").map(x=>x.trim()).filter(Boolean)
    const route = {
      ...(only.length ? { only } : {}),
      ...(p.sort !== "default" ? { sort: service === "vercel" ? p.sort === "price" ? "cost" : "ttft" : p.sort } : {}),
    }
    const routing = service === "openrouter"
      ? { provider:{ ...route, ...(p.zdr && {zdr:true}), ...(p.denyTraining && {data_collection:"deny"}) } }
      : service === "vercel" ? { providerOptions:{ gateway:{ ...route, ...(p.zdr && {zeroDataRetention:true}) } } } : {}
    return { service, model, apiKey:p.apiKey, protocol, endpoint, custom:false, routing,
      quickSetting:entry?.quick ?? "default", thinking:entry?.thinking }
  }
  const protocol = entry?.protocol ?? modelKind(model)
  return {
    model, apiKey:p.apiKey, protocol, custom:false, quickSetting:entry?.quick,
    endpoint:GO_ENDPOINTS[protocol],
  }
}
