import { GoModel, MODELS, QuickSetting } from "../models"

export const LIST_URL = "https://opencode.ai/zen/go/v1/models"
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
  return typeof id === "string" && /^[a-z0-9][a-z0-9._-]{0,95}$/.test(id)
}
function label(value: unknown, id: string) {
  return typeof value === "string" && /^[\p{L}\p{N} _().+-]{1,64}$/u.test(value) ? value.trim() || id : id
}

export function restoreEntries(data: unknown) {
  const map = new Map(builtins().map(e => [e.id, e]))
  if (Array.isArray(data)) for (const e of data.slice(0, 160)) {
    if (!validId(e?.id) || !["openai","anthropic"].includes(e.protocol) ||
        !["low","none","disable-thinking","default"].includes(e.quick)) continue
    map.set(e.id, { id: e.id, name: label(e.name, e.id), protocol: e.protocol, quick: e.quick,
      verified: e.verified === true,
      missing: Number(e.missing) || undefined, offline: e.offline === true, attempted: Number(e.attempted) || undefined })
  }
  const entries = [...map.values()]
  return entries.some(e => e.verified && !e.offline) ? entries : builtins()
}

export function parseCatalog(body: unknown): GoModel[] {
  const data = (body as {data?: unknown})?.data
  if (!Array.isArray(data) || !data.length || data.length > 512) throw Error("清单格式异常")
  const result = new Map<string, GoModel>()
  for (const item of data) {
    const id = item?.id
    if (!validId(id) || item.owned_by !== "opencode" || item.type !== "chat" ||
        !Array.isArray(item.modalities?.input) || !item.modalities.input.includes("image/png") ||
        !Array.isArray(item.modalities?.output) || !item.modalities.output.includes("text")) continue
    // Never import a URL, SDK or request parameters from a remote descriptor.
    const api = item.api
    const chat = api?.["chat-completions"]?.base_url === "https://opencode.ai/inference/go/openai/v1"
    const messages = api?.messages?.base_url === "https://opencode.ai/inference/go/anthropic/v1"
    if (!messages && !chat) continue
    const protocol = messages && (!chat || item.recommended_api === "messages") ? "anthropic" : "openai"
    const effort = item.capabilities?.reasoning?.effort
    let quick: QuickSetting = "default"
    if (protocol === "anthropic") quick = "disable-thinking"
    else if (Array.isArray(effort)) {
      if (effort.includes("none")) quick = "none"
      else if (effort.includes("low")) quick = "low"
    }
    if (result.has(id)) throw Error("清单中有重复模型")
    result.set(id, { id, name: label(item.name, id), quick, protocol })
  }
  return [...result.values()]
}

export function reconcile(entries: Entry[], incoming: GoModel[], now: number): Entry[] {
  const known = entries.filter(e => e.verified && !e.offline)
  const ids = new Set(incoming.map(m => m.id))
  if (incoming.length > 128 || known.filter(e => ids.has(e.id)).length < Math.max(1, known.length / 2)) {
    throw Error("清单变化异常")
  }
  const previous = new Map(entries.map(e => [e.id, e]))
  const next: Entry[] = incoming.map(model => {
    const old = previous.get(model.id)
    if (!old || old.offline || old.protocol !== model.protocol) return { ...model, verified: false }
    return { ...old, missing: undefined }
  })
  // Keep local ordering for cold starts. Two credible lists at least six hours apart
  // must agree before removing a previously usable model.
  for (const e of entries) {
    if (ids.has(e.id) || !e.verified) continue
    const missing = e.missing ?? now
    next.push({ ...e, missing, offline: now - missing >= 6 * 3600_000 })
  }
  if (!next.some(e => e.verified && !e.offline) || next.length > 160) throw Error("清单变化异常")
  const order = [...entries, ...incoming].map(e => e.id)
  return next.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id))
}

export async function downloadCatalog(signal: AbortSignal) {
  const res = await fetch(LIST_URL, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), redirect: "error" })
  if (!res.ok || !res.body) throw Error("清单暂不可用")
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > 2_000_000) throw Error("清单过大")
    chunks.push(chunk)
  }
  return parseCatalog(JSON.parse(Buffer.concat(chunks).toString("utf8")))
}
