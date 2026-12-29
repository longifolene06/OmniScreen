# OmniScreen AI 辅助适配提示词模板

> 直接一键复制下方唯一提示词代码块发给任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可，无需手动拼接；提示词内置 **四阶段硬门禁闭环工作流** 与仓库自带自动化检验脚本 `DevKit/Tools/verify-adaptation.mjs`，避免“编译假绿灯 / 字段大小写错配 / 静默吞错”翻车。  
> 相关规范参考：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md) · 检验工具：[verify-adaptation.mjs](../Tools/verify-adaptation.mjs)

```text
请帮我将 RimWorld Mod（或 RimWorld 本体 Core 的指定窗口）适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

请严格按以下【四阶段硬门禁闭环工作流】执行，禁止跳步，禁止凭“编译通过/语法无错”的假绿灯直接宣称完工。

============================================================
【阶段 1：盘点候选窗口并确认方案（未确认前禁止修改任何文件）】
============================================================
1. 扫描当前目录结构（About/About.xml、Source/、Defs/、WebUI 前端、Textures/、已有 OmniScreen/ 等）；若目标是 RimWorld 本体（Core）或外部 Mod，按其目录结构或我指定的窗口名盘点。
2. 不要把整个 Mod 一锅端，先输出一份简明的【候选窗口 / 主题清单】向我汇报：
   - 已有 WebUI：列出全部现存 HTTP 路由 / 页面入口 / 独立视图 Tab 及用途。
   - 纯游戏内窗口（含本体 Core）：列出扫描到的主要 MainTabWindow / ITab / Window / Dialog / MainButtonDef，并标注“高推荐外置（表格、日志、曲线、状态监控）”与“建议跳过（设置窗、确认框、依赖主画面点选的交互窗）”。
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

一、硬性反耦合与渲染保真红线（所有组合必须遵守）
1. 严格单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 中引用 Omniscreen.dll；C# 调用必须使用运行时反射且缺失时静默跳过；About/About.xml 禁止将 Longifolene.Omniscreen 设为强依赖（modDependencies），仅可选添加 loadAfter。
3. 图片与媒体规范：小人肖像、立绘、物品/派系图标与单帧截图优先直接复用 RIMAPI 原生图片端点；自定义贴图与动态帧必须走 /api/v1/omniscreen/assets/{packageId}/{relPath}、/api/v1/omniscreen/texture 或 /api/v1/omniscreen/frame 二进制端点。严禁在 themes/*.json、panels.json 或 SSE 文本消息中嵌入大体积 Base64 图片（data:image/...）。
4. 独立降级与零破坏：未安装 OmniScreen 或独立浏览器打开时零报错；不破坏现有 API、路由、布局与构建脚本。
5. Fail-Loud 诊断原则（严禁静默吞错掩盖现场）：
   - 严禁写空的 catch (_) {} 吞掉 HTTP 4xx/5xx 失败；严禁用 EventBus 心跳/消息覆盖 HTTP 初始化失败的错误状态提示。
   - 收到关键字段缺失（undefined）的畸形 JSON 报文时，必须在 console.warn 打印原始键名并在界面给出可见提示，严禁默默渲染成排空冒号（:）或空占位符。
6. 渲染保真原则（以最终绘制为准，防止颜色/显示偏移）：
   - 移植游戏内 C# 窗口时，严禁想当然直接读取数据类上的同名字段（如某消息对象的 .color 可能是被混白过的遗留值，而实际画在屏幕上的颜色由渲染方法按类别重新计算）。必须先核对渲染代码（DoWindowContents / *Renderer 中实际传给 GUI.color / Widgets.Label 的最终值）再决定导出与展示逻辑。
   - 前端做暗/亮双主题对比度校正时，应保持色相与饱和度（调整 HSL/Lab 亮度或配置暗/亮两套语义色板），严禁向纯白 (255,255,255) 线性混色提亮导致彩色文本整体漂白发灰。

二、OmniScreen v1.2.0 精确契约（严格核对字段名与签名！）
- 零代码自动发现目录：<TargetRoot>/OmniScreen/
  - panels.json：[{ "id", "title", "url", "allowStyleInjection" }]（数组，支持单 Mod 多面板；已有文件必须增量追加，严禁覆盖）
  - panels/<windowId>/：可选，零 C# 纯静态面板目录（index.html / style.css / app.js）
  - themes/<id>.json：{ id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss }，可选同目录 <id>.css
  - adapters/<panelId>.css：为第三方旧面板注入主题映射样式
  - assets/：按钮九宫格、纹理等静态素材
- 白名单静态托管 URL：/api/v1/omniscreen/assets/{packageId}/{relPath}（仅暴露 OmniScreen/，支持 .html/.css/.js/.json/.png/.svg 等；{packageId} 必须与 <TargetRoot>/About/About.xml 完全一致）
- 前端 1 行 SDK：<script src="/api/v1/omniscreen/sdk/bridge.js"></script>
  - window.OmniScreen 精确返回值与回调形状（注意字段名，禁止盲猜！）：
    - version: string；isEmbedded: boolean
    - getTheme() => { id, colorScheme, tokens }  【注意：主题键名是 .id，不是 .theme！】
    - setTheme(id)
    - onThemeChange(cb, { immediate? }) => unsub；cb 入参为 { id, colorScheme, tokens }  【注意：是 .id，不是 .theme！】
    - getVisibility() => 'visible' | 'minimized' | 'hidden'
    - onVisibilityChange(cb) => unsub；cb 入参为 'visible' | 'minimized' | 'hidden'
    - openSharedSse(url, opts) => EventSource 兼容对象（含 addEventListener / removeEventListener / close / onopen / onmessage / onerror / readyState，【不是】.on() / .off()）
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
  - Omniscreen.EventBus.Publish(string topic, object payload)
  - Omniscreen.EventBus.PublishBinaryFrame(string topic, string mimeType, byte[] data)

三、RimWorld 1.7 / RIMAPI 2.0 后端必读红线（仅路径 3 写 C# 扩展时）
1. 编码前必须先查实机激活的 1.7 RIMAPI.dll（参照 Mods\Omniscreen\Source\Omniscreen.csproj，优先工坊 3593423732\1.7\Assemblies\RIMAPI.dll 或 Mods\RIMAPI\1.7\Assemblies\RIMAPI.dll）。【严禁引用 1.5/1.6 旧版 RIMAPI.dll】——引用 1.6 会导致 dotnet build 0 报错假绿灯，进 1.7 后所有路由因签名不匹配全军覆没！
2. RIMAPI 2.0（RimWorld 1.7）回调签名是 Task Handler(RIMAPI.Http.RimApiContext context)，【严禁使用 1.6 的 HttpListenerContext / HttpListenerResponse】！编码前请先核对 Mods\Omniscreen\Source\OmniscreenExtension.cs 或反编译 1.7 RIMAPI.dll 确认签名。
3. 严禁把含 camelCase 字段的对象直接交给 ResponseBuilder.Success（其内置 SnakeCaseContractResolver 会强转 snake_case）；统一使用 System.Text.Json（显式 PropertyNamingPolicy = JsonNamingPolicy.CamelCase）+ ResponseBuilder.SendRawJson。
4. 【EventBus 序列化大小写契约】：OmniScreen EventBus.Publish(topic, payload) 使用 System.Text.Json PropertyNamingPolicy = JsonNamingPolicy.CamelCase（DictionaryKeyPolicy = null），标准 C# PascalCase DTO 属性会自动序列化为 camelCase，字典键原样保留。若传入 Dictionary 或需兼容早期未更新的 OmniScreen，请确保字典键为 camelCase（或标注 [JsonPropertyName]），且必须在 Gate 2 (--live) 中实测核对 HTTP 与 EventBus 两条链路的 JSON 键名 100% 一致！

四、实施细则（仅执行我确认的“目标窗口 + 改造方式 + 适配内容”组合）
- 垂直切片优先（防一次盲写数千行未验代码）：若选中窗口包含多个复杂子视图/交互面板，优先先做完核心主视图的最小端到端版本并跑通实机 Gate 2/3，确认链路和色彩无误后再按子视图增量扩展。
- 改造方式：
  - 方式 A（原地改造本 Mod）：<TargetRoot> 为当前 Mod 根目录；仅改与勾选窗口相关的部分。
  - 方式 B（新建独立伴生 / 补丁 Mod）：绝不改原 Mod 或本体任何文件；在旁边新建 <TargetRoot> 与无强依赖 About/About.xml。优先零 C#（路径 1 / 路径 2 禁止多余 DLL）；仅路径 3 确有 RIMAPI 数据缺口时允许携带最小数据桥接 DLL。
- 选项 1：WebUI 面板接入 / 新建（逐窗口隔离，增量追加 panels.json）：
  - 路径 1（已有 WebUI 路由）：方式 A 接入 bridge.js、32 令牌（保留 var(--token, fallback) 且暗/亮 WCAG >= 4.5:1）、body.embedded-mode 去外框、onVisibilityChange 最小化降频、openSharedSse/subscribe 复用连接；方式 B 写 <TargetRoot>/OmniScreen/adapters/<panelId>.css。
  - 路径 2（无 WebUI，RIMAPI 现成接口已够用，零 C# 首选）：在 <TargetRoot>/OmniScreen/panels/<windowId>/ 写原生零构建 HTML/CSS/JS，panels.json 指向 /api/v1/omniscreen/assets/{packageId}/panels/<windowId>/index.html，完整遵守上述 SDK/令牌/降频/复用/Fail-Loud 规范。
  - 路径 3（无 WebUI，RIMAPI 存在数据缺口）：按上方“RIMAPI 2.0 后端红线”仅针对勾选窗口补最小 IRimApiExtension 数据端点；前端页面同路径 2。
- 选项 2：主题包提取（方式 A / 方式 B 通用，零 C# 改动）：
  - 不改原 Mod 游戏内 XML/Textures/C#；复制核心按钮/纹理到 <TargetRoot>/OmniScreen/assets/（禁 Base64）；生成 <TargetRoot>/OmniScreen/themes/<theme-id>.json（含 swatch、全部 32 个 tokens 且 WCAG >= 4.5:1、可选同目录 <theme-id>.css 九宫格 border-image）。

============================================================
【阶段 3：自动化硬门禁检验与失败驱动迭代（严禁口头打勾！）】
============================================================
修改并编译完成后，【必须】执行 OmniScreen 自带自动化检验脚本逐关验证；任何一关出现 [FAIL] 均不得交差，必须定位根因修复后重跑全部关卡，直到全部通过：

1. Gate 1 — 静态、ABI、SDK 误用与 WCAG 对比度（离线必跑，必须 0 FAIL）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetRoot>"
   （自动核验：UTF-8 无 BOM JSON、32 令牌、WCAG >= 4.5:1、无 Base64、无 Omniscreen.dll 硬引用、无 RIMAPI 1.5/1.6 误引与 HttpListenerContext 残留、EventBus 序列化大小写、bridge.js .theme/.on 误用、JS 语法。）

2. Gate 2 — 真机运行时契约校验（连真实 RimWorld `127.0.0.1:8767`，必须 0 FAIL）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetRoot>" --live
   （自动核验：面板已注册且返回 200、所有自定义 GET 端点非 404/500、真实 HTTP 响应与真实 EventBus SSE 推送的 JSON 键名大小写与前端 JS 消费逐一匹配、RimWorld Player.log 无 TypeLoadException/MissingMethodException 等红字。）
   - 【严禁 Mock 冒充真机 Gate 2】：禁止自建“本地同构 Mock 服务器”去跑 `--live` 并把 Mock 跑出的 PASS 数当作 Gate 2 验收结果（自己写 Mock 测自己前端永远假绿灯）。

3. Gate 3 — 无头浏览器渲染与视觉肉眼核验（连真机服务必跑）：
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetRoot>" --live --screenshot "<tmpShotDir>"
   （自动核验：0 console.error、0 未捕获异常、0 HTTP 4xx/5xx、无成排空冒号/undefined/NaN 占位符异常；随后【必须】用读图工具亲眼检查生成的 rimworld 暗色与 ratkin 亮色 PNG 截图，确认真实数据渲染正常、彩色标签未漂白失真、排版与对比度无瑕疵。）
   - 注：若仅因暂未连接真机而做“前端排版/双主题离线截图预检”，可用本地静态/Mock 页面截图自检，但必须显式标注为 `[离线静态预检，非实机 Gate 2/3]`，绝不替代实机验收。

4. 沙盒拦截、热重载与等待重启流程（严禁把验收甩锅给用户！）：
   - 【终端沙盒拦截本机回环时】：若 `--live` 访问 `127.0.0.1:8767` 是被当前工具的终端沙盒拦截（`EACCES`/`EPERM`），而非 RimWorld 未启动，应按工具规范单独申请非沙盒/本机回环网络权限重跑该条命令，不要直接当成“游戏未启动”放弃实机验收。
   - 【仅改前端 / JSON / CSS（未改动 C# DLL 或 LoadFolders.xml）】：无需重启 RimWorld！直接调用 `POST /api/v1/omniscreen/rescan`（如有新增面板/主题）后，由你（Agent）直接连真机跑完 Gate 2 + Gate 3 并审图。
   - 【新增或修改了 C# DLL / LoadFolders.xml】：正在运行的 RimWorld 无法热重载新 DLL。若工具环境具备独立实机探针（如 `rimworld-probe`）可优先跑探针；否则在确保 Gate 1 为 0 FAIL 后，明确停在【待实机验收】状态，简短请用户“重启 RimWorld 1.7 进入存档后回复一声，由我继续执行实机 Gate 2/3 验收并审图”，【不要】草率结案，也【不要】把给 Agent 审图用的 `--screenshot` 参数或依赖特定 Shell 的 `$env:TEMP` 路径塞进命令甩给用户手动敲（若用户要求附带手动诊断命令，仅提供精简的 `--live` 即可）。

============================================================
【阶段 4：带实证汇报交付】
============================================================
汇报必须区分【最终完工】与【待重启后实机验收】，并包含以下实证内容（禁止只贴空口勾选列表，禁止把 Mock 结果混报为实机 PASS）：
1. 范围确认：本次仅改动/新增了哪些文件与目标窗口，未触碰清单外窗口与已有 panels.json 条目。
2. 自动检验原始结果：分别列出 Gate 1 与实机 Gate 2/3 的原始 Summary 行（`PASS / WARN / FAIL / SKIP`）；若处于“待重启后实机验收”，明写 `Gate 2/3: 待真机重启后由 Agent 继续执行`。
3. 线缆格式与视觉实证：若已完成真机 Gate 2/3，汇报实测端点状态码、真实 JSON/SSE 顶层键名样本，以及暗/亮双主题截图的肉眼核验结论。
```
