import { contextBridge, ipcRenderer } from "electron"

const api = {
  language: {
    current: process.argv.find(arg => arg.startsWith("--ui-locale="))?.split("=")[1] ?? "en",
    onChanged: (cb: (tag: string, provider?: string) => void) => {
      ipcRenderer.on("language:changed", (_, tag, provider) => cb(tag, provider))
    },
    set: (value: string) => ipcRenderer.invoke("language:set", value),
  },
  library: {
    action: (action: unknown) => ipcRenderer.invoke("library:action",action),
    onChanged: (cb: () => void) => ipcRenderer.on("library:changed", () => cb()),
    onOpen: (cb: () => void) => ipcRenderer.on("library:open", () => cb()),
  },
  switcher: {
    pick: (session:number, id:string | null) => ipcRenderer.send("switch:pick",session,id),
    onView: (cb: (view:unknown) => void) => ipcRenderer.on("switch:view", (_,view) => cb(view)),
  },
  screenshot: {
    submit: (rect: {
      x: number
      y: number
      width: number
      height: number
      displayId?: string
    }) => ipcRenderer.sendSync("screenshot:submit", rect),
    cancel: () => ipcRenderer.send("screenshot:cancel"),
    onReset: (cb: (provider:string) => void) =>
      ipcRenderer.on("screenshot:reset", (_,provider) => cb(provider)),
  },
  overlay: {
    close: () => ipcRenderer.send("overlay:close"),
    copy: (text: string) => ipcRenderer.send("overlay:copy", text),
    translate: (input: { sessionId: number; text: string; sourceId: string; targetId: string }) =>
      ipcRenderer.invoke("overlay:translate", input),
  },
  math: {
    close: () => ipcRenderer.send("math:close"),
    copy: (text: string) => ipcRenderer.send("math:copy", text),
    save: (content: string, format: string) =>
      ipcRenderer.invoke("math:save", content, format),
    setFormat: (format: string) => ipcRenderer.send("math:set-format", format),
    onResult: (
      cb: (r: {
        imageBase64?: string
        markdown: string
        latex: string
        loading?: boolean
        error?: string
        defaultFormat?: string
      }) => void,
    ) => ipcRenderer.on("math:result", (_e, r) => cb(r)),
  },
  settings: {
    checkShortcuts: (shortcuts: unknown) => ipcRenderer.invoke("settings:check-shortcuts", shortcuts),
    connect: (config: unknown) => ipcRenderer.invoke("settings:connect", config),
    onChanged: (cb:()=>void) => { ipcRenderer.on("settings:changed",cb) },
    get: () => ipcRenderer.invoke("settings:get"),
    set: (patch: unknown) => ipcRenderer.invoke("settings:set", patch),
    reset: () => ipcRenderer.invoke("settings:reset"),
  },
  openExternal: (service:string) => ipcRenderer.send("open-external",service),
  onOverlayResult: (
    cb: (r: {
      sessionId: number
      sourceLanguages: { id: string; name: string; english: string }[]
      targetLanguages: { id: string; name: string; english: string }[]
      sourceId: string
      targetId: string
      autoTranslate?: boolean
      detected: string
      recognized: string
      translated: string
      sourceLabel: string
      targetLabel: string
      loading?: boolean
      error?: string
    }) => void,
  ) => ipcRenderer.on("overlay:result", (_e, r) => cb(r)),
}

contextBridge.exposeInMainWorld("bridge", api)
