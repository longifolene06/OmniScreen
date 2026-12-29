# OmniScreen AI 辅助适配提示词模板

> 直接一键复制下方唯一提示词代码块发给任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可，无需手动拼接；内置 **零配置自适应门禁工作流** 与仓库自带检验脚本 `DevKit/Tools/verify-adaptation.mjs`。  
> 相关规范参考：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md) · 检验工具：[verify-adaptation.mjs](../Tools/verify-adaptation.mjs)

```text
请帮我将 RimWorld Mod（或 RimWorld 本体 Core 的指定窗口）适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

请按以下【四阶段工作流】执行，禁止跳步，禁止凭“编译通过/语法无错”或自写 Mock 的假绿灯宣称实机通过。

============================================================
【阶段 1：盘点候选窗口并确认方案（未确认前禁止修改任何文件）】
============================================================
1. 扫描当前目录结构（About/About.xml、Source/、Defs/、WebUI 前端、Textures/、已有 OmniScreen/ 等）；若目标是 RimWorld 本体（Core）或外部 Mod，按其目录结构或我指定的窗口名盘点。
2. 不要把整个 Mod 一锅端，先输出一份简明的【候选窗口 / 主题清单】向我汇报：
   - 已有 WebUI：列出全部现存 HTTP 路由 / 页面入口 / 独立视图 Tab 及用途。
   - 纯游戏内窗口（含本体 Core）：列出主要 MainTabWindow / ITab / Window / Dialog / MainButtonDef，并标注“高推荐外置（表格、日志、曲线、状态监控）”与“建议跳过（设置窗、确认框、依赖主画面点选的交互窗）”。
   - UI 皮肤或贴图：列出可提取的皮肤变体 / 主题套数。
   - 若已有 OmniScreen/panels.json：列出已登记面板以便增量追加。
3. 给出你的推荐方案，并请我一次确认以下 3 项：
   - ① 目标范围（Scope）：本次只处理清单中的哪 1~N 个窗口（其余明确排除，禁止顺手改动），或由我直接指定窗口名。
   - ② 改造方式（二选一）：
     - 方式 A：原地改造本 Mod（直接在本 Mod 目录内修改）
     - 方式 B：新建独立伴生 / 补丁 Mod（不改动原 Mod 或本体任何文件，在旁边新建独立目录；适配本体 Core 或未维护第三方 Mod 时自动锁定方式 B）
   - ③ 适配内容（可多选，方式 A / 方式 B 均可组合勾选）：
     - 选项 1：WebUI 面板接入 / 新建（逐个勾选窗口说明将采用的最轻路径：路径 1 已有路由接入 / 路径 2 零 C# 静态面板直调 RIMAPI / 路径 3 补最小 IRimApiExtension 数据端点）
     - 选项 2：主题包提取（将游戏内 UI 皮肤/贴图如 YART / RimThemes，或本 Mod 配色，提取为零代码 OmniScreen/themes/ 主题包供所有面板共用）
   （若选择方式 B 且采用路径 1，顺带向我确认目标 Mod 的已有 WebUI 路由与面板标题。）
4. 等待我回复确认后，再进入阶段 2。

============================================================
【阶段 2：先核验真实契约再编码（严禁凭印象盲写）】
============================================================

一、硬性红线（所有组合必须遵守）
1. 严格单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 中引用 Omniscreen.dll；C# 调用必须走运行时反射且缺失时静默跳过；About/About.xml 禁止将 Longifolene.Omniscreen 设为强依赖（modDependencies），仅可选加 loadAfter。
3. 图片与媒体规范：小人肖像、立绘、物品/派系图标与单帧截图优先直接复用 RIMAPI 原生图片端点；自定义贴图与动态帧走 /api/v1/omniscreen/assets/{packageId}/{relPath}、/api/v1/omniscreen/texture 或 /api/v1/omniscreen/frame 二进制端点。严禁在 themes/*.json、panels.json 或 SSE 文本消息中嵌入大体积 Base64 图片（data:image/...）。
4. 独立降级与零破坏：未安装 OmniScreen 或独立浏览器打开时零报错；不破坏现有 API、路由、布局与构建脚本。
5. Fail-Loud 诊断原则：严禁写空 catch 静默吞掉 HTTP 4xx/5xx，严禁用总线心跳覆盖 HTTP 初始化失败提示；收到关键字段缺失（undefined）的畸形 JSON 时必须在 console.warn 打出实际键名并在界面给出可见提示，不要默默渲染空白占位符。
6. 渲染保真原则：移植游戏内 C# 窗口时，颜色、文案与状态以最终渲染代码（DoWindowContents / *Renderer 实际传给 GUI.color / Widgets.Label 的值）为准，严禁想当然直接导出数据类上的同名字段。

二、OmniScreen v1.2.0 精确契约（严格核对字段名与签名）
- 零代码自动发现目录：<TargetRoot>/OmniScreen/
  - panels.json：[{ "id", "title", "url", "allowStyleInjection" }]（数组，支持单 Mod 多面板；已有文件必须增量追加，严禁覆盖）
  - panels/<windowId>/：可选，零 C# 纯静态面板目录（index.html / style.css / app.js）
  - themes/<id>.json：{ id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss }，可选同目录 <id>.css
  - adapters/<panelId>.css：为第三方旧面板注入主题映射样式
  - assets/：按钮九宫格、纹理等静态素材
- 白名单静态托管 URL：/api/v1/omniscreen/assets/{packageId}/{relPath}（仅暴露 OmniScreen/，支持 .html/.css/.js/.json/.png/.svg 等；{packageId} 必须与 <TargetRoot>/About/About.xml 完全一致）
- 前端 1 行 SDK：<script src="/api/v1/omniscreen/sdk/bridge.js"></script>
  - window.OmniScreen 精确签名（注意字段名，禁止盲猜）：
    - version: string；isEmbedded: boolean
    - getTheme() => { id, colorScheme, tokens }  （注意：主题键名是 .id，不是 .theme）
    - setTheme(id)
    - onThemeChange(cb, { immediate? }) => unsub；cb 入参为 { id, colorScheme, tokens }
    - getVisibility() => 'visible' | 'minimized' | 'hidden'
    - onVisibilityChange(cb) => unsub；cb 入参为 'visible' | 'minimized' | 'hidden'
    - openSharedSse(url, opts) => EventSource 兼容对象（addEventListener / removeEventListener / close / onopen / onmessage / onerror / readyState，不是 .on() / .off()）
    - subscribe(topic, cb) => unsub；cb 入参为 (payload, meta)（meta = { topic, ts }）
    - publish(topic, payload) => Promise<any>
- DOM 约定：body.embedded-mode；<html data-theme="<id>" data-color-scheme="dark|light" data-omni-visibility="visible|minimized|hidden">
- 全部 32 个标准 CSS 语义令牌：
  --bg-primary, --bg-header, --bg-secondary, --bg-card, --bg-canvas, --bg-log, --bg-tertiary,
  --border-subtle, --border-strong, --border-divider,
  --text-normal, --text-header, --text-muted,
  --brand, --brand-hover, --brand-text,
  --green, --yellow, --red,
  --btn-bg, --btn-bg-hover, --btn-border, --btn-border-hover, --btn-text,
  --btn-primary-bg, --btn-primary-bg-hover, --btn-primary-border, --btn-primary-text,
  --radius-btn, --radius-panel, --radius-badge, --radius-card
- C# 反射精确签名（展示名 OmniScreen，但程序集与命名空间历史冻结为 Omniscreen，严格区分大小写）：
  - Omniscreen.PanelRegistry.Register(string id, string title, string url)
  - Omniscreen.ThemeRegistry.RegisterFromJson(string json, string sourceMod)
  - Omniscreen.EventBus.Publish(string topic, object payload)（自动 camelCase 序列化 C# DTO 属性，保留 Dictionary 键原样）
  - Omniscreen.EventBus.PublishBinaryFrame(string topic, string mimeType, byte[] data)

三、RimWorld 1.7 / RIMAPI 2.0 后端必读红线（仅路径 3 写 C# 扩展时）
1. 编码前先查实机激活的 1.7 RIMAPI.dll（参照 Mods\Omniscreen\Source\Omniscreen.csproj，优先工坊 3593423732\1.7\Assemblies\RIMAPI.dll 或 Mods\RIMAPI\1.7\Assemblies\RIMAPI.dll）；【严禁引用 1.5/1.6 旧版 RIMAPI.dll】。
2. RIMAPI 2.0（RimWorld 1.7）回调签名是 Task Handler(RIMAPI.Http.RimApiContext context)，【严禁使用 1.6 的 HttpListenerContext / HttpListenerResponse】；编写前可对照 Mods\Omniscreen\Source\OmniscreenExtension.cs 确认签名。
3. 严禁把含 camelCase 字段的对象直接交给 ResponseBuilder.Success（其内置 SnakeCaseContractResolver 会强转 snake_case）；统一使用 System.Text.Json（PropertyNamingPolicy = JsonNamingPolicy.CamelCase）+ ResponseBuilder.SendRawJson。

四、实施细则（仅执行我确认的“目标窗口 + 改造方式 + 适配内容”组合）
- 垂直切片优先：若选中窗口含多个复杂子视图，优先先做完核心主视图的最小端到端版本并确认链路与显示无误，再按子视图增量扩展，避免一次盲写数千行未验代码。
- 改造方式：
  - 方式 A（原地改造本 Mod）：<TargetRoot> 为当前 Mod 根目录；仅改与勾选窗口相关的部分。
  - 方式 B（新建独立伴生 / 补丁 Mod）：绝不改原 Mod 或本体任何文件；在旁边新建 <TargetRoot> 与无强依赖 About/About.xml。优先零 C#（路径 1 / 路径 2 禁止多余 DLL）；仅路径 3 确有 RIMAPI 数据缺口时允许携带最小数据桥接 DLL。
- 选项 1：WebUI 面板接入 / 新建（逐窗口隔离，增量追加 panels.json）：
  - 路径 1（已有 WebUI 路由）：方式 A 接入 bridge.js、32 令牌（保留 var(--token, fallback) 且暗/亮 WCAG >= 4.5:1）、body.embedded-mode 去外框、onVisibilityChange 最小化降频、openSharedSse/subscribe 复用连接；方式 B 写 <TargetRoot>/OmniScreen/adapters/<panelId>.css。
  - 路径 2（无 WebUI，RIMAPI 现成接口已够用，零 C# 首选）：在 <TargetRoot>/OmniScreen/panels/<windowId>/ 写原生零构建 HTML/CSS/JS，panels.json 指向 /api/v1/omniscreen/assets/{packageId}/panels/<windowId>/index.html，完整遵守上述规范。
  - 路径 3（无 WebUI，RIMAPI 存在数据缺口）：按上方“RIMAPI 2.0 后端红线”仅针对勾选窗口补最小 IRimApiExtension 数据端点；前端页面同路径 2。
- 选项 2：主题包提取（方式 A / 方式 B 通用，零 C# 改动）：
  - 不改原 Mod 游戏内 XML/Textures/C#；复制核心按钮/纹理到 <TargetRoot>/OmniScreen/assets/（禁 Base64）；生成 <TargetRoot>/OmniScreen/themes/<theme-id>.json（含 swatch、全部 32 个 tokens 且 WCAG >= 4.5:1、可选同目录 <theme-id>.css 九宫格 border-image）。

============================================================
【阶段 3：零配置自适应门禁校验（绝不逼开发者折腾环境！）】
============================================================
修改并编译完成后，使用 OmniScreen 自带脚本按当前环境能力自动裁剪验证层级，任何已运行关卡出现 [FAIL] 均须修复重跑：

1. Gate 1 — 静态、ABI、SDK 误用、WCAG 与路由盘点（任何环境必跑，必须 0 FAIL）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetRoot>"

2. 环境探测（1 秒判断当前终端能否自动跑真机门禁，零环境配置要求）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --env-check
   - 若仅受终端沙盒拦截本机回环（SANDBOX_BLOCKED）且当前工具支持单独放行，申请放行该单条校验命令；
   - 若仅改前端/JSON/CSS（未改 C# DLL），无需重启游戏，调用 POST /api/v1/omniscreen/rescan 后即可直接跑真机 Gate 2 / Gate 3。

3. Gate 2 & Gate 3 — 真机契约与无头渲染（仅在环境探测为 READY 时自动执行，必须 0 FAIL）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetRoot>" --live --screenshot "<tmpShotDir>"
   （核验：全部已发现 GET 端点 200 与 JSON/SSE 键名一致、RimWorld 1.7 Logs\Player.log 无红字、0 console/page/HTTP 错误、暗色/亮色/窄窗 420x640 无溢出；并用读图工具亲眼复核截图。）

4. 受限环境的优雅降级原则（重要）：
   - 【绝不要求开发者配置测试环境】：如果当前工具环境无法出沙盒、没装浏览器或未运行游戏，不要让用户去装工具或配白名单；
   - 【绝不用自写 Mock 冒充真机 Gate 2】：禁止把自建 Mock 服务器跑出的 --live 结果混报为 Gate 2 PASS（离线静态排版预检若做必须显式标为 `[离线静态预检，非实机 Gate 2/3]`）；
   - 【改了 C# DLL / LoadFolders.xml 需重启时】：在 Gate 1 通过后停在【待进游戏实测】状态，简短请用户“重启 RimWorld 1.7 进存档后直接打开面板检查（或回复一声由我继续跑真机验收）”，不要把给 Agent 审图用的 `--screenshot` 或 PowerShell 专属 `$env:TEMP` 甩给用户手动敲。

============================================================
【阶段 4：带实证汇报交付】
============================================================
汇报必须包含以下内容（区分【已自动验证】与【待进游戏实测】，禁止混报 Mock 为实机 PASS）：
1. 范围确认：本次改动/新增的文件与目标窗口，未触碰清单外窗口与已有 panels.json 条目。
2. 自动检验结果：贴出 verify-adaptation.mjs 的原始 Summary 行（PASS / WARN / FAIL / SKIP）及实际跑通的 Gate 层级（若已跑 Gate 3，附暗/亮/窄窗截图核验结论）。
3. 功能验证矩阵：明列哪些 GET 接口已真机跑通、哪些写操作（POST/PUT/DELETE，参见 Gate 1 WRITE_ENDPOINTS_INVENTORY）或受限门禁尚未实机触发、需要用户在游戏里点一下确认。
```
