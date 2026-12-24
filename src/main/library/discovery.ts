import { t } from "../../i18n/index.mjs"
import type { Metadata, Service } from "../../shared/library"
import { apiError } from "../api"
import { customEndpoint, profile, providers } from "../services"
import type { Settings } from "../store"
import { builtins, downloadCatalog, Entry, parseCatalog, validId } from "./catalog"

const numeric = (x:unknown) => typeof x === "number" && Number.isFinite(x) ||
  typeof x === "string" && /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(x) ? Number(x) : NaN

function prices(input:unknown, output:unknown, extra = false): Metadata {
  const a = numeric(input), b = numeric(output)
  if (!(a >= 0 && b >= 0 && a < 1000 && b < 1000)) return {}
  return { input:a*1e6, output:b*1e6, currency:"USD", extra }
}

// Public first tier (<128k input) from the SiliconFlow pricing page, 2026-12-24.
// The authenticated list currently has no price or modality fields.
const siliconPrices = new Map([
  ["Qwen/Qwen3.5-35B-A3B",[0.40,3.20]], ["Qwen/Qwen3.5-27B",[0.60,4.80]], ["Qwen/Qwen3.5-9B",[0.50,4]],
])
function silicon(id:string): Metadata {
  const price = siliconPrices.get(id)
  return {
    vision:!!price || /(?:qwen[\d.]+-vl-|glm-4\.1v-|deepseek-vl2|kimi-k2\.6$)/i.test(id),
    ...(price && { input:price[0], output:price[1], currency:"CNY", thinking:true }),
  }
}
function model(id:string, meta:Metadata = {}): Entry {
  return { id, name:id, protocol:"openai", quick:"default", verified:true, ...meta }
}
export function initial(service:Service, s:Settings): Entry[] {
  if (service === "go") return builtins()
  const id = profile(s,service).model
  if (!id) return []
  if (service === "custom") return [{ ...model(id,{vision:s.customService.capabilities?.vision ?? true}), protocol:s.customService.protocol }]
  if (service === "zen") return [{...model(id),protocol:"anthropic",quick:"disable-thinking"}]
  return [model(id,service === "siliconflow" ? silicon(id) : {})]
}
const has = (a:unknown, item:string) => Array.isArray(a) && a.includes(item)

export function parseModels(service: Service, body:unknown, key = ""): Entry[] {
  if (service === "go" || service === "zen") {
    return parseCatalog(body,service === "zen").filter(m=>!key || !m.id.includes(key))
      .map(m => ({...m,name:key && m.name.includes(key) ? m.id : m.name, verified:service === "zen"}))
  }
  const raw = body as {data?:unknown; models?:unknown}
  const items = providers[service].local ? raw?.models : raw?.data
  if (!Array.isArray(items) || items.length > 4096) throw Error(t("catalog.format"))
  const rows = new Map<string,Entry>()
  for (const m of items) {
    const id = service === "ollama" ? m?.name : service === "lmstudio" ? m?.key : m?.id
    if (!validId(id) || key && id.includes(key) || rows.has(id)) continue
    const e = model(id)
    if (service === "openrouter") {
      const a = m.architecture
      if (!has(a?.output_modalities,"text") || !has(a?.input_modalities,"text") ||
          (m.endpoints && !has(m.endpoints,"/api/v1/chat/completions")) || id.endsWith(":batch")) continue
      e.vision = has(a.input_modalities,"image")
      const p = m.pricing
      Object.assign(e,prices(p?.prompt,p?.completion,["image","request","internal_reasoning"].some(k=>numeric(p?.[k])>0)))
      const efforts = m.reasoning?.supported_efforts
      if (m.reasoning && has(m.supported_parameters,"reasoning")) {
        e.thinking = true
        if (!m.reasoning.mandatory && has(efforts,"none")) e.quick = "none"
        else if (has(efforts,"low") || efforts === null) e.quick = "low"
      }
    } else if (service === "vercel") {
      if (m.type !== "language" || m.modalities && !has(m.modalities.output,"text")) continue
      e.vision = has(m.modalities?.input,"image") || has(m.tags,"vision")
      if (id.startsWith("openai/") && has(m.tags,"reasoning")) e.quick = "low"
      Object.assign(e,prices(m.pricing?.input,m.pricing?.output,numeric(m.pricing?.image)>0))
    } else if (service === "siliconflow") Object.assign(e,silicon(id))
    else if (service === "lmstudio") {
      if (m.type !== "llm") continue
      e.vision = m.capabilities?.vision === true
    } else if (service === "ollama") {
      if (m.remote_host || m.remote_model || /[:-]cloud(?:$|-)/i.test(id)) continue
      e.vision = false
    } else {
      if (/embed|rerank|whisper|^tts-/i.test(id)) continue
      e.vision = has(m.architecture?.input_modalities,"image") || has(m.modalities?.input,"image")
    }
    rows.set(id,e)
  }
  return [...rows.values()]
}

