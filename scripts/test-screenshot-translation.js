require("../dist/i18n/index.mjs").setLocale("zh-CN")
// Run after npm run build: node --test scripts/test-screenshot-translation.js
const assert = require("node:assert/strict")
const { test } = require("node:test")
const { translateScreenshot } = require("../dist/main/api")
const { BUILTIN_SOURCE_LANGUAGES, BUILTIN_TARGET_LANGUAGES } = require("../dist/main/languages")

function translate(model, opts = {}) {
  return translateScreenshot("test-image", BUILTIN_SOURCE_LANGUAGES[0], BUILTIN_TARGET_LANGUAGES[0], { apiKey: "test", model, ...opts })
}

const answer = {
  detected_language: "English",
  recognized: 'Stage 3 × {D_100, D_1k}\n• Verification: "~1e-7" ✅\n'.repeat(40),
  translated: '阶段 3 × {D_100, D_1k}\n• 验证：“~1e-7” ✅\n'.repeat(40),
}

test("a long screenshot response preserves both fields and honors explicit token limits", async (t) => {
  const budgets = []
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    budgets.push(JSON.parse(init.body).max_tokens)
    return Response.json({ content: [{ type: "text", text: "```json\n" + JSON.stringify(answer) + "\n```" }] })
  })
  const result = await translate("qwen3.7-plus")
  assert.equal(result.recognized, answer.recognized)
  assert.equal(result.translated, answer.translated)
  await translate("qwen3.7-plus", { maxTokens: 2048 })
  assert.ok(budgets[0] > 1024)
  assert.equal(budgets[1], 2048)
})

test("both providers report a token cutoff instead of displaying the response as OCR", async (t) => {
  const partial = JSON.stringify(answer).slice(0, -80)
  t.mock.method(globalThis, "fetch", async (url) => url.endsWith("/messages")
    ? Response.json({ stop_reason: "max_tokens", content: [{ type: "text", text: partial }] })
    : Response.json({ choices: [{ finish_reason: "length", message: { content: partial } }] }))
  for (const model of ["qwen3.7-plus", "kimi-k2.7-code"]) {
    await assert.rejects(translate(model), /输出上限/)
  }
})

test("malformed, incomplete and wrongly typed screenshot results never populate the editor", async (t) => {
  let content
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content } }] }))
  for (content of [JSON.stringify(answer).slice(0, -20), "plain text", "{}", '{"recognized":3,"translated":"译文"}', '{"recognized":"source"}', '{"recognized":"source","translated":""}']) {
    await assert.rejects(translate("kimi-k2.7-code"), /API 未返回/)
  }
  content = '{"detected_language":"unknown","recognized":"","translated":""}'
  const blank = await translate("kimi-k2.7-code")
  assert.equal(blank.recognized, "")
  assert.equal(blank.translated, "")
})
