# OmniScreen AI 辅助适配提示词模板

> **使用方式**：直接复制下方唯一提示词代码块发给任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可。  
> **关于 `DevKit/` 放置位置**：优先原地引用 `Mods\Omniscreen\DevKit\`（零副本、永远最新）；仅当你的 AI 工具以单个 Mod 为沙盒工作区、读不到外部目录时，可临时将 `DevKit/` 复制进目标 Mod 根目录，**适配验收完成后记得删除该临时副本**，避免提交进仓库或上传工坊。  
> 相关文档：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md) · 检验工具：[verify-adaptation.mjs](../Tools/verify-adaptation.mjs)

```text
请帮我将 RimWorld Mod（或 RimWorld 本体 Core 的指定窗口）适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

请严格按【四阶段 + 渐进式按需读文档】工作流执行，禁止跳步，禁止凭印象盲猜接口签名，禁止用自写 Mock 冒充实机通过。

【定位 DevKit 目录】
优先查找 `<当前目标 Mod>/DevKit/`；若不存在则使用 `<RimWorldDir>/Mods/Omniscreen/DevKit/`。
后续文档与校验脚本均从此 `<DevKit>` 读取；若当前工作区完全读不到 `DevKit/`，请先停下来让我提供路径或临时拷入工作区，不要凭记忆盲写契约。

============================================================
【阶段 1：盘点候选窗口并确认方案（未确认前禁止修改任何文件）】
============================================================
1. 扫描目标目录（About/About.xml、Source/、Defs/、WebUI 前端、Textures/、已有 OmniScreen/ 等），不要把整个 Mod 一锅端，先输出简明的【候选窗口 / 主题清单】：
   - 已有 WebUI：列出全部现存 HTTP 路由 / 页面入口 / 独立视图 Tab 及用途。
   - 纯游戏内窗口（含本体 Core）：列出主要 MainTabWindow / ITab / Window / Dialog / MainButtonDef，标注“高推荐外置（持续更新的日志/弹幕/监控/曲线）”与“默认排除（设置窗、低频工具、一次性弹窗、依赖主画面点选）”。
   - 仅当本 Mod 属于专门的 UI 皮肤 / 视觉重绘 Mod（如 YART / RimThemes，具独立按钮贴图或强辨识度美术体系）时，才列出可提取的主题套数。
   - 若已有 OmniScreen/panels.json：列出已登记面板以便增量追加。
2. 遵循【克制准入原则（严禁把 OmniScreen 变成垃圾场）】，给出精简推荐方案并请我一次确认 3 项，等待回复后再进入阶段 2：
   - ① 目标范围（Scope）：默认仅推荐最适合常驻第二屏的 **1 个**（至多 2 个）核心信息窗口；若选定的 2 个窗口在游戏内原本是一体式分屏/可折叠侧栏关系，优先在 `panels.json` 声明 `groupId`/`groupTitle`/`defaultDock` 让 OmniScreen 原生复合拼合；首版只带最高频的 1~2 项轻交互，不要把次级弹窗和全部写操作一锅端搬进来；其余窗口明确排除，禁止顺手改。
   - ② 改造方式（二选一）：方式 A 原地改造本 Mod / 方式 B 新建独立伴生或补丁 Mod（适配本体 Core 或未维护第三方 Mod 时自动锁定方式 B）。
   - ③ 适配内容（按需勾选，切勿默认全勾）：
     - 选项 1：WebUI 面板接入/新建（逐窗标出最轻路径：路径 1 已有路由接入 / 路径 2 零 C# 静态面板直调 RIMAPI / 路径 3 补最小 IRimApiExtension 数据端点；面板内无需重复制作配色选择器，OmniScreen 外壳每个窗口的 `⚙` 已原生提供单窗独立配色与「跟随全局」）
     - 选项 2：主题包提取（**默认不推荐！** 仅限专门的 UI 皮肤/视觉主题 Mod 或我明确要求时才推荐；普通功能型 Mod 即使自带深色窗口，也不要往 OmniScreen 全局主题库塞雷同主题，面板直接复用 OmniScreen 现有主题即可）

============================================================
【阶段 2：按需披露规范后再编码】
============================================================
一、7 条永驻硬红线（所有分支通用）
1. 单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 引用 Omniscreen.dll（C# 调用仅限运行时反射）；About.xml 禁止将 Longifolene.Omniscreen 设为强依赖（modDependencies），仅可选加 loadAfter。
3. 媒体规范：禁止在 JSON / SSE 文本中嵌入大体积 Base64 图片（data:image/...）。
4. 独立运行与零破坏：脱离 OmniScreen 独立运行时必须可正常打开且零报错——带 C# 扩展的面板/伴生 Mod 须自带独立首页路由（如 `/api/v1/<ext>/ui`）并在游戏内 Mod 设置页提供双态连接指南（无 OmniScreen 时展示本机/局域网地址与打开按钮；检测到 OmniScreen 启用时隐藏冗长指南，仅留提示与「前往 OmniScreen 设置」按钮）；不破坏现有功能、路由与已有 `panels.json` 条目（增量追加）。
5. Fail-Loud 诊断：禁止空 catch 吞掉 HTTP 4xx/5xx，禁止用总线心跳覆盖 HTTP 失败提示；关键字段缺失（undefined）时在 console.warn 输出实际键名并给出可见提示。
6. 渲染保真与媒体全分支审计：移植游戏内 C# 窗口时以最终渲染代码（DoWindowContents / *Renderer 实际传给 GUI.color / Widgets.Label / GUI.DrawTexture / PortraitsCache.Get 的值）为准，勿盲信数据类同名字段；**必须追完每一处图片/贴图/肖像加载器（本地磁盘图、Unity Textures 路径、远程 http(s):// 预览图、小人肖像）的所有分支，严禁把非空 texPath/imageUrl/portrait 静默过滤为空（例如用 `!StartsWith("http")` 丢弃远程安利横幅）**；按钮 `:hover` 必须成对使用 `var(--btn-bg-hover)` 与 `var(--btn-text-hover, var(--btn-text))`（主按钮对应 `--btn-primary-bg-hover` / `--btn-primary-text-hover`）以兼容反色主题；复杂多子视图窗口先做完核心主视图并确认无误后再增量扩展。
7. 脱离游戏内窗口保活：玩家使用 OmniScreen 副屏时通常会**隐藏/关闭游戏内原窗口**！必须排查目标 Mod 是否把数据生成、定时推进或缓存刷新绑定在 `Window.DoWindowContents` 或 `Find.WindowStack.IsOpen<T>()` 门控上；若是，必须通过副屏活跃租约（WebUI Lease / `GameComponentTick` 或按需刷新）保证**游戏内窗口隐藏后副屏依然持续更新**，并在阶段 4 汇报中明确确认这一点。

