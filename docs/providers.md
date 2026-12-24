# 模型服务指南 · 0.7.0

[English overview](../README.md#providers-privacy-and-costs) · [中文使用说明](../README.zh-CN.md)

界面语言资源随应用安装。切换语言无需服务密钥，不会发送内容或产生 API 费用。

## 首次设置

打开「模型与服务」，选择服务，点击「获取密钥」到官方站点创建或复制密钥，粘贴后保存。第一次保存会检查该服务的模型目录，公共目录不带密钥。连接测试按下表查询账户或清单，不发送示例提示词。目录可访问不代表账户能运行每个模型。切换前先保存当前页，未保存的新密钥不会带往其他平台。

| 服务 | 首次选择与发现 | 计费、连接测试和隐私 |
| --- | --- | --- |
| [OpenRouter](https://openrouter.ai/settings/keys) | 新用户默认。以 `google/gemini-2.5-flash-lite` 起步，从[官方目录](https://openrouter.ai/api/v1/models)读取输入输出类型、推理选项和价格 | 按量计费。免费模型仍有限速和隐私条件。[密钥接口](https://openrouter.ai/docs/api/reference/limits)提供独立限额，不等于账户余额。[数据政策](https://openrouter.ai/docs/guides/privacy/data-collection) |
| [OpenCode Go](https://opencode.ai/docs/go/) | 保留旧选择。无偏好时使用 `qwen3.7-plus`。按[目录](https://opencode.ai/inference/go/v1/models)识别 Chat Completions 与 Messages，新模型先手动验证 | 订阅制，5 小时、周和月额度共享。可查用量百分比。控制台的 Use balance 可能允许超额扣款。训练和保留规则因模型、地区与工作区而异 |
| [SiliconFlow 硅基流动](https://cloud.siliconflow.cn/me/account/ak) | 国内用户可选。以 `Qwen/Qwen3.5-35B-A3B` 起步。[聊天目录](https://docs.siliconflow.cn/docs/api/models-get)需鉴权，未提供统一视觉标志，按已知系列保守识别 | 人民币按量计费。连接测试尝试读取余额。[图像亦占用 token](https://docs.siliconflow.cn/cn/userguide/capabilities/vision)。部分 Qwen 模型显示 2026-12-24 [官方价目表](https://www.siliconflow.cn/pricing)中输入小于 128k 的首档基价。以实时账单为准。[隐私政策](https://www.siliconflow.cn/zh-cn/privacy) |
| [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/getting-started) | 以同一 Flash Lite 模型起步。从[官方目录](https://ai-gateway.vercel.sh/v1/models)筛选语言模型和视觉输入 | 按量消耗团队额度。[余额](https://vercel.com/docs/ai-gateway/capabilities/usage)取决于团队权限。[零保留](https://vercel.com/docs/ai-gateway/capabilities/zero-data-retention)可能要求特定套餐 |
| [OpenCode Zen / Console](https://opencode.ai/docs/zen/) | 以 `qwen3.8-flash` 起步，仅导入[目录](https://opencode.ai/inference/v1/models)中原生支持本应用两种协议的聊天模型 | 使用工作区余额，与 Go 独立配置。免费或贡献类模型可能用内容训练。连接测试仅验证公共目录 |
| 自定义 API | 填写完整端点、以 `/v1` 结尾的基础地址或根域名。支持 OpenAI Chat Completions 和 Anthropic Messages。保存后手动刷新标准 `/models`，目录不可用时保留手填模型 | 只使用你填写的地址。远程请使用 HTTPS，HTTP 无传输加密。不要在 URL 中嵌入密钥。更换地址必须重填或清除旧密钥。仅文本模型可在高级设置中指定 |
| [Ollama](https://docs.ollama.com/api/tags) | 本机 11434 端口。读取 `/api/tags` 与 [`/api/show`](https://docs.ollama.com/api-reference/show-model-details)，最多检查前 128 项元数据，不拉取模型 | 排除已知云模型标记和非对话模型。确认本机服务本身未设置云端代理 |
| [LM Studio](https://lmstudio.ai/docs/developer/rest/list) | 在 Developer 启动本地服务，默认 1234 端口。读取 `/api/v1/models` 中的 `key` 与视觉标志 | 本机端点可按需配置认证。旧服务端、非默认端口或其他主机可用自定义 API |

[Requesty](https://docs.requesty.ai/quickstart) 可通过自定义 OpenAI 兼容服务使用 `https://router.requesty.ai/v1`。其基本请求与现有适配器重合。没有集成专属计费或路由设置。对照了 [Open WebUI 的 Ollama 适配器](https://github.com/open-webui/open-webui/blob/main/backend/open_webui/routers/ollama.py) 与 [Vercel AI SDK](https://github.com/vercel/ai/tree/main/packages/gateway) 的接口。继续复用项目已有两套协议和 Electron 的安全存储，无新增运行时依赖。

## 数据去向与安全

- 应用仅调用选定服务。跨平台收藏须手动选择，切换服务会取消未完成的请求与框选。已经发出的内容无法撤回。网关本身可能在不同上游间路由。设置、托盘、框选及结果窗口标明服务。截图与公式发送框选图片，文本翻译发送提交的文本和必要语言指令。KaTeX 在本机渲染。
- 在「高级设置」可按[OpenRouter 路由规则](https://openrouter.ai/docs/guides/routing/provider-selection)限制数据收集、要求零保留，或按 [Vercel 网关选项](https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions/advanced)要求零保留。两者都支持价格或延迟优先和上游白名单。填写平台识别的供应商标识，英文逗号分隔。无符合条件的可用端点时可能失败。应用不自动放宽限制。其他平台须在官方控制台核实。
- **Go 使用限制**。[官方使用说明](https://opencode.ai/docs/go/#where-can-i-use-it)要求典型编码代理流量、独立客户端标识和每段对话稳定的会话 ID。MMTranslator 是翻译工具，不在已验证编码代理之列。请先核对[服务条款](https://opencode.ai/legal/terms-of-service)及账户授权，无法确认时请选其他服务。独立单轮调用如实标识客户端。旧自动推理测速停用，不伪装客户端，不规避限额。
- 密钥只在主进程使用，设置页不回显已保存的值。由 [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) 保护，Windows 使用当前账户的 DPAPI。Linux 需正常的系统密钥环，拒绝 basic_text。迁移先验证加解密再一次性写入。若无安全存储，旧明文配置仍在原处，新密钥不能保存。密钥环解锁失败时不会用空值覆盖密文。请保护本机账户，勿上传配置或缓存。旧版本无法读取新密文，回退时须恢复对应备份。
- 模型库按平台分文件，记录模型标识、受限元数据、策略、收藏、预算和耗时结果，不写请求、密钥、原文、译文、图片或服务错误正文。自定义服务只有一个配置位，更换协议或地址时重建其目录、偏好和统计，避免同名模型混用。

## 费用和模型管理

日常请求按场景和模式分别计时。视觉输入不足时，截图和数学场景不会展示纯文本模型。快速模式只使用已识别的参数，思考模式允许模型按支持情况推理，可能增加用量。兼容服务和能力未知的模型使用服务端默认行为。选定模型不适用、持续异常、下线或禁用时，仅在本平台寻找可用候选。应用不会自动重发用户内容。

清单默认每 24 小时空闲检查。自定义目录仅手动刷新。刷新失败保留本地数据。价格为每百万文本 token 的输入和输出基价，OpenRouter 与 Vercel 从每 token 单价换算。未知价格不会标为免费。低价筛选按两项合计不超过 1 美元或 7 元。图片、服务费、缓存、长上下文和时段倍率另计。订阅平台显示的基价不等于实际扣款。

优先看正常请求的被动记录。耗时显示成功样本中位数，参考样本优先。成功率是当前分组内的有效记录比例，不能代表语义准确率。性价比排序以输入输出基价、耗时和失败比例计算，未知值采用保守估计。稳定提速推荐要求足够样本，默认 5 个优先候选。置顶按当前平台保留，收藏可在其他服务的切换器展开查看。

确认手动测速后只测试所选模型。截图使用两张内置图片，数学和文本各一份样本，Go 新视觉模型先测截图，快速参数被拒时可再试一次默认参数。每次输出上限 1024 token，单并发，间隔 1.5 秒，快速和思考超时分别为 25 和 45 秒。请求发出前扣减当日次数，预算无法写入时不发送。默认每天每平台 6 次，本地日期重置，升级保留原上限。冷却至少 30 秒，限流、认证或余额问题延长至 1 小时。可中止，正常用户请求优先。次数上限不是金额上限，请另在平台配置支出限额。
