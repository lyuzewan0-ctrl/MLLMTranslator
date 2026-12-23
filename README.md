<p align="center">
  <img src="assets/mmtranslator-icon.png" width="76" height="76" alt="MMTranslator 图标" />
</p>

<h1 align="center">Screenshot Translator</h1>

![从框选到校对：截取英文微积分笔记，查看中文译文、积分公式和 LaTeX 源码](docs/readme-banner.svg)

一款基于 **AI 多模态视觉能力**的桌面截图翻译与数学 OCR 工具，使用
Electron + TypeScript 开发，支持 Windows 和 Ubuntu 24.04 LTS（GNOME/X11）。

框选屏幕上的一段文字，即可查看原文和译文。框选带公式的笔记，可以对照原图检查
上下标、分式和矩阵，再复制 Markdown 或 LaTeX 源码。

> [!TIP]
> 默认使用 OpenCode Go。也可以在「设置 → 模型与服务」选择自定义 API，用内置短文和小图
> 分别测试划词翻译和截图翻译。纯文本模型即可用于 Windows 划词或手动粘贴翻译。

## 核心功能

- **多模态截图翻译**：框选任意屏幕区域，模型同时完成文字识别、语言检测和翻译。
- **划词翻译（Windows）**：在其他应用中选中文字后按 `Alt+D`，直接翻译选中的文本。
- **原文可编辑**：截图和划词共用结果窗口，支持修改原文、粘贴文字、切换语言和重新翻译，两部分均可复制。
- **数学 OCR 校对**：并排查看原始截图和本机渲染的公式，核对上下标、分式与矩阵。
- **Markdown / LaTeX 输出**：数学结果可即时切换格式、复制，或保存为 `.md` / `.tex`。
- **快速 / 思考模式**：快速模式只向已知支持的 Go 模型发送对应参数，自定义服务使用服务端默认行为。
- **多模型切换**：可在托盘菜单或全局快捷键中循环切换 OpenCode Go 提供的模型。
- **语言切换**：支持自动识别源语言，并可通过托盘菜单或快捷键切换翻译方向。
- **系统托盘常驻**：关闭结果或设置窗口后应用仍在后台运行，所有常用操作均可从
  托盘菜单触发。
- **可调整结果窗口**：翻译和数学结果窗口可缩放；后续截图会保留窗口尺寸，并尽量
  避免窗口超出当前显示器工作区。
- **开机启动与自定义快捷键**：可在设置中启用开机启动，并修改全部全局快捷键。

## 当前限制与数据说明

- **模型服务**：默认请求发送到 OpenCode Go。自定义服务支持 OpenAI Chat Completions
  和 Anthropic Messages 协议，可以填写云端或本地地址。
- **发送内容**：截图翻译和数学 OCR 会把框选区域发送给当前视觉服务，划词翻译仅发送选中的原文。
  数据处理方式取决于所选服务。数学结果窗口使用随安装包提供的 KaTeX 在本机渲染公式。
- **API Key 保存在本机**：配置由 `electron-store` 写入 Electron 用户数据目录下的
  `settings.json`；请妥善保护本机账户和该配置文件。
- **模型输出具有不确定性**：复杂排版、低清晰度图片、生僻语言或大型公式可能出现
  漏识别或格式错误，重要内容请人工校对。
- 当前重点支持 Windows x64 和 Ubuntu 24.04 LTS x64 的 GNOME/X11 桌面，其他平台
  或 Linux 桌面环境尚未验证。

## 快速开始

### 1. 安装并启动