二、渐进式按需阅读（确认分支后，只读本次用得到的 `<DevKit>/Docs/INTEGRATION_GUIDE.md` 章节）
- 涉及任何声明式配置（panels.json、零 C# 静态面板 panels/<id>/、themes/<id>.json、adapters/<panelId>.css、assets/）→ 必读 `Tier L0`
- 涉及 WebUI 前端（路径 1 方式 A / 路径 2 / 路径 3 前端：bridge.js 精确返回形状、.embedded-mode、34 个标准 CSS 语义令牌、最小化降频、共享信道与原生 Keyed 本地化）→ 必读 `Tier L1`（**多语言提示**：新写或改造 WebUI 面板时，优先将文案放入目标 Mod 原生 `Languages/<Lang>/Keyed/*.xml` 并通过 `OmniScreen.getTranslations('<MyPrefix>_')` + `OmniScreen.formatString(...)` 读取，无需在 JS 中重复手写多语言词典，天然兼容社区汉化/外语补丁包）
- 仅路径 3（需写 C# IRimApiExtension 或软反射 EventBus：RimWorld 1.7 / RIMAPI 2.0 必读红线、RimApiContext、SendRawJson、独立路由与双态 Mod 设置页连接指南）→ 必读 `Tier L2` + `独立运行与游戏内连接指南规范`
- 涉及肖像、立绘、贴图或动态帧 → 必读 `媒体与图片传输规范`
- 需查完整接口清单或兼容别名时，按需查阅 `<DevKit>/Docs/API_CONTRACT_AND_ROADMAP.md`

============================================================
【阶段 3：零配置自适应门禁校验（绝不逼开发者折腾环境）】
============================================================
修改并编译完成后，调用 `<DevKit>/Tools/verify-adaptation.mjs` 按当前环境能力自动裁剪校验层级，任何已跑关卡出现 [FAIL] 均须修复重跑：
1. Gate 1（任何环境必跑，必须 0 FAIL）：
   node "<DevKit>\Tools\verify-adaptation.mjs" --mod "<TargetRoot>"
2. 环境探测（1 秒判断真机门禁是否就绪，零配置门槛）：
   node "<DevKit>\Tools\verify-adaptation.mjs" --env-check
   - 若仅受终端沙盒拦截回环（SANDBOX_BLOCKED）且当前工具支持单独放行，申请放行该单条校验命令；
   - 若仅改前端/JSON/CSS（未改 C# DLL），无需重启游戏，调用 POST /api/v1/omniscreen/rescan 后直接跑真机 Gate 2 / Gate 3。
3. Gate 2 & Gate 3（仅当环境探测 READY 时自动执行，必须 0 FAIL）：
   node "<DevKit>\Tools\verify-adaptation.mjs" --mod "<TargetRoot>" --live --screenshot "<tmpShotDir>"
   并用读图工具亲眼检查生成的暗色、亮色及窄窗（420x640）截图：**逐项对照游戏内原窗口核验布局、配色对比度以及每一类图片/横幅/小人肖像是否真实加载显示（不得无声消失或裂图）**。
4. 受限降级：若工具环境无法出沙盒、未装浏览器或改了 C# DLL 需重启游戏，绝不要求用户配置环境、绝不用自写 Mock 冒充真机 Gate 2、也不要甩带 `--screenshot` / `$env:TEMP` 的命令给用户——停在【Gate 1 通过，待进游戏实测】并交给人进游戏检查（或重启后回复我继续验收）。

============================================================
【阶段 4：带实证汇报交付】
============================================================
1. 范围确认：改动/新增的文件与目标窗口清单（确认未触碰清单外窗口）。
2. 自动检验结果：贴出 verify-adaptation.mjs 的原始 Summary 行与实际跑通的 Gate 层级（跑了 Gate 3 则附审图结论）。
3. 功能验证矩阵：明列哪些 GET 接口已真机跑通、每一类游戏内图片/肖像来源的映射状态（若有主动省略项必须明示原因）、**隐藏游戏内原窗口后数据是否仍能持续更新的核查结论**，以及哪些写操作（POST/PUT/DELETE，见 WRITE_ENDPOINTS_INVENTORY）或受限门禁需进游戏顺手点测。
4. 临时副本清理提醒：若检测到 `<TargetRoot>/DevKit/` 是临时拷入的副本，明确提醒我在提交 Git 或上传创意工坊前删除它。
```
