import { t } from "../i18n/index.mjs"
import { execFile } from "node:child_process"
import path from "node:path"

/** Copy before focusing the overlay. The helper verifies a fresh clipboard write. */
export async function captureSelectedText(): Promise<string> {
  if (process.platform !== "win32") {
    throw new Error(t("selection.platform"))
  }
  const script = path.join(__dirname, "..", "native", "selection.ps1")
    .replace(/app\.asar([\\/])/, "app.asar.unpacked$1")
  const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  return new Promise((resolve, reject) => {
    execFile(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", script], {
      windowsHide: true, timeout: 15_000, maxBuffer: 1024 * 1024, encoding: "utf8",
    }, (error, stdout) => {
      const fail = () => reject(new Error(t("selection.empty")))
      if (error) { fail(); return }
      try {
        const result = JSON.parse(stdout.replace(/^\uFEFF/, "").trim()) as { text?: unknown; reason?: unknown }
        if (typeof result.text !== "string" || !result.text.trim()) {
          console.warn("[selection] no text:", typeof result.reason === "string" ? result.reason : "unknown")
          fail(); return
        }
        resolve(result.text)
      } catch { fail() }
    })
  })
}
