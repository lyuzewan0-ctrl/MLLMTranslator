import { t, onLocale } from "../localize.js"
export {}

console.log("[selector:js] selector script loaded")

const sel = document.getElementById("sel") as HTMLDivElement
const size = document.getElementById("size") as HTMLDivElement
const hint = document.getElementById("hint") as HTMLDivElement

let startScreenX = 0
let startScreenY = 0
let dragging = false
let submitting = false

function toClient(sx: number, sy: number) {
  return { x: sx - window.screenX, y: sy - window.screenY }
}

function resetSelection() {
  dragging = false
  submitting = false
  sel.hidden = size.hidden = true
  hint.hidden = false
}

function draw(sx0: number, sy0: number, sx1: number, sy1: number) {
  const a = toClient(Math.min(sx0, sx1), Math.min(sy0, sy1))
  const b = toClient(Math.max(sx0, sx1), Math.max(sy0, sy1))
  sel.style.left = `${a.x}px`
  sel.style.top = `${a.y}px`
  sel.style.width = `${b.x - a.x}px`
  sel.style.height = `${b.y - a.y}px`
  size.textContent = `${b.x - a.x} × ${b.y - a.y}`
  size.style.left = `${a.x}px`
  size.style.top = `${Math.max(0, a.y - 22)}px`
}

document.addEventListener("mousedown", (e) => {
  if (submitting) {
    e.preventDefault()
    e.stopImmediatePropagation()
    return
  }
  if (e.button !== 0) return
  console.log("[selector:js] mousedown", e.screenX, e.screenY)
  dragging = true
  startScreenX = e.screenX
  startScreenY = e.screenY
  sel.hidden = size.hidden = false
  hint.hidden = true
  draw(startScreenX, startScreenY, startScreenX, startScreenY)
})

document.addEventListener("mousemove", (e) => {
  if (!dragging) return
  draw(startScreenX, startScreenY, e.screenX, e.screenY)
})

document.addEventListener("mouseup", (e) => {
  if (!dragging) return
  dragging = false
  const x0 = Math.min(startScreenX, e.screenX)
  const y0 = Math.min(startScreenY, e.screenY)
  const w = Math.abs(e.screenX - startScreenX)
  const h = Math.abs(e.screenY - startScreenY)
  if (w < 4 || h < 4) {
    resetSelection()
    return
  }
  console.log("[selector:js] submit rect", x0, y0, w, h)
  submitting = true
  window.bridge.screenshot.submit({ x: x0, y: y0, width: w, height: h })
  console.log("[selector:js] submitted")
})

document.addEventListener("keydown", (e) => {
  if (submitting) {
    e.preventDefault()
    e.stopImmediatePropagation()
    return
  }
  if (e.key === "Escape") window.bridge.screenshot.cancel()
})

document.addEventListener("contextmenu", (e) => e.preventDefault())

document.addEventListener("wheel", (e) => {
  if (!submitting) return
  e.preventDefault()
  e.stopImmediatePropagation()
}, { capture: true, passive: false })

document.addEventListener("auxclick", (e) => {
  if (!submitting) return
  e.preventDefault()
  e.stopImmediatePropagation()
}, { capture: true })

let destination = ""
function updateProvider() {
  document.getElementById("provider")!.textContent = destination ? t("selector.send", { name:destination }) : ""
}
onLocale(name => {
  if (name) destination = name
  updateProvider()
})
window.bridge.screenshot.onReset(provider=>{
  destination = provider
  updateProvider()
  resetSelection()
})
