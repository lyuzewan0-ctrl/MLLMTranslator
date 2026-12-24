interface LanguageDef {
  id: string
  name: string
  english: string
}

interface ServiceCapabilities { text: boolean; vision: boolean }

interface CustomService {
  endpoint: string
  apiKey: string
  model: string
  protocol: "openai" | "anthropic"
  capabilities: ServiceCapabilities | null
}

type ShortcutConfig = import("../shared/shortcuts").ShortcutConfig
type ShortcutReport = import("../shared/shortcuts").ShortcutReport

interface RendererSettings {
  service: "go" | "custom"
  customService: CustomService
  goApiKey: string
  model: string
  availableModels: { id: string; name: string }[]
  defaultModel: string
  endpoint: string
  launchAtLogin: boolean
  launchAtLoginSupported: boolean
  autoStart: boolean
  autoStartSupported: boolean
  sourceLanguages: LanguageDef[]
  targetLanguages: LanguageDef[]
  currentSourceId: string
  currentTargetId: string
  shortcuts: ShortcutConfig
  failedShortcuts: string[]
  math: { outputFormat: "md" | "tex" }
}

interface OverlayResultData {
  sessionId: number
  sourceLanguages: LanguageDef[]
  targetLanguages: LanguageDef[]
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
}

interface MathResultData {
  imageBase64?: string
  markdown: string
  latex: string
  loading?: boolean
  error?: string
  defaultFormat?: "md" | "tex"
}

interface BridgeApi {
  library: {
    action(action: import("../shared/library").Action): Promise<import("../shared/library").LibraryView>
    onChanged(cb: () => void): void
    onOpen(cb: () => void): void
  }
  switcher: {
    pick(session:number, id:string | null): void
    onView(cb: (view: import("../shared/library").SwitchView) => void): void
  }
  screenshot: {
    submit(rect: {
      x: number
      y: number
      width: number
      height: number
      displayId?: string
    }): void
    cancel(): void
    onReset(cb: () => void): void
  }
  overlay: {
    close(): void
    copy(text: string): void
    translate(input: { sessionId: number; text: string; sourceId: string; targetId: string }): Promise<{
      detected_language: string; recognized: string; translated: string
    } | null>
  }
  math: {
    close(): void
    copy(text: string): void
    save(content: string, format: "md" | "tex"): Promise<string | null | undefined>
    setFormat(format: "md" | "tex"): void
    onResult(cb: (result: MathResultData) => void): void
  }
  settings: {
    checkShortcuts(shortcuts: ShortcutConfig): Promise<ShortcutReport>
    probe(config: CustomService): Promise<ServiceCapabilities & { textError: string; visionError: string }>
    get(): Promise<RendererSettings>
    set(patch: Partial<RendererSettings>): Promise<RendererSettings>
    reset(): Promise<RendererSettings>
  }
  openExternal(): void
  onOverlayResult(cb: (result: OverlayResultData) => void): void
}

interface Window {
  bridge: BridgeApi
}
