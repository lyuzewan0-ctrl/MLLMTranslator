import { findModel, GO_ENDPOINTS } from "./models"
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
  if (!config.model.trim()) throw new Error("请填写模型 ID")
  let url: URL
  try {
    url = new URL(config.endpoint)
  } catch {
    throw new Error("请填写完整的 HTTP 或 HTTPS 服务地址")
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error("服务地址须为 HTTP 或 HTTPS，密钥请填在 API Key 栏")
  }
  const route = config.protocol === "anthropic" ? "messages" : "chat/completions"
  const path = url.pathname.replace(/\/+$/, "")
  if (!path || path.endsWith("/v1")) url.pathname = (path || "/v1") + "/" + route
  return url.href
}

export function activeService(settings: Settings) {
  if (settings.service === "custom") {
    const config = settings.customService
    return {
      model: config.model, apiKey: config.apiKey, protocol: config.protocol,
      endpoint: customEndpoint(config), custom: true,
    }
  }
  const protocol = modelKind(settings.model)
  return {
    model: settings.model, apiKey: settings.goApiKey, protocol, custom: false,
    endpoint: settings.endpoint || GO_ENDPOINTS[protocol],
  }
}
