const fs = require("fs")
const path = require("path")

const root = path.join(__dirname, "..")
const src = path.join(root, "src")
const dist = path.join(root, "dist")

function copyDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name)
    const d = path.join(destDir, entry.name)
    if (entry.isDirectory()) {
      copyDir(s, d)
    } else if (/\.(html|css|svg|png|ico|ps1)$/i.test(entry.name)) {
      fs.copyFileSync(s, d)
    }
  }
}

copyDir(path.join(src, "renderer"), path.join(dist, "renderer"))
copyDir(path.join(src, "native"), path.join(dist, "native"))

const assetsSrc = path.join(root, "assets")
const assetsDest = path.join(dist, "assets")
if (fs.existsSync(assetsSrc)) copyDir(assetsSrc, assetsDest)

for (const file of ["test-text.png", "maintenance.png"]) {
  fs.copyFileSync(path.join(root, "test", file), path.join(assetsDest, file))
}

const katexDir = path.dirname(require.resolve("katex/dist/katex.min.js"))
const vendor = path.join(dist, "renderer", "math", "katex")
fs.mkdirSync(vendor, { recursive: true })
for (const file of ["katex.min.js", "katex.min.css", "contrib/auto-render.min.js"]) {
  fs.copyFileSync(path.join(katexDir, file), path.join(vendor, path.basename(file)))
}
fs.cpSync(path.join(katexDir, "fonts"), path.join(vendor, "fonts"), { recursive: true })

console.log("assets copied")
