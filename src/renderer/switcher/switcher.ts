import { t, seconds } from "../localize.js"
import type { SwitchView } from "../../shared/library"
const list = document.getElementById("list")!
const more = document.getElementById("more")!
const labels = (): Record<string,string> => ({ screen:t("task.screen"), text:t("picker.selection"), math:t("prefs.math") })
window.bridge.switcher.onView((s: SwitchView) => {
  const [scene,mode] = s.group.split(":")
  document.getElementById("title")!.textContent = labels()[scene] + " · " + t(mode === "quick" ? "mode.quick" : "mode.thinking")
  document.title = t("picker.title")
  document.getElementById("current")!.title = s.current.name
  document.getElementById("current")!.textContent = t("picker.current", { name:s.current.name })
  document.getElementById("hint")!.textContent = s.hint + "   ·   Esc "+t("selector.cancel")
  more.textContent = s.expanded ? t("picker.collapse") : t("picker.more")
  more.hidden = !s.more
  more.onclick = () => window.bridge.switcher.pick(s.session,null)
  const buttons = s.rows.map((row,i) => {
    const button = document.createElement("button")
    button.title = row.name
    button.classList.toggle("chosen",s.index === i)
    for (const text of [String(i+1),row.name,(row.pinned ? t("models.pinned")+" " : "") + (row.id === s.current.id ? t("models.current") : ""),
      row.ms === null ? t("picker.untested") : seconds(row.ms)]) {
      const span = document.createElement("span")
      span.textContent = text
      button.append(span)
    }
    button.onclick = () => window.bridge.switcher.pick(s.session,row.id)
    return button
  })
  list.replaceChildren(...buttons)
  buttons[s.index]?.scrollIntoView({ block:"nearest" })
})