可下载 Windows x64 安装程序或 Linux x64 的 AppImage / deb 包，也可按下文从源码运行。[下载最新版本](https://github.com/lyuzewan0-ctrl/MLLMTranslator/releases/latest)
应用启动后会常驻系统托盘；首次启动且尚未配置 API Key 时，会自动打开设置窗口。

### 2. 配置 OpenCode Go

1. 前往 [opencode.ai/auth](https://opencode.ai/auth) 获取 OpenCode Go API Key。
2. 在设置窗口中粘贴 API Key。
3. 选择模型、默认源语言和目标语言，然后保存。
4. 按 `Alt+S`，拖拽框选屏幕区域，松开鼠标后等待识别和翻译结果。

应用默认使用 `Qwen3.7 Plus`、快速模式、自动识别源语言，并翻译为简体中文。

### 或使用自定义 API

1. 在「设置 → 模型与服务」选择「自定义 API」，选择服务使用的协议。
2. 填入服务地址、API Key 和模型 ID。地址可以是完整端点或以 `/v1` 结尾的基础地址。本地服务无需鉴权时可留空密钥。
3. 点击「测试文本与视觉能力」，查看划词翻译与截图翻译各自的测试结果，再点击「保存设置」。

OpenCode Go 和自定义服务分别保存密钥与模型。切换服务后可以随时切回。

## 使用方式

### 截图翻译

按 `Alt+S` 或在托盘菜单中选择“截图翻译”，按住鼠标左键拖拽选择区域，松开后
提交；按 `Esc` 可取消选择。结果窗口会显示识别到的原文和译文，两部分均可单独复制。

### 划词、编辑原文与重新翻译

在 Windows 应用中选中文字，松开鼠标后按 `Alt+D` 并释放按键。应用先模拟复制取词，
再打开翻译窗口并自动翻译；不会在每次选中文字时自动弹窗。

- 可以直接修改原文，点击“重新翻译”或按 `Ctrl+Enter` 提交；`Enter` 仍用于换行。
- 原文或语言修改后，旧译文会变淡并提示待重译；等待和失败时都保留原文与旧译文。
- 窗口中的语言选择仅用于本次窗口，下一次截图或划词使用设置中的默认语言。
- 修改截图识别出的原文后，只发送修改后的文字重译，不再发送截图。
- 也可以从托盘打开“文本翻译（粘贴原文）”，手动输入或粘贴文字。

取词会检查剪贴板是否有新的文本写入，并尝试恢复之前的剪贴板内容；检测到其他程序
写入时不恢复。未选中文字、应用不支持普通复制、剪贴板格式无法保存或权限不同等情况
可能取词失败，此时会打开空白原文框供手动粘贴，不会翻译旧剪贴板。自动取词目前仅
支持 Windows；其他平台仍可粘贴文本翻译。文本翻译每次最多提交 50,000 个字符。
选中或编辑后提交的原文会发送到配置的模型服务。

### 数学解析

按 `Alt+M` 或在托盘菜单中选择“数学解析 (MD/TeX)”，框选公式或数学文本。结果
窗口支持：

- 并排对照原始截图和公式预览，切换 Markdown / LaTeX 时预览跟随当前源码更新；
- 复制当前格式的内容；
- 将结果保存为 `.md` 或 `.tex` 文件；
- 记住最近选择的默认显示格式。

### 默认快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Alt+S` | 截图翻译 |
| `Alt+D` | 划词翻译（Windows） |
| `Ctrl+Enter` | 在翻译结果窗口中提交原文重译 |
| `Alt+M` | 数学解析 |
| `Alt+Q` | 切换快速 / 思考模式 |
| `Alt+K` | 循环切换模型 |
| `Alt+L` | 循环切换源语言 |
| `Alt+T` | 循环切换目标语言 |

在「设置 → 快捷键」中输入组合键，或留空禁用。绿色表示当前可用，红色表示组合重复、
格式无效或无法注册。点击「改用」可填入已检测的推荐组合，保存后生效。其他应用启动或
退出后，可点「重新检测」刷新结果。检测针对系统全局快捷键，无法判断其他应用的窗口内快捷键。

启动时注册失败的快捷键会合并为一条通知。Windows 下启用内置开机启动后，无需再在
`shell:startup` 中放置快捷方式。再次打开程序会调出已有实例的设置窗口。

### 内置语言

- 源语言：自动识别、英语、韩语、希伯来语、法语。
- 目标语言：简体中文、英语、韩语、日语、法语。

### 可选模型

默认模型为 **Qwen3.7 Plus**。2026-11-25 在同一网络下，对初筛最快的三个模型和原默认
MiniMax M3 做了六轮快速翻译复测。两行短句和三行维护通知各测三次，每轮轮换模型顺序。

| 模型 | 短句中位耗时 | 维护通知中位耗时 | 六次总体中位耗时 | 有效译文 |
| --- | ---: | ---: | ---: | ---: |
| **Qwen3.7 Plus** | 2.62 秒 | 2.59 秒 | **2.61 秒** | 6/6 |
| MiniMax M3 | **1.25 秒** | 4.65 秒 | 3.45 秒 | 6/6 |
| Kimi K3.1 Pro | 3.67 秒 | 4.22 秒 | 3.94 秒 | 6/6 |
| Hy4 | 2.82 秒 | 4.16 秒 | 4.10 秒 | 6/6 |

只翻译极短文本时，MiniMax M3 在这次复测中更快。实际延迟会随图片内容、网络和服务负载变化。

内置模型支持 PNG 输入，使用 Chat Completions 或 Messages 协议。设置页和 `Alt+K`
共用同一份清单。升级后，使用 Go 端点且原模型已下线的配置会自动选用默认模型。
模型可用性和配额由 OpenCode Go 决定。[官方模型清单](https://opencode.ai/zen/go/v1/models)

<details>
<summary>19 个内置模型的快速截图翻译实测（2026-11-25）</summary>

下表两列分别是同轮对照中每个模型的单次耗时，单位为秒。通过应用的截图翻译接口
依次发送两张固定英文图片，自动识别源语言，目标为简体中文。从发起请求计时，
到收到并解析完整译文为止。19 个模型都正确识别了原文，并保留了维护时间和时长。

| 模型 | 两行短句 | 三行维护通知 |
| --- | ---: | ---: |
| Qwen3.7 Plus | 2.31 | 3.18 |
| Kimi K3.1 Pro | 3.47 | 2.16 |
| Hy4 | 3.44 | 2.26 |
| Hy4 Flash Free | 4.32 | 2.76 |
| MiniMax M3 | 3.33 | 4.43 |
| Qwen3.8 Flash | 3.73 | 4.11 |
| Qwen3.8 Max | 4.39 | 3.77 |
| Claude Haiku 5.5 | 2.91 | 5.47 |
| MiniMax M3.1 Flash | 4.27 | 4.36 |
| GLM-5.3 Flash | 3.44 | 5.23 |
| DeepSeek V4.1 Flash | 4.23 | 4.57 |
| LongCat 2.5 | 4.87 | 4.68 |
| Qwen4 Max | 5.52 | 4.57 |
| MiMo V2.6 Pro | 6.08 | 4.58 |
| Step 5 Preview | 3.49 | 8.60 |
| Kimi K3 | 4.15 | 8.35 |
| MiMo V2.6 Flash | 10.11 | 2.51 |
| Kimi K2.7 Code | 3.28 | 11.13 |
| HungerG Free | 6.66 | 11.75 |

复测时先运行 `npm run build`，再运行以下命令。每轮每个模型消耗一次 Go API
请求，脚本读取环境变量或项目 `.env` 中的 `GO_API_KEY`，交替使用两张仓库测试图。

```sh
node scripts/test-quick-mode-node.js 6 qwen3.7-plus kimi-k3.1-pro hy4 minimax-m3
```

</details>

## 平台说明

### Windows

应用入口位于 Windows 任务栏通知区域。绿色 `F` 图标表示快速模式，橙色 `T` 图标
表示思考模式；切换模式后图标会立即更新。将鼠标悬停在图标上可查看当前模式、模型
和翻译方向，右键可执行截图翻译、数学解析、切换选项或打开设置。

若图标被 Windows 收进通知区域的折叠菜单，可在任务栏设置中将 Screenshot Translator
设为始终显示。应用不会创建额外的悬浮状态窗口，因此不会干扰全屏程序或任务栏自动隐藏。

### Ubuntu 24.04 LTS

可在设置的“启动”区域启用登录 Linux 时自动启动。应用会维护当前用户的
`~/.config/autostart/ai.opencode.screenshot-translator.desktop`；关闭选项会移除该启动项。

应用启动后常驻 GNOME 顶栏右侧，与网络、输入法和电源图标位于同一区域，不会为常驻
状态占用 Dock。如果托盘图标没有出现，请确认 AppIndicator 组件已安装：

```bash
sudo apt install libayatana-appindicator3-1 gnome-shell-extension-appindicator
```

当前验证环境为 GNOME/X11；Wayland 和其他桌面环境的截图、全局快捷键或托盘行为可能
受系统限制。

## 开发与构建

### 环境要求

- Node.js `>= 22.12.0`（推荐当前 Node.js 22 LTS）
- npm `>= 10`

Node.js 18 已不适用于当前 Electron 工具链。安装依赖前请先确认版本：

```bash
node --version
npm --version
npm install
```

在部分受限网络环境中，下载 Electron 二进制文件可能需要配置镜像：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install
```

PowerShell 可使用：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm install
```

### 常用命令

```bash
npm start          # 编译并启动 Electron 应用
npm run build      # 清理并编译主进程、预加载脚本和渲染进程
npm run dist:win   # 构建 Windows x64 NSIS 安装包
npm run dist:linux # 构建 Linux x64 AppImage 和 deb 包
npm run dist       # 按当前 electron-builder 配置打包
```

打包产物位于 `release/`：

- Windows：NSIS 安装程序；
- Ubuntu/Linux：推荐使用 `.deb`，也可使用免安装的 `.AppImage`。

在 Linux 上交叉构建 Windows 安装包需要 Wine；也可以直接在 Windows 主机上运行
`npm run dist:win`。

## 项目结构

```text
src/main/                 Electron 主进程：托盘、窗口、快捷键、截图、API、设置
src/preload/preload.ts    通过 contextBridge 暴露受控 IPC 接口
src/renderer/selector/    屏幕区域选择器
src/renderer/overlay/     翻译结果窗口
src/renderer/math/        数学解析结果窗口
src/renderer/settings/    设置窗口
scripts/                  构建辅助与手动测试脚本
assets/                   托盘与应用图标
```

项目分别使用 `tsconfig.main.json`（Electron 主进程 / CommonJS）和
`tsconfig.renderer.json`（渲染进程 / ES Modules + DOM）；根目录的 `tsconfig.json`
负责项目引用。`npm run build` 同时承担类型检查，任何 TypeScript 错误都会使构建失败。

## 技术栈

- Electron
- TypeScript
- OpenCode Go 与自定义 Chat Completions / Messages API
- KaTeX 离线公式渲染
- electron-store
- electron-builder

## 常见问题

### 按快捷键没有反应

检查系统通知是否提示快捷键注册失败，并在设置中换用未被占用的组合键；也可通过托盘
菜单直接启动截图。

### 启动截图后无法得到结果

确认当前模型支持图片输入，且服务地址和密钥有效。自定义服务可在设置中重新测试视觉能力。
API 请求超过 60 秒会被取消并显示超时错误。

### API 提示缺少 x-opencode-session

OpenCode Go 要求客户端携带会话标识和自己的 User-Agent。0.2.2 起已为截图翻译和
数学 OCR 的两种 API 协议补齐这些请求头；每张截图是独立的单轮会话。升级后请从
托盘彻底退出旧版，再启动新版。自定义第三方端点不会附加 OpenCode 专用请求头。

Kimi K2.7 Code 不允许关闭思考，因此即使选择快速模式，也会保留该模型默认的思考行为。
OpenCode Go [官方说明](https://opencode.ai/docs/go/#where-can-i-use-it)主要面向编程代理，
补齐请求头并不代表服务方保证截图翻译用途的长期可用性。

### 如何彻底退出应用

关闭窗口只会将应用留在托盘后台运行。请在托盘菜单中选择“退出”。

## License

MIT
