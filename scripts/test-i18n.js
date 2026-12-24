const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const i18n = require("../dist/i18n/index.mjs")
const { BUILTIN_TARGET_LANGUAGES: targets, languagePromptName } = require("../dist/main/languages")
const { ApiFailure, apiError } = require("../dist/main/api")
const { failure } = require("../dist/main/library/benchmark")

test("regional system tags, overrides and first-run translation directions", () => {
  for (const [tag, ui, target] of [
    ["zh_Hans_CN.UTF-8","zh-CN","zh"], ["zh-Hant-TW","zh-CN","zh"],
    ["zh-HK","zh-CN","zh"], ["en-GB","en","en"], ["fr-CA","en","fr"],
    ["ko-KR","en","ko"], ["ja","en","ja"], ["de-DE","en","en"],
    ["C","en","en"], ["","en","en"], ["zh??","en","en"],
  ]) {
    assert.equal(i18n.resolveLocale("system", tag), ui)
    assert.equal(i18n.initialTarget(tag, targets), target)
    assert.equal(i18n.resolveLocale("en", tag), "en")
    assert.equal(i18n.resolveLocale("zh-CN", tag), "zh-CN")
  }
  assert.equal(i18n.preference("__proto__"), "system")
  assert.equal(i18n.preference(42), "system")
})

test("every catalog matches the English keys, parameters and locale plural forms", () => {
  const { catalogs, names } = i18n
  const slots = text => [...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort()
  assert.deepEqual(Object.keys(names).sort(), Object.keys(catalogs).sort())
  for (const [tag, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(catalogs.en).sort())
    for (const [key, msg] of Object.entries(catalog)) {
      const base = catalogs.en[key]
      const id = tag+" "+key
      assert.equal(typeof msg, typeof base, id)
      if (typeof msg !== "string") {
        assert.deepEqual(Object.keys(msg).sort(), new Intl.PluralRules(tag).resolvedOptions().pluralCategories.sort(), id)
      }
      for (const text of typeof msg === "string" ? [msg] : Object.values(msg)) {
        assert(text.trim() && !/[{}]/.test(text.replace(/\{\w+\}/g,"")), id)
        assert.deepEqual(slots(text), slots(base.other ?? base), id)
        if (tag === "en") assert(!/\p{Script=Han}/u.test(text),id)
      }
    }
  }
})

test("static HTML keys exist and UI code has no inline Chinese copy", () => {
  const root = path.resolve(__dirname, "../src")
  for (const file of fs.readdirSync(root, { recursive:true })) {
    if (!/\.(ts|html)$/.test(file) || /[\\/](languages|benchmark)\.ts$/.test(file)) continue
    const source = fs.readFileSync(path.join(root,file),"utf8")
    assert(!/\p{Script=Han}/u.test(source), file)
    for (const [,key] of source.matchAll(/data-i18n-[\w-]+="([^"]+)"/g)) {
      assert.equal(typeof i18n.catalogs.en[key],"string",file+" "+key)
      assert(!i18n.catalogs.en[key].includes("{"), key)
    }
  }
})

test("plurals, fallback and interpolation are safe for literal input", () => {
  i18n.setLocale("en")
  assert.equal(i18n.t("models.count",{count:1}), "1 model")
  assert.equal(i18n.t("models.count",{count:2}), "2 models")
  const name = '<b>$& {name} 中文</b>'
  assert.equal(i18n.t("service.recommend",{name}),"Suggested: "+name)
  i18n.setLocale("zh-CN")
  const zh = i18n.catalogs["zh-CN"]
  const original = zh["common.save"]
  try {
    delete zh["common.save"]
    assert.equal(i18n.t("common.save"),"Save")
  } finally { zh["common.save"] = original }
})

test("UI locale never changes prompts, custom labels or benchmark outcomes", () => {
  for (const tag of ["en","zh-CN"]) {
    i18n.setLocale(tag)
    assert.equal(languagePromptName(targets[0]), "Simplified Chinese")
    assert.equal(i18n.languageName(targets[0]),tag==="en"?"Simplified Chinese":"简体中文")
    assert.equal(i18n.languageName({...targets[0],name:"Personal"}),"Personal")
    assert.equal(failure(new ApiFailure("api.timeout")), "timeout")
    assert.equal(failure(new ApiFailure("api.json")), "invalid")
    assert.equal(failure(new ApiFailure("api.empty")), "invalid")
    assert.equal(apiError(401).status,401)
    assert.match(apiError(401).message,/401/)
    assert.match(apiError(401).message,tag==="en"?/Authentication/:/认证/)
  }
})
