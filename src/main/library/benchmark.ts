import { readFileSync } from "node:fs"
import path from "node:path"
import { parseMath, translateScreenshot, translateText, VisionCallOpts } from "../api"
import { BUILTIN_SOURCE_LANGUAGES, BUILTIN_TARGET_LANGUAGES } from "../languages"
import { GoModel } from "../models"
import type { Group, Outcome, Sample } from "../../shared/library"

export type Fixture = Exclude<Sample["fixture"], "live">
export const fixtures = {
  short: {
    file: "test-text.png",
    source: "Hello World This is a test image",
    expected: [/世界/, /测试|试验/, /图|像|片/],
  },
  long: {
    file: "maintenance.png",
    source: "Maintenance starts at 09:30 on Friday. Save your work before the update begins. The service will be unavailable for 15 minutes.",
    expected: [/(星期|周|礼拜)五/, /0?9[:：]30|九点半/, /维护|检修/, /保存/, /15|十五/, /分钟/, /不可用|无法|中断|暂停|停止|关闭/],
  },
  text: { source: "The door code is 7314. Keep it secret.", expected: [/7314/, /密码|门禁码|口令|门码/, /保密|泄露|透露|告诉|公开/] },
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
export function accurate(kind: Exclude<Fixture,"math">, recognized: string, translated: string) {
  const test = fixtures[kind]
  return normalize(recognized) === normalize(test.source) && translated.length < 500 &&
    test.expected.every(pattern => pattern.test(translated))
}

export function mathAccurate(markdown: string, latex: string) {
  const matches = (s: string) => {
    const compact = s.replace(/\\(?:quad|qquad|,|;|!| )|[\s&{}]/g, "").replaceAll("−","-")
    return /x\^2\+y\^2=25(?!\d)/.test(compact) && /2x-3y=7(?!\d)/.test(compact)
  }
  return /\$[^$]+\$|\\\[|\\\(/.test(markdown) && latex.includes("\\begin{document}") &&
    latex.includes("\\end{document}") && matches(markdown) && matches(latex)
}

export function failure(error: unknown): Outcome {
  const message = error instanceof Error ? error.message : ""
  if (/超时/.test(message)) return "timeout"
  return /未返回有效译文|输出上限|无效的 JSON/.test(message) ? "invalid" : "error"
}

export async function benchmark(model: GoModel, group: Group, kind: Fixture, apiKey: string, signal: AbortSignal, options?: VisionCallOpts) {
  const timeout = AbortSignal.timeout(group.endsWith(":quick") ? 25000 : 45000)
  const opts: VisionCallOpts = {
    model:model.id, protocol:model.protocol, apiKey, ...options, maxTokens:1024, quickMode: group.endsWith(":quick"),
    quickSetting: model.quick, signal: AbortSignal.any([signal, timeout]),
  }
  const source = BUILTIN_SOURCE_LANGUAGES[0]
  const target = BUILTIN_TARGET_LANGUAGES[0]
  const image = kind === "text" ? "" : readFileSync(path.join(__dirname, "../../assets",
    kind === "math" ? "math-probe.png" : fixtures[kind].file), "base64")
  const start = performance.now()
  let result: Outcome
  let status = 0
  let network = false
  try {
    if (kind === "math") {
      const answer = await parseMath(image, opts)
      result = mathAccurate(answer.markdown, answer.latex) ? "ok" : "invalid"
    } else {
      const answer = kind === "text" ? await translateText(fixtures.text.source, source, target, opts)
        : await translateScreenshot(image, source, target, opts)
      result = accurate(kind, answer.recognized, answer.translated) ? "ok" : "invalid"
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : ""
    status = Number(/^API error \((\d+)\)/.exec(message)?.[1] ?? 0)
    network = message.startsWith("API 请求失败")
    result = timeout.aborted ? "timeout" : failure(err)
  }
  const sample: Sample = { id: model.id, group, fixture: kind, result, at: Date.now(), ms: Math.round(performance.now() - start) }
  return { sample, status, network }
}
