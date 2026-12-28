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
    /// 单个 WebUI 面板的元数据描述，序列化为 GET /api/v1/omniscreen/panels 的 JSON 项。
    /// </summary>
    public sealed class PanelInfo
    {
        public string id { get; set; }
        public string title { get; set; }
        public string url { get; set; }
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
        /// 获取当前所有生效面板（主动注册优先；启用回退时合并 Config/panels.json 及默认 RimTalk 检测回退）。
        /// </summary>
        public static List<PanelInfo> GetPanels()
        {
            var result = new List<PanelInfo>();
            var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            lock (SyncRoot)
            {
                foreach (PanelInfo item in ExplicitPanels)
                {
                    if (item != null && !string.IsNullOrEmpty(item.id) && seenIds.Add(item.id))
                    {
                        result.Add(new PanelInfo
                        {
                            id = item.id,
                            title = item.title,
                            url = item.url
                        });
                    }
                }
            }

            bool fallbackEnabled = OmniscreenMod.Settings == null || OmniscreenMod.Settings.enableFallbackPanels;
            if (!fallbackEnabled)
            {
                return result;
            }

            // 1. 轻量级配置文件补充 (Mods/Omniscreen/Config/panels.json)，修改后无需重启游戏即可热生效
            foreach (PanelInfo cfgItem in LoadConfigPanelsSafe())
            {
                if (cfgItem != null && !string.IsNullOrEmpty(cfgItem.id) && seenIds.Add(cfgItem.id))
                {
                    result.Add(new PanelInfo
                    {
                        id = cfgItem.id,
                        title = cfgItem.title,
                        url = cfgItem.url
                    });
                }
            }

            // 2. 默认检测与空列表兜底机制：
            //    当没有任何其他 Mod 主动注册（且配置文件为空/缺失），或检测到 RimTalkWebUI 已启用但尚未主动注册时，
            //    自动补充 /api/v1/rimtalk/ui 作为默认测试面板。
            if (!seenIds.Contains(DefaultRimTalkId) && (result.Count == 0 || IsRimTalkWebUiDetected()))
            {
                seenIds.Add(DefaultRimTalkId);
                result.Add(new PanelInfo
                {
                    id = DefaultRimTalkId,
                    title = DefaultRimTalkTitle,
                    url = DefaultRimTalkUrl
                });
            }

            return result;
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
