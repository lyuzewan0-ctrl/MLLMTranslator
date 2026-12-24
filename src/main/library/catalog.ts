import { t } from "../../i18n/index.mjs"
import { providers } from "../services"
import { GoModel, MODELS, QuickSetting } from "../models"

export const LIST_URL = providers.go.catalog
export interface Entry extends GoModel {
  verified: boolean
  missing?: number
  offline?: boolean
  attempted?: number
}

export function builtins(): Entry[] {
  return MODELS.map(model => ({ ...model, verified: true }))
}

export function validId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_~][a-zA-Z0-9_.~+@:/-]{0,255}$/.test(id) &&
    !id.split("/").some(p => !p || p === ".." || p === ".")
}
function label(value: unknown, id: string) {
  return typeof value === "string" && /^[\p{L}\p{N} _().+-]{1,64}$/u.test(value) ? value.trim() || id : id
}

export function metadata(item: Entry) {
  const price = (x?:number) => typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined
  return {
    ...(typeof item.vision === "boolean" && {vision:item.vision}),
    ...(item.thinking === true && {thinking:true}),
    ...(item.extra === true && {extra:true}),
    ...(price(item.input) !== undefined && price(item.output) !== undefined && {
      input:item.input,output:item.output,currency:item.currency === "CNY" ? "CNY" as const : "USD" as const,
    }),
  }
}

export function restoreEntries(data: unknown, seed = builtins()) {
  const map = new Map(seed.map(e => [e.id, e]))
  if (Array.isArray(data)) for (const e of data.slice(0, 4096)) {
    if (!validId(e?.id) || !["openai","anthropic"].includes(e.protocol) ||
        !["low","none","disable-thinking","default"].includes(e.quick)) continue
    map.set(e.id, { ...metadata(e), id: e.id, name: label(e.name, e.id), protocol: e.protocol, quick: e.quick,
      verified: e.verified === true,
      missing: Number(e.missing) || undefined, offline: e.offline === true, attempted: Number(e.attempted) || undefined })
  }
  const entries = [...map.values()]
  return entries.some(e => e.verified && !e.offline) ? entries : seed
}

export function parseCatalog(body: unknown, zen = false): GoModel[] {
  const data = (body as {data?: unknown})?.data
  if (!Array.isArray(data) || !data.length || data.length > 512) throw Error(t("catalog.invalid"))
  const result = new Map<string, GoModel>()
  for (const item of data) {
    const id = item?.id
    if (!validId(id) || item.owned_by !== "opencode" || item.type !== "chat" ||
        !Array.isArray(item.modalities?.input) || !item.modalities.input.some((x:string) => x === "image/png" || x === "text") ||
        !Array.isArray(item.modalities?.output) || !item.modalities.output.includes("text")) continue
    // Never import a URL, SDK or request parameters from a remote descriptor.
    const api = item.api
    const base = zen ? providers.zen.base : providers.go.base
    const chat = api?.["chat-completions"]?.base_url === base + "/openai/v1"
    const messages = api?.messages?.base_url === base + "/anthropic/v1"
    if (!messages && !chat) continue
    const protocol = messages && (!chat || item.recommended_api === "messages") ? "anthropic" : "openai"
    const effort = item.capabilities?.reasoning?.effort
    let quick: QuickSetting = "default"
    if (protocol === "anthropic" && item.capabilities?.reasoning?.supported) quick = "disable-thinking"
    else if (Array.isArray(effort)) {
      if (effort.includes("none")) quick = "none"
      else if (effort.includes("low")) quick = "low"
    }
    if (result.has(id)) throw Error(t("catalog.duplicate"))
    const cost = item.cost?.text
    result.set(id, { id, name:label(item.name,id), quick, protocol,
      ...(!item.modalities.input.includes("image/png") && { vision:false }),
      ...metadata({input:cost?.input?.price,output:cost?.output?.price} as Entry) })
  }
  return [...result.values()]
}

export function reconcile(entries: Entry[], incoming: GoModel[], now: number): Entry[] {
  const known = entries.filter(e => e.verified && !e.offline)
  const ids = new Set(incoming.map(m => m.id))
  if (incoming.length > 128 || known.filter(e => ids.has(e.id)).length < Math.max(1, known.length / 2)) {
    throw Error(t("catalog.changed"))
  }
  const previous = new Map(entries.map(e => [e.id, e]))
  const next: Entry[] = incoming.map(model => {
    const old = previous.get(model.id)
    if (!old || old.offline || old.protocol !== model.protocol) return { ...model, verified: false }
    return { ...old, ...model, verified:old.verified, vision:model.vision, missing:undefined }
  })
  // Keep local ordering for cold starts. Two credible lists at least six hours apart
  // must agree before removing a previously usable model.
  for (const e of entries) {
    if (ids.has(e.id) || !e.verified) continue
    const missing = e.missing ?? now
    next.push({ ...e, missing, offline: now - missing >= 6 * 3600_000 })
  }
  if (!next.some(e => e.verified && !e.offline) || next.length > 160) throw Error(t("catalog.changed"))
  const order = [...entries, ...incoming].map(e => e.id)
  return next.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id))
}

export async function downloadCatalog(signal: AbortSignal) {
  const res = await fetch(LIST_URL, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), redirect: "error" })
  if (!res.ok || !res.body) throw Error(t("catalog.unavailable"))
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > 2_000_000) throw Error(t("catalog.large"))
    chunks.push(chunk)
  }
  return parseCatalog(JSON.parse(Buffer.concat(chunks).toString("utf8")))
}
