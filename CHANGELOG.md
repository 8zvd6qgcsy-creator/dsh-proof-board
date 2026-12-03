# Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 修复

- **HTML / SVG 同源隔离**：为 `/ws/` 提供的 HTML/SVG 增加沙箱与受限 CSP 响应头，并移除卡片预览 `iframe` 的 `allow-same-origin`，防止工作区网页脚本访问宿主来源；允许交互式网页/PDF/视频预览直接在卡片内操作，并在右上角提供独立 `↗` 新标签打开按钮。
- **路径与越界防护**：`safeFile()` 阻断反斜杠隐藏路径并兼容根目录边界；`itemOf()`、`toRel()` 与 `render()` 统一通过 `realpathSync` 拦截逃逸出工作区的符号链接；`pick(id)` 在显式传入未知工作区时不静默回退到首个工作区。
- **HTTP 与流式稳定性**：`readJson()` 遇到超限请求体直接返回 `413` 不再挂起并严格校验 `Origin`；`serveFile()` 补充读取流错误处理与 `Range`（`206 Partial Content`）支持以适配视频拖拽；`lib/skills.js` 支持 CRLF frontmatter。
- **前端语言与交互竞态**：修复 `boot()` 时 `applyLang()` 因相等短路导致 `?lang=en` 静默失效的问题，并补齐时间格式化和无障碍文本的英文翻译；处理 `proof-board:start-failed` 消息；跨类型筛选时保持完整的 `notedItems` 交接与提示词状态；编辑批注时不因窗口 `focus` 刷新丢失输入内容，导出/发送前自动刷新挂起保存，修复结论按钮与防抖输入的竞态。

### 优化

- **消除双重扫盘与大文件预读**：`/api/board` 在未截断时复用 `full` 扫描结果完成类型筛选；`lib/thumbs.js` 在 `readFileSync` 前先检查 `statSync().size`；`writeCachedThumb()` 改为临时文件原子写入；`POST /api/handoff` 后自动失效扫描缓存；复用 `humanSize` 与 `VERDICT_MARK` 减少重复逻辑。
- **CI 语法检查补全**：更新 `.github/workflows/ci.yml`，将 `tools/pack.mjs`、`test/board.test.mjs` 与 `test/extra.test.mjs` 纳入 `node --check` 语法检查范围。

### 测试

- 新增 [extra.test.mjs](test/extra.test.mjs)，覆盖 CRLF skill 解析、符号链接越界、`thumbFor` 大小拦截与并发去重、工具参数校验以及 `/api/board`、`/ws/` CSP、`Range 206`、413 超限等 HTTP 集成路径，总测试数从 15 条增至 21 条。

## [1.0.1] - 2026-11-25

### 修复

- **批注读不出来**：用 Windows 记事本改过 `~/.dsh/proof-board/notes.json`（或某个 `SKILL.md`）之后，插件会读空——记事本保存 UTF-8 会加 BOM，`JSON.parse` 和 frontmatter 正则都不认。现在读之前先剥 BOM，并补了一条带 BOM 的回归测试。
- 工具注册缺少 `output` 声明导致插件激活失败（1.0.0 安装时暴露，已在 1.0.1 前的开发轮次修掉）。

### 测试

- 单测从 14 条增加到 15 条。

## [1.0.0] - 2026-11-25

### 新增

- **卡片墙**：工作区里的演示 / 文档 / 表格 / 图片 / 网页 / PDF 按修改时间排开，最多 200 项，支持按类型筛选与文件名搜索。
- **真实预览**：PPT / Word / Excel 通过 DSH 的 `officeKit` 渲染首页（按 mtime + 体积缓存）；网页与 PDF 用 iframe 实时渲染；图片直出；`.md` / `.txt` 显示开头几行。
- **逐项批注**：通过 / 待改 / 待定 + 一句话，存在 `~/.dsh/proof-board/notes.json`，按工作区分组。
- **回流给 agent**：「把批注交给 agent」把批注整理成提示词填进新会话草稿；「生成交接清单」写出 `审阅清单-时间.md`。
- **三个工具**：`proof_board_scan` / `proof_board_note` / `proof_board_handoff`。
- **两个 skill**：`proof-board`（怎么用台面）、`deliverable-review`（交付物质检清单）。
- **侧栏面板**：`sidebar.panellist` 入口 + `main` 面板，主题与语言跟随 DSH 热切换。

### 说明

- HTML 交付物以 `sandbox` iframe 渲染，页面与 DSH 同源；文件访问做了越界检查（`..`、隐藏文件、逃逸的符号链接一律拒绝）。
- 没有 `officeKit` 的部署里，Office 文件退化成文件卡片，其余功能不受影响。

[Unreleased]: https://github.com/8zvd6qgcsy-creator/dsh-proof-board/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/8zvd6qgcsy-creator/dsh-proof-board/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/8zvd6qgcsy-creator/dsh-proof-board/releases/tag/v1.0.0