async function read(url:string, signal:AbortSignal, key="", anthropic=false, body?:string) {
  const headers:Record<string,string> = {}
  if (key && anthropic) {
    headers["x-api-key"] = key
    headers["anthropic-version"] = "2023-06-01"
  } else if (key) headers.Authorization = "Bearer "+key
  if (body) headers["Content-Type"] = "application/json"
  const response = await fetch(url,{ signal, redirect:"error", headers, method:body ? "POST" : "GET",body })
  if (!response.ok) throw apiError(response.status)
  if (!response.body) throw Error(t("catalog.empty"))
  const chunks:Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 8_000_000) throw Error(t("catalog.large"))
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"))
}
export async function discover(s:Settings, cancel:AbortSignal) {
  const id = s.service
  const signal = AbortSignal.any([cancel,AbortSignal.timeout(25000)])
  const {apiKey:key,model:current} = profile(s)
  if (id === "go") return (await downloadCatalog(signal)).map(m=>({...m,verified:false}))
  let url = providers[id].catalog
  if (id === "custom") {
    const endpoint = new URL(customEndpoint(s.customService))
    if (!/\/(messages|chat\/completions)\/?$/.test(endpoint.pathname)) throw Error(t("catalog.endpoint"))
    endpoint.pathname = endpoint.pathname.replace(/\/(messages|chat\/completions)\/?$/,"/models")
    url = endpoint.href
  }
  const auth = ["custom","siliconflow","lmstudio","ollama"].includes(id) ? key : ""
  const data = await read(url,signal,auth,id === "custom" && s.customService.protocol === "anthropic")
  let entries = parseModels(id,data,key)
  if (id === "ollama") {
    const available:Entry[] = []
    // Local metadata only. No model loads or completions.
    for (const e of entries.slice(0,128)) {
      const detail = await read("http://127.0.0.1:11434/api/show",signal,key,false,JSON.stringify({model:e.id}))
      if (!has(detail.capabilities,"completion") || detail.remote_host || detail.remote_model) continue
      e.vision = has(detail.capabilities,"vision")
      available.push(e)
    }
    entries = available
  }
  if (id === "custom") {
    const selected = entries.find(e=>e.id === current)
    if (selected) selected.vision = s.customService.capabilities?.vision ?? true
    else entries.unshift(...initial(id,s))
    for (const e of entries) e.protocol = s.customService.protocol
  }
  if (!entries.length) throw Error(t("catalog.none"))
  return entries
}

export async function connection(s:Settings, cancel:AbortSignal) {
  const service = s.service
  const p = providers[service]
  const key = profile(s).apiKey
  const signal = AbortSignal.any([cancel,AbortSignal.timeout(12000)])
  if (!p.quota) {
    if (service === "custom" || p.local) await discover(s,signal)
    else await read(p.catalog,signal)
    return p.local || service === "custom" ? t("catalog.reachable") : t("catalog.public")
  }
  const body = await read(p.quota,signal,key)
  const amount = (v:unknown) => Number.isFinite(numeric(v)) ? numeric(v).toFixed(2) : t("quota.unknown")
  if (service === "go") return t("quota.go", { amount:
    ["rolling","weekly","monthly"].map(k=>amount(body.usage?.[k]?.percent)+"%").join(" / ") })
  if (service === "openrouter") return body.data?.limit_remaining == null
    ? t("quota.noLimit") : t("quota.remaining", { amount:amount(body.data.limit_remaining) })
  if (service === "vercel") return t("quota.team", { amount:amount(body.balance) })
  return t("quota.account", { amount:amount(body.data?.totalBalance ?? body.data?.balance) })
}
