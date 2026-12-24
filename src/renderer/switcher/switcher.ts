import type { SwitchView } from "../../shared/library"
const list = document.getElementById("list")!
const more = document.getElementById("more")!
const labels: Record<string,string> = { screen:"截图翻译", text:"划词翻译", math:"数学解析" }
window.bridge.switcher.onView((s: SwitchView) => {
  const [scene,mode] = s.group.split(":")
  document.getElementById("title")!.textContent = labels[scene] + (mode === "quick" ? " · 快速" : " · 思考")
  document.getElementById("current")!.textContent = "当前 " + s.current.name
  document.getElementById("hint")!.textContent = s.hint + "   ·   Esc 取消"
  more.textContent = s.expanded ? "收起  ↑" : "更多模型与收藏  ›"
  more.hidden = !s.more
  more.onclick = () => window.bridge.switcher.pick(s.session,null)
  const buttons = s.rows.map((row,i) => {
    const button = document.createElement("button")
    button.title = row.name
    button.classList.toggle("chosen",s.index === i)
    for (const text of [String(i+1),row.name,(row.pinned ? "置顶 " : "") + (row.id === s.current.id ? "当前" : ""),
      row.ms === null ? "待测" : (row.ms/1000).toFixed(2)+" 秒"]) {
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
