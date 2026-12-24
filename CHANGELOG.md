# Changelog · 更新日志

## 0.7.0 · 2026-12-24

- English and Simplified Chinese now switch live across the app and tray. Language resources are bundled locally.
- New profiles choose a translation target from the system language. Upgrades preserve existing language choices and credentials.
- A single Windows installer offers all 26 bundled languages and remembers the setup language for upgrades and removal.
- Added bilingual documentation, catalog checks, migration tests and scaled UI regression coverage.

- 新增英语、简体中文离线界面，支持跟随系统和即时切换，托盘及各窗口同步更新。
- 新用户按系统语言初始化翻译目标。升级保留原有翻译偏好、密钥、快捷键和模型库。
- Windows 统一安装包提供全部 26 种内置语言，升级和卸载沿用安装语言。
- 增加双语文档、词条检查、配置迁移和高缩放界面回归测试。

## 0.6.0 · 2026-12-24

- 新增 OpenRouter、SiliconFlow、Vercel AI Gateway、OpenCode Zen / Console、Ollama 与 LM Studio。新配置推荐 OpenRouter，保留 Go 和自定义服务配置。
- 共用协议适配、场景筛选、历史统计和预算控制。支持带斜杠的模型 ID、跨服务收藏、搜索和价格筛选。
- 设置页采用渐进式展示，新增连接测试、可用额度查询和网关隐私选项。托盘、切换器、截图和结果窗口显示平台。
- 支持系统密钥加密迁移，限制远程目录字段，隐藏原始错误内容。停用无人值守推理测速，手动测速须确认费用。详见[升级注意事项](docs/providers.md)。

## 0.5.0

- 增加 OpenCode Go 模型发现、分场景排名和可视化切换器。
