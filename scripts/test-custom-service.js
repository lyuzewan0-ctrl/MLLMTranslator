// Run after npm run build: node --test scripts/test-custom-service.js
const assert = require("node:assert/strict")
const { test } = require("node:test")
const { once } = require("node:events")
const fs = require("node:fs")
const http = require("node:http")
const os = require("node:os")
const path = require("node:path")
const vm = require("node:vm")
const Conf = require("conf")
const { activeService } = require("../dist/main/services")
const { DEFAULT_MODEL, GO_ENDPOINTS } = require("../dist/main/models")
const { probeService } = require("../dist/main/probe")
const { translateText, translateScreenshot } = require("../dist/main/api")
const { BUILTIN_SOURCE_LANGUAGES, BUILTIN_TARGET_LANGUAGES } = require("../dist/main/languages")

// Use the same file-backed store as electron-store, with an isolated user data directory.
function openStore(dir) {
  class LocalStore extends Conf {
    constructor({ name, defaults }) { super({ cwd: dir, configName: name, defaults }) }
  }
  const store = {}
  const credentials = {}
  const safeStorage = {
    isEncryptionAvailable:()=>true, getSelectedStorageBackend:()=>"gnome_libsecret",
    encryptString:value=>Buffer.from("fixture:"+value), decryptString:value=>value.toString().slice(8),
  }
  vm.runInNewContext(fs.readFileSync(require.resolve("../dist/main/credentials"),"utf8"), {
    exports:credentials,process,Buffer,structuredClone,
    require:id=>id==="electron" ? {safeStorage} : require("../dist/main/"+id),
  })
  vm.runInNewContext(fs.readFileSync(require.resolve("../dist/main/store"), "utf8"), {
    structuredClone, exports: store, require: id => id === "./credentials" ? credentials : id === "electron-store" ? LocalStore : require("../dist/main/" + id),
  })
  return store
}

test("legacy Go and custom profiles survive save and restart with their shortcuts and credentials", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mmtranslator-store-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, "settings.json")
  const old = { model: "minimax-m3", goApiKey: "old-key", currentTargetId: "ja",
    shortcuts: { screenshot: "Alt+J", selection: "" }, math: { outputFormat: "tex" } }
  for (const endpoint of ["", GO_ENDPOINTS.anthropic, "https://local.example/v1/chat/completions",
    "https://local.example/v1/messages"]) {
    fs.writeFileSync(file, JSON.stringify({ ...old, endpoint }))
    const store = openStore(dir)
    const custom = endpoint.startsWith("https://local.example")
    const config = store.getSettings()
    assert.equal(config.service, custom ? "custom" : "go")
    assert.equal(config.goApiKey, custom ? "" : old.goApiKey)
    assert.equal(config.model, custom ? DEFAULT_MODEL : old.model)
    assert(!fs.readFileSync(file,"utf8").includes(old.goApiKey))
    const service = activeService(config)
    assert.equal(service.endpoint, endpoint || GO_ENDPOINTS.anthropic)
    assert.equal(service.protocol, endpoint.endsWith("completions") ? "openai" : "anthropic")
    assert.equal(service.apiKey, old.goApiKey)
    assert.equal(service.model, old.model)
    assert.equal(config.uiLanguage, "system")
    store.setSettings({ currentSourceId: "en" })
    const before = JSON.parse(fs.readFileSync(file, "utf8"))
    store.setLanguage("en")
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {...before,uiLanguage:"en"})
    const next = openStore(dir).getSettings()
    assert.equal(next.uiLanguage, "en")
    assert.deepEqual(activeService(next), service)
    assert.equal(next.shortcuts.screenshot, "Alt+J")
    assert.equal(next.shortcuts.selection, "")
    assert.equal(next.shortcuts.math, "Alt+M")
    assert.equal(next.currentTargetId, "ja")
    assert.equal(next.math.outputFormat, "tex")
    if (custom) {
      const go = store.setSettings({ service: "go", goApiKey: "independent-go-key" })
      assert.equal(activeService(go).apiKey, "independent-go-key")
      assert.deepEqual(activeService(store.setSettings({ service: "custom" })), service)
    }
  }
})

test("Chat Completions text and vision services translate and report independently", async t => {
  const png = fs.readFileSync(path.join(__dirname, "../assets/service-probe.png")).toString("base64")
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks))
    const content = body.messages[0].content
    const image = Array.isArray(content)
    const prefix = req.url.split("/")[1]
    const valid = req.url.endsWith("/v1/chat/completions") &&
      req.headers.authorization === "Bearer custom-key" && body.model === "minimax-m3" &&
      !("thinking" in body || "reasoning_effort" in body || "temperature" in body) &&
      !req.headers["x-opencode-session"] &&
      (image ? content[1]?.image_url?.url === "data:image/png;base64," + png : typeof content === "string")
    if (!valid || (image && prefix === "text")) {
      res.writeHead(400).end(JSON.stringify({ error: { message: "Unsupported request" } }))
      return
    }
    const result = image
      ? { recognized: prefix === "blind" ? "unrelated" : "OPEN 42", translated: "开放 42" }
      : { translated: content.includes("7314") ? "门禁码是 7314。" : "早上好。" }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(result) } }] }))
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => new Promise(resolve => server.close(resolve)))
  const langs = [BUILTIN_SOURCE_LANGUAGES[0], BUILTIN_TARGET_LANGUAGES[0]]
  for (const profile of ["text", "vision", "blind"]) {
    const config = { endpoint: "http://127.0.0.1:" + server.address().port + "/" + profile + "/v1",
      apiKey: "custom-key", model: "minimax-m3", protocol: "openai" }
    const options = { ...activeService({ service: "custom", customService: config }), quickMode: true }
    const result = await probeService(config)
    assert.equal(result.text, true, result.textError)
    assert.equal(result.vision, profile === "vision", result.visionError)
    const text = await translateText("Good morning.", ...langs, options)
    assert.equal(text.recognized, "Good morning.")
    assert.equal(text.translated, "早上好。")
    if (profile === "vision") {
      const screenshot = await translateScreenshot(png, ...langs, options)
      assert.equal(screenshot.recognized, "OPEN 42")
      assert.equal(screenshot.translated, "开放 42")
    }
  }
})

test("a new system target is saved once and UI changes do not change direction", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mmtranslator-language-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  let store = openStore(dir)
  store.initializeLanguage("fr-CA")
  assert.equal(store.getSettings().currentTargetId, "fr")
  store = openStore(dir)
  store.initializeLanguage("ja-JP")
  assert.equal(store.getSettings().currentTargetId, "fr")
  assert.equal(store.getSettings().currentSourceId, "auto")
  store.setLanguage("en")
  const loaded = openStore(dir).getSettings()
  assert.equal(loaded.uiLanguage, "en")
  assert.equal(loaded.currentTargetId, "fr")
  assert.equal(store.resetSettings().currentTargetId, "ja")
  fs.writeFileSync(path.join(dir,"settings.json"), JSON.stringify({ service:"go" }))
  assert.equal(openStore(dir).getSettings().currentTargetId, "zh")
})
