import { t } from "../i18n/index.mjs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { translateScreenshot, translateText } from "./api"
import { BUILTIN_SOURCE_LANGUAGES, BUILTIN_TARGET_LANGUAGES } from "./languages"
import { CustomService, customEndpoint } from "./services"

export async function probeService(config: CustomService) {
  const options = {
    apiKey: config.apiKey, model: config.model, protocol: config.protocol,
    endpoint: customEndpoint(config), custom: true, quickMode: true,
  }
  const source = BUILTIN_SOURCE_LANGUAGES[0]
  const target = BUILTIN_TARGET_LANGUAGES.find(language => language.id === "zh")!
  const [text, vision] = await Promise.allSettled([
    (async () => {
      const result = await translateText("The door code is 7314.", source, target, options)
      if (!result.translated.includes("7314") || !/\p{Script=Han}/u.test(result.translated)) {
        throw new Error(t("probe.text"))
      }
    })(),
    (async () => {
      const png = await readFile(path.join(__dirname, "../../assets/service-probe.png"))
      const result = await translateScreenshot(png.toString("base64"), source, target, options)
      if (!/open\s*42/i.test(result.recognized)) throw new Error(t("probe.image"))
    })(),
  ])
  // Keep remote errors transient and avoid displaying a reflected API key.
  function detail(result: PromiseSettledResult<unknown>): string {
    if (result.status === "fulfilled") return ""
    const message = result.reason instanceof Error ? result.reason.message : t("probe.failed")
    return config.apiKey ? message.replaceAll(config.apiKey, "••••") : message
  }
  return { text: text.status === "fulfilled", vision: vision.status === "fulfilled",
    textError: detail(text), visionError: detail(vision) }
}
