// AI 辅助生成
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// 面板默认拼合声明（用于同组多窗口默认分屏或标签页合并、拆离与一键归位）。
    /// </summary>
    public sealed class PanelDockSpec
    {
        public string target { get; set; }
        public string side { get; set; }
        public double? ratio { get; set; }
        public bool? openTogether { get; set; }
        public bool? collapsible { get; set; }
        public bool? collapsed { get; set; }
    }

    /// <summary>
    /// 单个 WebUI 面板的元数据描述，序列化为 GET /api/v1/omniscreen/panels 的 JSON 项。
    /// </summary>
    public sealed class PanelInfo
    {
        public string id { get; set; }
        public string title { get; set; }
        public string url { get; set; }
        public string sourceMod { get; set; }
        public bool? allowStyleInjection { get; set; }
        public string adapterCssUrl { get; set; }
        public string groupId { get; set; }
        public string groupTitle { get; set; }
        public PanelDockSpec defaultDock { get; set; }
    }

    /// <summary>
    /// 面向其他 Mod 暴露的极简跨 Mod 面板注册表。
    /// 其他 Mod 可在启动时（如 Mod 构造函数或 [StaticConstructorOnStartup]）直接调用：
    /// Omniscreen.PanelRegistry.Register("rimtalk", "RimTalk", "/api/v1/rimtalk/ui");
    /// </summary>
    public static class PanelRegistry
    {
        public const string DefaultRimTalkId = "rimtalk";
        public const string DefaultRimTalkTitle = "RimTalk";
        public const string DefaultRimTalkUrl = "/api/v1/rimtalk/ui";

        private static readonly object SyncRoot = new object();
        private static readonly List<PanelInfo> ExplicitPanels = new List<PanelInfo>();
        private static readonly List<PanelInfo> DeclarativePanels = new List<PanelInfo>();

        private static DateTime _cachedConfigWriteTimeUtc = DateTime.MinValue;
        private static List<PanelInfo> _cachedConfigPanels = new List<PanelInfo>();

        /// <summary>
        /// 当前由各 Mod 主动调用 Register 注册的面板数量。
        /// </summary>
        public static int ExplicitCount
        {
            get
            {
                lock (SyncRoot)
                {
                    return ExplicitPanels.Count;
                }
            }
        }

        /// <summary>
        /// 注册或更新一个 WebUI 面板。线程安全，重复注册相同 id（忽略大小写）会原地更新标题与 URL。
        /// </summary>
        public static void Register(string id, string title, string url)
        {
            string cleanId = id?.Trim();
            string cleanUrl = url?.Trim();

            if (string.IsNullOrEmpty(cleanId) || string.IsNullOrEmpty(cleanUrl))
            {
                Log.Warning($"[OmniScreen] PanelRegistry.Register 忽略了无效参数 (id='{id}', url='{url}')。");
                return;
            }

            string cleanTitle = string.IsNullOrWhiteSpace(title) ? cleanId : title.Trim();

            lock (SyncRoot)
            {
                int existingIndex = ExplicitPanels.FindIndex(
                    p => string.Equals(p.id, cleanId, StringComparison.OrdinalIgnoreCase));

                if (existingIndex >= 0)
                {
                    ExplicitPanels[existingIndex] = new PanelInfo
                    {
                        id = cleanId,
                        title = cleanTitle,
                        url = cleanUrl
                    };
                }
                else
                {
                    ExplicitPanels.Add(new PanelInfo
                    {
                        id = cleanId,
                        title = cleanTitle,
                        url = cleanUrl
                    });
                }
            }

            Log.Message($"[OmniScreen] 已注册面板: {cleanTitle} (id={cleanId}, url={cleanUrl})");
        }

        /// <summary>
        /// 按 id 移除已主动注册的面板。
        /// </summary>
        public static bool Unregister(string id)
        {
            if (string.IsNullOrWhiteSpace(id))
                return false;

            string cleanId = id.Trim();
            lock (SyncRoot)
            {
                int removed = ExplicitPanels.RemoveAll(
                    p => string.Equals(p.id, cleanId, StringComparison.OrdinalIgnoreCase));
                return removed > 0;
            }
        }

        /// <summary>
        /// 判断指定 id 是否已由某个 Mod 主动注册。
        /// </summary>
        public static bool IsRegistered(string id)
        {
            if (string.IsNullOrWhiteSpace(id))
                return false;

            string cleanId = id.Trim();
            lock (SyncRoot)
            {
                return ExplicitPanels.Any(
                    p => string.Equals(p.id, cleanId, StringComparison.OrdinalIgnoreCase));
            }
        }

        /// <summary>
        /// 清空所有通过代码主动注册的面板。
        /// </summary>
        public static void Clear()
        {
            lock (SyncRoot)
            {
                ExplicitPanels.Clear();
            }
        }

        /// <summary>
        /// 清空所有声明式扫描注册的面板（不会影响代码显式注册的面板）。
        /// </summary>
        public static void ClearDeclarative()
        {
            lock (SyncRoot)
            {
                DeclarativePanels.Clear();
            }
        }

        /// <summary>
        /// 注册或覆盖一条声明式面板（按加载顺序，后扫描到的 Mod 会覆盖先前的同 id 声明式面板）。
        /// </summary>
        public static void RegisterDeclarative(PanelInfo info)
        {
            if (info == null)
                return;

            string cleanId = info.id?.Trim();
            string cleanUrl = info.url?.Trim();
            if (string.IsNullOrEmpty(cleanId) || string.IsNullOrEmpty(cleanUrl))
                return;

            string cleanTitle = string.IsNullOrWhiteSpace(info.title) ? cleanId : info.title.Trim();

            var entry = new PanelInfo
            {
                id = cleanId,
                title = cleanTitle,
                url = cleanUrl,
                sourceMod = info.sourceMod,
                allowStyleInjection = info.allowStyleInjection,
                adapterCssUrl = info.adapterCssUrl,
                groupId = string.IsNullOrWhiteSpace(info.groupId) ? null : info.groupId.Trim(),
                groupTitle = string.IsNullOrWhiteSpace(info.groupTitle) ? null : info.groupTitle.Trim(),
                defaultDock = CloneDockSpec(info.defaultDock)
            };

            lock (SyncRoot)
            {
                int existingIndex = DeclarativePanels.FindIndex(
                    p => string.Equals(p.id, cleanId, StringComparison.OrdinalIgnoreCase));

                if (existingIndex >= 0)
                {
                    DeclarativePanels[existingIndex] = entry;
                }
                else
                {
                    DeclarativePanels.Add(entry);
                }
            }
        }

        /// <summary>
        /// 获取当前所有生效面板：
        /// 1. 代码显式注册 PanelRegistry.Register(...)（最高优先级）
        /// 2. 声明式 &lt;Mod&gt;/OmniScreen/panels.json（后加载覆盖先加载的同 id 项）
        /// 3. Mods/Omniscreen/Config/panels.json（仅当启用回退时）
        /// 4. 默认 RimTalk 检测回退（仅当启用回退时）
        /// </summary>
        public static List<PanelInfo> GetPanels()
        {
            DeclarativeScanner.EnsureScanned();

            var result = new List<PanelInfo>();
            var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            lock (SyncRoot)
            {
                foreach (PanelInfo item in ExplicitPanels)
                {
                    if (item != null && !string.IsNullOrEmpty(item.id) && seenIds.Add(item.id))
                    {
                        result.Add(CloneWithAdapter(item));
                    }
                }

                foreach (PanelInfo decl in DeclarativePanels)
                {
                    if (decl != null && !string.IsNullOrEmpty(decl.id) && seenIds.Add(decl.id))
                    {
                        result.Add(CloneWithAdapter(decl));
                    }
                }
            }

            bool fallbackEnabled = OmniscreenMod.Settings == null || OmniscreenMod.Settings.enableFallbackPanels;
            if (!fallbackEnabled)
            {
                return result;
            }

            // 3. 轻量级配置文件补充 (Mods/Omniscreen/Config/panels.json)，修改后无需重启游戏即可热生效
            foreach (PanelInfo cfgItem in LoadConfigPanelsSafe())
            {
                if (cfgItem != null && !string.IsNullOrEmpty(cfgItem.id) && seenIds.Add(cfgItem.id))
                {
                    result.Add(CloneWithAdapter(cfgItem));
                }
            }

            // 4. 默认检测与空列表兜底机制：
            //    当没有任何其他 Mod 注册（且配置文件为空/缺失），或检测到 RimTalkWebUI 已启用但尚未注册时，
            //    自动补充 /api/v1/rimtalk/ui 作为默认测试面板。
            if (!seenIds.Contains(DefaultRimTalkId) && (result.Count == 0 || IsRimTalkWebUiDetected()))
            {
                seenIds.Add(DefaultRimTalkId);
                result.Add(CloneWithAdapter(new PanelInfo
                {
                    id = DefaultRimTalkId,
                    title = DefaultRimTalkTitle,
                    url = DefaultRimTalkUrl
                }));
            }

            return result;
        }

        private static PanelInfo CloneWithAdapter(PanelInfo src)
        {
            string adapterUrl = !string.IsNullOrEmpty(src.adapterCssUrl)
                ? src.adapterCssUrl
                : ThemeRegistry.GetAdapterCssUrl(src.id);

            return new PanelInfo
            {
                id = src.id,
                title = src.title,
                url = src.url,
                sourceMod = src.sourceMod,
                allowStyleInjection = src.allowStyleInjection,
                adapterCssUrl = adapterUrl,
                groupId = src.groupId,
                groupTitle = src.groupTitle,
                defaultDock = CloneDockSpec(src.defaultDock)
            };
        }

        private static PanelDockSpec CloneDockSpec(PanelDockSpec src)
        {
            if (src == null)
                return null;

            string side = NormalizeDockSide(src.side);
            string target = string.IsNullOrWhiteSpace(src.target) ? null : src.target.Trim();
            double? ratio = null;
            if (src.ratio.HasValue && !double.IsNaN(src.ratio.Value) && !double.IsInfinity(src.ratio.Value))
            {
                ratio = Math.Max(0.15, Math.Min(0.85, src.ratio.Value));
            }

            if (string.IsNullOrEmpty(target) && string.IsNullOrEmpty(side) && !ratio.HasValue &&
                !src.openTogether.HasValue && !src.collapsible.HasValue && !src.collapsed.HasValue)
            {
                return null;
            }

            return new PanelDockSpec
            {
                target = target,
                side = side,
                ratio = ratio,
                openTogether = src.openTogether,
                collapsible = src.collapsible,
                collapsed = src.collapsed
            };
        }

        private static string NormalizeDockSide(string rawSide)
        {
            if (string.IsNullOrWhiteSpace(rawSide))
                return null;

            switch (rawSide.Trim().ToLowerInvariant())
            {
                case "left":
                case "right":
                case "top":
                case "bottom":
                case "tab":
                    return rawSide.Trim().ToLowerInvariant();
                default:
                    return null;
            }
        }

        private static List<PanelInfo> LoadConfigPanelsSafe()
        {
            try
            {
                string rootDir = OmniscreenMod.ResolveModRootDir();
                if (string.IsNullOrEmpty(rootDir))
                    return new List<PanelInfo>();

                string configPath = Path.Combine(rootDir, "Config", "panels.json");
                if (!File.Exists(configPath))
                    return new List<PanelInfo>();

                DateTime writeTimeUtc = File.GetLastWriteTimeUtc(configPath);
                lock (SyncRoot)
                {
                    if (writeTimeUtc == _cachedConfigWriteTimeUtc && _cachedConfigPanels != null)
                    {
                        return new List<PanelInfo>(_cachedConfigPanels);
                    }
                }

                string json = File.ReadAllText(configPath, Encoding.UTF8);
                var parsed = new List<PanelInfo>();
                using (JsonDocument doc = JsonDocument.Parse(json, new JsonDocumentOptions
                {
                    AllowTrailingCommas = true,
                    CommentHandling = JsonCommentHandling.Skip
                }))
                {
                    if (doc.RootElement.ValueKind == JsonValueKind.Array)
                    {
                        foreach (JsonElement elem in doc.RootElement.EnumerateArray())
                        {
                            if (elem.ValueKind != JsonValueKind.Object)
                                continue;

                            string id = TryGetString(elem, "id")?.Trim();
                            string url = TryGetString(elem, "url")?.Trim();
                            string title = TryGetString(elem, "title")?.Trim();

                            if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(url))
                                continue;

                            parsed.Add(new PanelInfo
                            {
                                id = id,
                                title = string.IsNullOrEmpty(title) ? id : title,
                                url = url
                            });
                        }
                    }
                }

                lock (SyncRoot)
                {
                    _cachedConfigWriteTimeUtc = writeTimeUtc;
                    _cachedConfigPanels = parsed;
                    return new List<PanelInfo>(_cachedConfigPanels);
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取 Config/panels.json 失败，已忽略配置文件回退: {ex.Message}");
                return new List<PanelInfo>();
            }
        }

        private static string TryGetString(JsonElement obj, string propName)
        {
            if (obj.TryGetProperty(propName, out JsonElement prop) && prop.ValueKind == JsonValueKind.String)
            {
                return prop.GetString();
            }
            return null;
        }

        private static bool IsRimTalkWebUiDetected()
        {
            try
            {
                var runningMods = LoadedModManager.RunningModsListForReading;
                if (runningMods != null)
                {
                    for (int i = 0; i < runningMods.Count; i++)
                    {
                        var mod = runningMods[i];
                        if (mod != null && string.Equals(mod.PackageIdPlayerFacing, "Longifolene.RimTalkWebUI", StringComparison.OrdinalIgnoreCase))
                        {
                            return true;
                        }
                    }
                }

                return AppDomain.CurrentDomain.GetAssemblies()
                    .Any(a => string.Equals(a.GetName().Name, "RimTalkWebUI", StringComparison.OrdinalIgnoreCase));
            }
            catch
            {
                return false;
            }
        }
    }
}
