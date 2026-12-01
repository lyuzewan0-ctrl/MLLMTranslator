// Run after npm run build: electron scripts/test-math-preview.js
const { app, BrowserWindow, ipcMain } = require("electron")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "mmtranslator-preview-")))
const timeout = setTimeout(() => { console.error("Math preview test timed out"); app.exit(1) }, 20000)

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 880, height: 640,
    webPreferences: { preload: require.resolve("../dist/preload/preload"), sandbox: true, contextIsolation: true },
  })
  let copied, saved
  ipcMain.on("math:copy", (_event, source) => { copied = source })
  ipcMain.handle("math:save", (_event, source, format) => { saved = { source, format }; return "test" })
  await win.loadFile(path.join(__dirname, "../dist/renderer/math/index.html"))
  const imageBase64 = fs.readFileSync(path.join(__dirname, "../assets/service-probe.png")).toString("base64")
  const mdFormula = "\\frac{x_i^2}{\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}}"
  const texFormula = "\\frac{y_j^3}{\\begin{bmatrix}4&3\\\\2&1\\end{bmatrix}}"
  const markdown = "原式\n$$" + mdFormula + "$$\n"
  const latex = "\\documentclass{article}\n\\begin{document}\n\\[" + texFormula + "\\]\n\\end{document}\n"
  win.webContents.send("math:result", { imageBase64, markdown, latex, defaultFormat: "md" })
  for (const [format, source, formula] of [["md", markdown, mdFormula], ["tex", latex, texFormula]]) {
    const view = await win.webContents.executeJavaScript('(' + (async (format) => {
      document.querySelector('[data-format="' + format + '"]').click()
      const image = document.getElementById("original")
      await image.decode()
      await document.fonts.ready
      const preview = document.getElementById("preview")
      document.getElementById("copyBtn").click()
      document.getElementById("saveBtn").click()
      return {
        code: document.getElementById("code").textContent,
        formula: preview.querySelector("annotation")?.textContent,
        fraction: !!preview.querySelector("mfrac"), matrix: !!preview.querySelector("mtable"),
        scripts: !!preview.querySelector("msubsup"), imageSrc: image.src,
        sideBySide: image.getBoundingClientRect().right <= preview.getBoundingClientRect().left,
      }
    }).toString() + ')("' + format + '")')
    assert.equal(view.code, source)
    assert.equal(view.formula, formula)
    assert.ok(view.fraction && view.matrix && view.scripts && view.sideBySide)
    assert.equal(view.imageSrc, "data:image/png;base64," + imageBase64)
    assert.equal(copied, source)
    assert.deepEqual(saved, { source, format })
  }
  win.webContents.send("math:result", { imageBase64, markdown: "", latex: texFormula, defaultFormat: "tex" })
  assert.equal(await win.webContents.executeJavaScript('document.querySelector("#preview annotation")?.textContent'), texFormula)
  win.webContents.send("math:result", { markdown: "", latex: "", error: "capture failed" })
  assert.ok(await win.webContents.executeJavaScript(
    'document.getElementById("original").hidden && !document.getElementById("preview").textContent && document.getElementById("copyBtn").disabled'
  ))
  clearTimeout(timeout)
  console.log("PASS: both formats render their own formula beside the screenshot and copy/save the exact source.")
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
