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
    /// 主题色板预览信息（所有属性均为精确 camelCase 以保证前端契约一致）。
    /// </summary>
    public sealed class ThemeSwatchInfo
    {
        public string bg { get; set; }
        public string border { get; set; }
        public List<string> dots { get; set; }
        public string btnBg { get; set; }
        public string btnBorder { get; set; }
        public string btnRadius { get; set; }
        public string barRadius { get; set; }
        public string btnClipPath { get; set; }
        public string btnImageUrl { get; set; }
    }

    /// <summary>
    /// 主题清单 DTO（所有属性均为精确 camelCase 以保证前端契约一致）。
    /// </summary>
    public sealed class ThemeManifest
    {
        public string id { get; set; }
        public int? order { get; set; }
        public string name { get; set; }
        public string nameEn { get; set; }
        public string colorScheme { get; set; }
        public string sourceMod { get; set; }
        public string sourceModName { get; set; }
        public string sourceModIconUrl { get; set; }
        public bool isBuiltin { get; set; }
        public ThemeSwatchInfo swatch { get; set; }
        public Dictionary<string, string> tokens { get; set; }
        public string extraCss { get; set; }
        public string cssUrl { get; set; }
    }

    /// <summary>
    /// OmniScreen 统一主题与子面板适配器 CSS 注册表。
    /// </summary>
    public static class ThemeRegistry
    {
        public const string DefaultThemeId = "rimworld";
        public const string InGameLiveThemeId = "ingame-live";
        private const long MaxInlineCssBytes = 256 * 1024;

        private sealed class AdapterEntry
        {
            public string panelId;
            public string css;
            public string sourceMod;
            public string cssUrl;
        }

        private static readonly object SyncRoot = new object();

        private static readonly List<ThemeManifest> BuiltinThemes = new List<ThemeManifest>();
        private static readonly HashSet<string> BuiltinIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private static bool _builtinsLoadedFromDisk;

        private static readonly List<ThemeManifest> ExplicitThemes = new List<ThemeManifest>();
        private static readonly List<ThemeManifest> DeclarativeThemes = new List<ThemeManifest>();

        private static readonly Dictionary<string, AdapterEntry> ExplicitAdapters = new Dictionary<string, AdapterEntry>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<string, AdapterEntry> DeclarativeAdapters = new Dictionary<string, AdapterEntry>(StringComparer.OrdinalIgnoreCase);

        static ThemeRegistry()
        {
            EnsureBuiltinsLoaded();
        }

        /// <summary>
        /// 确保内置主题已从 OmniScreen/themes/*.json（及同名 *.css）加载；
        /// 若启动早期目录尚未就绪或目录缺失，则先提供最小 rimworld 兜底并在后续重扫时补齐。
        /// </summary>
        public static void EnsureBuiltinsLoaded()
        {
            lock (SyncRoot)
            {
                if (_builtinsLoadedFromDisk)
                    return;

                string rootDir = OmniscreenMod.ResolveModRootDir();
                if (!string.IsNullOrEmpty(rootDir) && Directory.Exists(rootDir))
                {
                    string themesDir = ResolveThemesSubdir(rootDir);
                    if (!string.IsNullOrEmpty(themesDir))
                    {
                        ReloadBuiltinsFromDirLocked(themesDir);
                    }
                }

                if (BuiltinThemes.Count == 0)
                {
                    AddBuiltinLocked(BuildEmergencyRimWorldFallback());
                }
            }
        }

        /// <summary>
        /// 从指定目录重新加载内置主题清单（*.json + 同名 *.css），供启动与 /rescan 复用。
        /// </summary>
        internal static int ReloadBuiltinsFromDir(string themesDir)
        {
            if (string.IsNullOrWhiteSpace(themesDir) || !Directory.Exists(themesDir))
                return 0;

            lock (SyncRoot)
            {
                return ReloadBuiltinsFromDirLocked(themesDir);
            }
        }

        private static int ReloadBuiltinsFromDirLocked(string themesDir)
        {
            var loaded = new List<ThemeManifest>();
            var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            try
            {
                string[] files = Directory.GetFiles(themesDir, "*.json")
                    .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                    .ToArray();

                for (int i = 0; i < files.Length; i++)
                {
                    try
                    {
                        string json = File.ReadAllText(files[i], Encoding.UTF8);
                        ThemeManifest manifest = ParseManifestFromJson(json, "OmniScreen", themesDir, isBuiltin: true);
                        if (manifest != null && seenIds.Add(manifest.id))
                        {
                            loaded.Add(manifest);
                        }
                    }
                    catch (Exception ex)
                    {
                        Log.Warning($"[OmniScreen] 读取内置主题文件失败 ({files[i]}): {ex.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 扫描内置主题目录失败 ({themesDir}): {ex.Message}");
            }

            if (loaded.Count == 0)
            {
                if (BuiltinThemes.Count == 0)
                {
                    AddBuiltinLocked(BuildEmergencyRimWorldFallback());
                }
                return 0;
            }

            loaded.Sort((a, b) =>
            {
                int oa = a.order ?? int.MaxValue;
                int ob = b.order ?? int.MaxValue;
                int cmp = oa.CompareTo(ob);
                return cmp != 0 ? cmp : string.Compare(a.id, b.id, StringComparison.OrdinalIgnoreCase);
            });

            BuiltinThemes.Clear();
            BuiltinIds.Clear();

            for (int i = 0; i < loaded.Count; i++)
            {
                AddBuiltinLocked(loaded[i]);
            }

            if (!BuiltinIds.Contains(DefaultThemeId))
            {
                ThemeManifest fallback = BuildEmergencyRimWorldFallback();
                fallback.isBuiltin = true;
                fallback.sourceMod = "OmniScreen";
                EnsureHoverContrastTokens(fallback.tokens);
                BuiltinThemes.Insert(0, fallback);
                BuiltinIds.Add(fallback.id);
            }

            _builtinsLoadedFromDisk = true;
            return loaded.Count;
        }

        private static string ResolveThemesSubdir(string rootDir)
        {
            try
            {
                string[] dirs = Directory.GetDirectories(rootDir);
                for (int i = 0; i < dirs.Length; i++)
                {
                    if (string.Equals(Path.GetFileName(dirs[i]), "OmniScreen", StringComparison.OrdinalIgnoreCase))
                    {
                        string[] subDirs = Directory.GetDirectories(dirs[i]);
                        for (int j = 0; j < subDirs.Length; j++)
                        {
                            if (string.Equals(Path.GetFileName(subDirs[j]), "themes", StringComparison.OrdinalIgnoreCase))
                                return subDirs[j];
                        }
                    }
                }
            }
            catch
            {
            }

            return null;
        }

        /// <summary>
        /// 显式 C# 注册或更新主题（不能覆盖内置主题）。
        /// </summary>
        public static void Register(ThemeManifest manifest)
        {
            EnsureBuiltinsLoaded();
            ThemeManifest normalized = NormalizeManifest(manifest, null, false);
            if (normalized == null)
                return;

            lock (SyncRoot)
            {
                if (BuiltinIds.Contains(normalized.id))
                {
                    Log.Warning($"[OmniScreen] ThemeRegistry.Register 拒绝覆盖内置主题: {normalized.id}");
                    return;
                }

                UpsertList(ExplicitThemes, normalized);
            }
        }

        /// <summary>
        /// 声明式扫描注册主题（不能覆盖内置主题；重新扫描时会被清空）。
        /// </summary>
        public static void RegisterDeclarative(ThemeManifest manifest)
        {
            EnsureBuiltinsLoaded();
            ThemeManifest normalized = NormalizeManifest(manifest, manifest?.sourceMod, false);
            if (normalized == null)
                return;

            lock (SyncRoot)
            {
                if (BuiltinIds.Contains(normalized.id))
                {
                    Log.Warning($"[OmniScreen] 声明式主题忽略与内置主题同名的 ID: {normalized.id} (source={normalized.sourceMod})");
                    return;
                }

                UpsertList(DeclarativeThemes, normalized);
            }
        }

        /// <summary>
        /// 从主题清单 JSON 解析并注册主题，可选自动关联同目录下的 &lt;id&gt;.css。
        /// </summary>
        public static bool RegisterFromJson(string json, string sourceMod = null, bool isDeclarative = false, string themeDir = null)
        {
            ThemeManifest manifest = ParseManifestFromJson(json, sourceMod, themeDir, isBuiltin: false);
            if (manifest == null)
                return false;

            if (isDeclarative)
            {
                RegisterDeclarative(manifest);
            }
            else
            {
                Register(manifest);
            }

            return true;
        }

        private static ThemeManifest ParseManifestFromJson(string json, string sourceMod, string themeDir, bool isBuiltin)
        {
            if (string.IsNullOrWhiteSpace(json))
                return null;

            try
            {
                using (JsonDocument doc = JsonDocument.Parse(json, new JsonDocumentOptions
                {
                    AllowTrailingCommas = true,
                    CommentHandling = JsonCommentHandling.Skip
                }))
                {
                    JsonElement root = doc.RootElement;
                    if (root.ValueKind != JsonValueKind.Object)
                        return null;

                    string id = TryGetString(root, "id")?.Trim();
                    if (string.IsNullOrEmpty(id))
                        return null;

                    int? order = TryGetInt(root, "order");
                    string name = TryGetString(root, "name")?.Trim();
                    string nameEn = TryGetString(root, "nameEn")?.Trim();
                    string colorScheme = TryGetString(root, "colorScheme")?.Trim();
                    string jsonSourceMod = TryGetString(root, "sourceMod")?.Trim();
                    string extraCss = TryGetString(root, "extraCss");
                    string cssUrl = TryGetString(root, "cssUrl")?.Trim();

                    ThemeSwatchInfo swatch = ParseSwatch(root);
                    Dictionary<string, string> tokens = ParseTokens(root);

                    string effectiveSource = !string.IsNullOrEmpty(sourceMod) ? sourceMod.Trim() : jsonSourceMod;
                    string assetPkg = isBuiltin ? "Longifolene.Omniscreen" : effectiveSource;

                    if (!string.IsNullOrEmpty(themeDir) && Directory.Exists(themeDir))
                    {
                        string adjacentCssPath = FindFileCaseInsensitive(themeDir, id + ".css");
                        if (!string.IsNullOrEmpty(adjacentCssPath))
                        {
                            if (string.IsNullOrEmpty(cssUrl) && !string.IsNullOrEmpty(assetPkg))
                            {
                                string cssFileName = Path.GetFileName(adjacentCssPath);
                                cssUrl = "/api/v1/omniscreen/assets/" + Uri.EscapeDataString(assetPkg) + "/themes/" + Uri.EscapeDataString(cssFileName);
                            }

                            if (string.IsNullOrEmpty(extraCss))
                            {
                                try
                                {
                                    var fi = new FileInfo(adjacentCssPath);
                                    if (fi.Exists && fi.Length <= MaxInlineCssBytes)
                                    {
                                        extraCss = File.ReadAllText(adjacentCssPath, Encoding.UTF8);
                                    }
                                }
                                catch (Exception ex)
                                {
                                    Log.Warning($"[OmniScreen] 读取主题附加 CSS 失败 ({adjacentCssPath}): {ex.Message}");
                                }
                            }
                        }
                    }

                    return new ThemeManifest
                    {
                        id = id,
                        order = order,
                        name = string.IsNullOrEmpty(name) ? id : name,
                        nameEn = string.IsNullOrEmpty(nameEn) ? (string.IsNullOrEmpty(name) ? id : name) : nameEn,
                        colorScheme = string.Equals(colorScheme, "light", StringComparison.OrdinalIgnoreCase) ? "light" : "dark",
                        sourceMod = effectiveSource,
                        sourceModName = TryGetString(root, "sourceModName")?.Trim(),
                        sourceModIconUrl = TryGetString(root, "sourceModIconUrl")?.Trim(),
                        isBuiltin = isBuiltin,
                        swatch = swatch,
                        tokens = tokens,
                        extraCss = extraCss,
                        cssUrl = cssUrl
                    };
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 解析主题清单 JSON 失败 (source={sourceMod}): {ex.Message}");
                return null;
            }
        }

        /// <summary>
        /// 按 ID 移除非内置主题。
        /// </summary>
        public static bool Unregister(string id)
        {
            EnsureBuiltinsLoaded();
            if (string.IsNullOrWhiteSpace(id))
                return false;

            string cleanId = id.Trim();
            lock (SyncRoot)
            {
                if (BuiltinIds.Contains(cleanId))
                    return false;

                int removedExplicit = ExplicitThemes.RemoveAll(t => string.Equals(t.id, cleanId, StringComparison.OrdinalIgnoreCase));
                int removedDecl = DeclarativeThemes.RemoveAll(t => string.Equals(t.id, cleanId, StringComparison.OrdinalIgnoreCase));
                return removedExplicit > 0 || removedDecl > 0;
            }
        }

        /// <summary>
        /// 清空所有声明式主题与声明式适配器（保留内置主题、显式主题、ingame-live 与显式适配器）。
        /// </summary>
        public static void ClearDeclarative()
        {
            lock (SyncRoot)
            {
                DeclarativeThemes.Clear();
                DeclarativeAdapters.Clear();
            }
        }

        /// <summary>
        /// 返回当前全部主题：内置固定顺序 -> ingame-live -> 其他外部主题。
        /// </summary>
        public static List<ThemeManifest> GetThemes()
        {
            EnsureBuiltinsLoaded();
            var result = new List<ThemeManifest>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            lock (SyncRoot)
            {
                // 1. 内置主题（固定顺序）
                foreach (ThemeManifest t in BuiltinThemes)
                {
                    if (seen.Add(t.id))
                        result.Add(CloneManifest(t));
                }

                // 2. ingame-live 优先置于内置之后
                ThemeManifest liveExplicit = ExplicitThemes.FirstOrDefault(t => string.Equals(t.id, InGameLiveThemeId, StringComparison.OrdinalIgnoreCase));
                ThemeManifest liveDecl = DeclarativeThemes.FirstOrDefault(t => string.Equals(t.id, InGameLiveThemeId, StringComparison.OrdinalIgnoreCase));
                ThemeManifest live = liveExplicit ?? liveDecl;
                if (live != null && seen.Add(live.id))
                {
                    result.Add(CloneManifest(live));
                }

                // 3. 其余外部主题（显式优先，后声明式）
                foreach (ThemeManifest t in ExplicitThemes)
                {
                    if (seen.Add(t.id))
                        result.Add(CloneManifest(t));
                }

                foreach (ThemeManifest t in DeclarativeThemes)
                {
                    if (seen.Add(t.id))
                        result.Add(CloneManifest(t));
                }
            }

            return result;
        }

        /// <summary>
        /// 按 ID 查找单个主题副本，找不到时返回 null。
        /// </summary>
        public static ThemeManifest GetTheme(string id)
        {
            EnsureBuiltinsLoaded();
            if (string.IsNullOrWhiteSpace(id))
                return null;

            string cleanId = id.Trim();
            lock (SyncRoot)
            {
                ThemeManifest builtin = BuiltinThemes.FirstOrDefault(t => string.Equals(t.id, cleanId, StringComparison.OrdinalIgnoreCase));
                if (builtin != null)
                    return CloneManifest(builtin);

                ThemeManifest exp = ExplicitThemes.FirstOrDefault(t => string.Equals(t.id, cleanId, StringComparison.OrdinalIgnoreCase));
                if (exp != null)
                    return CloneManifest(exp);

                ThemeManifest decl = DeclarativeThemes.FirstOrDefault(t => string.Equals(t.id, cleanId, StringComparison.OrdinalIgnoreCase));
                if (decl != null)
                    return CloneManifest(decl);
            }

            return null;
        }

        /// <summary>
        /// 获取当前激活的主题 ID（若配置中的外部主题尚未加载或已移除，则回退为 rimworld）。
        /// </summary>
        public static string GetActiveThemeId()
        {
            string stored = OmniscreenMod.Settings?.activeThemeId;
            if (!string.IsNullOrWhiteSpace(stored))
            {
                ThemeManifest found = GetTheme(stored);
                if (found != null)
                    return found.id;
            }

            return DefaultThemeId;
        }

        /// <summary>
        /// 切换激活主题并持久化到 ModSettings，可选通过 EventBus 广播 omniscreen:theme。
        /// </summary>
        public static bool SetActiveTheme(string id, bool broadcast = true)
        {
            ThemeManifest theme = GetTheme(id);
            if (theme == null)
                return false;

            try
            {
                if (OmniscreenMod.Settings != null)
                {
                    OmniscreenMod.Settings.activeThemeId = theme.id;
                    OmniscreenMod.Settings.Write();
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 保存 activeThemeId 设置失败: {ex.Message}");
            }

            if (broadcast)
            {
                EventBus.Publish("omniscreen:theme", new
                {
                    id = theme.id,
                    colorScheme = theme.colorScheme,
                    theme = theme
                });
            }

            return true;
        }

        /// <summary>
        /// 显式注册指定子面板的适配器 CSS。
        /// </summary>
        public static void RegisterAdapterCss(string panelId, string css, string sourceMod = null, string cssUrl = null)
        {
            if (string.IsNullOrWhiteSpace(panelId))
                return;

            string cleanId = panelId.Trim();
            lock (SyncRoot)
            {
                ExplicitAdapters[cleanId] = new AdapterEntry
                {
                    panelId = cleanId,
                    css = css ?? string.Empty,
                    sourceMod = sourceMod,
                    cssUrl = cssUrl
                };
            }
        }

        internal static void RegisterDeclarativeAdapterCss(string panelId, string css, string sourceMod = null, string cssUrl = null)
        {
            if (string.IsNullOrWhiteSpace(panelId))
                return;

            string cleanId = panelId.Trim();
            lock (SyncRoot)
            {
                DeclarativeAdapters[cleanId] = new AdapterEntry
                {
                    panelId = cleanId,
                    css = css ?? string.Empty,
                    sourceMod = sourceMod,
                    cssUrl = cssUrl
                };
            }
        }

        /// <summary>
        /// 获取全部子面板适配器 CSS（panelId -&gt; css），显式注册优先覆盖声明式注册。
        /// </summary>
        public static Dictionary<string, string> GetAdapters()
        {
            var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            lock (SyncRoot)
            {
                foreach (KeyValuePair<string, AdapterEntry> kv in DeclarativeAdapters)
                {
                    result[kv.Key] = kv.Value.css ?? string.Empty;
                }

                foreach (KeyValuePair<string, AdapterEntry> kv in ExplicitAdapters)
                {
                    result[kv.Key] = kv.Value.css ?? string.Empty;
                }
            }

            return result;
        }

        /// <summary>
        /// 获取指定面板的适配器 CSS 静态资源 URL（若无则返回 null）。
        /// </summary>
        public static string GetAdapterCssUrl(string panelId)
        {
            if (string.IsNullOrWhiteSpace(panelId))
                return null;

            string cleanId = panelId.Trim();
            lock (SyncRoot)
            {
                if (ExplicitAdapters.TryGetValue(cleanId, out AdapterEntry exp) && !string.IsNullOrEmpty(exp.cssUrl))
                    return exp.cssUrl;

                if (DeclarativeAdapters.TryGetValue(cleanId, out AdapterEntry decl) && !string.IsNullOrEmpty(decl.cssUrl))
                    return decl.cssUrl;
            }

            return null;
        }

        private static void UpsertList(List<ThemeManifest> list, ThemeManifest manifest)
        {
            int idx = list.FindIndex(t => string.Equals(t.id, manifest.id, StringComparison.OrdinalIgnoreCase));
            if (idx >= 0)
            {
                list[idx] = manifest;
            }
            else
            {
                list.Add(manifest);
            }
        }

        private static ThemeManifest NormalizeManifest(ThemeManifest input, string fallbackSourceMod, bool isBuiltin)
        {
            if (input == null || string.IsNullOrWhiteSpace(input.id))
                return null;

            string cleanId = input.id.Trim();
            string cleanName = string.IsNullOrWhiteSpace(input.name) ? cleanId : input.name.Trim();
            string cleanNameEn = string.IsNullOrWhiteSpace(input.nameEn) ? cleanName : input.nameEn.Trim();
            string cleanScheme = string.Equals(input.colorScheme, "light", StringComparison.OrdinalIgnoreCase) ? "light" : "dark";
            string cleanSource = !string.IsNullOrWhiteSpace(input.sourceMod) ? input.sourceMod.Trim() : fallbackSourceMod;

            var clone = new ThemeManifest
            {
                id = cleanId,
                order = input.order,
                name = cleanName,
                nameEn = cleanNameEn,
                colorScheme = cleanScheme,
                sourceMod = cleanSource,
                sourceModName = string.IsNullOrWhiteSpace(input.sourceModName) ? null : input.sourceModName.Trim(),
                sourceModIconUrl = string.IsNullOrWhiteSpace(input.sourceModIconUrl) ? null : input.sourceModIconUrl.Trim(),
                isBuiltin = isBuiltin,
                swatch = CloneSwatch(input.swatch),
                tokens = input.tokens != null
                    ? new Dictionary<string, string>(input.tokens, StringComparer.OrdinalIgnoreCase)
                    : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase),
                extraCss = input.extraCss,
                cssUrl = input.cssUrl
            };

            EnsureHoverContrastTokens(clone.tokens);
            return clone;
        }

        /// <summary>
        /// 通用 WCAG 悬停文字对比度守卫：
        /// 对所有内置与第三方 Mod 主题自动补齐并校正 --btn-text-hover 与 --btn-primary-text-hover，
        /// 彻底杜绝高反差/极性反色主题（如 Monolyn 或未来第三方主题）悬停时出现白底白字或黑底黑字。
        /// </summary>
        private static void EnsureHoverContrastTokens(Dictionary<string, string> tokens)
        {
            if (tokens == null)
                return;

            EnsureHoverTextPair(tokens, "--btn-bg-hover", "--btn-text", "--btn-text-hover");
            EnsureHoverTextPair(tokens, "--btn-primary-bg-hover", "--btn-primary-text", "--btn-primary-text-hover");
        }

        private static void EnsureHoverTextPair(Dictionary<string, string> tokens, string bgKey, string baseTextKey, string hoverTextKey)
        {
            if (!tokens.TryGetValue(bgKey, out string bgRaw) || !TryParseHexOrRgb(bgRaw, out double bgR, out double bgG, out double bgB))
                return;

            string candidateRaw = null;
            if (tokens.TryGetValue(hoverTextKey, out string explicitHover) && !string.IsNullOrWhiteSpace(explicitHover))
            {
                candidateRaw = explicitHover.Trim();
            }
            else if (tokens.TryGetValue(baseTextKey, out string baseText) && !string.IsNullOrWhiteSpace(baseText))
            {
                candidateRaw = baseText.Trim();
            }

            double bgLum = RelativeLuminance(bgR, bgG, bgB);
            if (!string.IsNullOrEmpty(candidateRaw) && TryParseHexOrRgb(candidateRaw, out double fgR, out double fgG, out double fgB))
            {
                double fgLum = RelativeLuminance(fgR, fgG, fgB);
                double ratio = (Math.Max(bgLum, fgLum) + 0.05) / (Math.Min(bgLum, fgLum) + 0.05);
                if (ratio >= 4.5)
                {
                    tokens[hoverTextKey] = candidateRaw;
                    return;
                }
            }

            // 对比度不足 4.5:1（例如白底配白字）时自动反色为高对比安全前景色
            tokens[hoverTextKey] = bgLum > 0.36 ? "#050507" : "#f5f5f5";
        }

        private static bool TryParseHexOrRgb(string raw, out double r, out double g, out double b)
        {
            r = g = b = 0;
            if (string.IsNullOrWhiteSpace(raw))
                return false;

            string s = raw.Trim();
            if (s[0] == '#')
            {
                string hex = s.Substring(1);
                if (hex.Length == 3)
                {
                    if (int.TryParse(new string(hex[0], 2), System.Globalization.NumberStyles.HexNumber, null, out int ri) &&
                        int.TryParse(new string(hex[1], 2), System.Globalization.NumberStyles.HexNumber, null, out int gi) &&
                        int.TryParse(new string(hex[2], 2), System.Globalization.NumberStyles.HexNumber, null, out int bi))
                    {
                        r = ri; g = gi; b = bi;
                        return true;
                    }
                    return false;
                }
                if (hex.Length == 6)
                {
                    if (int.TryParse(hex.Substring(0, 2), System.Globalization.NumberStyles.HexNumber, null, out int ri) &&
                        int.TryParse(hex.Substring(2, 2), System.Globalization.NumberStyles.HexNumber, null, out int gi) &&
                        int.TryParse(hex.Substring(4, 2), System.Globalization.NumberStyles.HexNumber, null, out int bi))
                    {
                        r = ri; g = gi; b = bi;
                        return true;
                    }
                    return false;
                }
                return false;
            }

            if (s.StartsWith("rgb(", StringComparison.OrdinalIgnoreCase) && s.EndsWith(")", StringComparison.Ordinal))
            {
                string inner = s.Substring(4, s.Length - 5);
                string[] parts = inner.Split(',');
                if (parts.Length == 3 &&
                    double.TryParse(parts[0].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out r) &&
                    double.TryParse(parts[1].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out g) &&
                    double.TryParse(parts[2].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out b))
                {
                    return true;
                }
            }

            return false;
        }

        private static double RelativeLuminance(double r, double g, double b)
        {
            double Linearize(double v)
            {
                double c = Math.Max(0, Math.Min(255, v)) / 255.0;
                return c <= 0.03928 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
            }
            return 0.2126 * Linearize(r) + 0.7152 * Linearize(g) + 0.0722 * Linearize(b);
        }

        private static ThemeManifest CloneManifest(ThemeManifest src)
        {
            if (src == null)
                return null;

            var clone = new ThemeManifest
            {
                id = src.id,
                order = src.order,
                name = src.name,
                nameEn = src.nameEn,
                colorScheme = src.colorScheme,
                sourceMod = src.sourceMod,
                sourceModName = src.sourceModName,
                sourceModIconUrl = src.sourceModIconUrl,
                isBuiltin = src.isBuiltin,
                swatch = CloneSwatch(src.swatch),
                tokens = src.tokens != null
                    ? new Dictionary<string, string>(src.tokens, StringComparer.OrdinalIgnoreCase)
                    : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase),
                extraCss = src.extraCss,
                cssUrl = src.cssUrl
            };

            EnrichSourceModMeta(clone);
            EnsureHoverContrastTokens(clone.tokens);
            return clone;
        }

        private static void EnrichSourceModMeta(ThemeManifest manifest)
        {
            if (manifest == null)
                return;

            if (manifest.isBuiltin)
            {
                if (string.IsNullOrWhiteSpace(manifest.sourceModName))
                    manifest.sourceModName = "OmniScreen";
                if (string.IsNullOrWhiteSpace(manifest.sourceModIconUrl))
                    manifest.sourceModIconUrl = "/api/v1/omniscreen/mod-icon?packageId=Longifolene.Omniscreen";
                return;
            }

            if (string.Equals(manifest.id, InGameLiveThemeId, StringComparison.OrdinalIgnoreCase))
            {
                if (string.IsNullOrWhiteSpace(manifest.sourceModName))
                    manifest.sourceModName = "In-Game UI Skin";
                return;
            }

            if (!string.IsNullOrWhiteSpace(manifest.sourceMod))
            {
                if (string.IsNullOrWhiteSpace(manifest.sourceModName))
                {
                    manifest.sourceModName = DeclarativeScanner.ResolveModDisplayName(manifest.sourceMod) ?? manifest.sourceMod;
                }
                if (string.IsNullOrWhiteSpace(manifest.sourceModIconUrl) &&
                    !string.IsNullOrEmpty(DeclarativeScanner.ResolveModIconFilePath(manifest.sourceMod)))
                {
                    manifest.sourceModIconUrl = "/api/v1/omniscreen/mod-icon?packageId=" + Uri.EscapeDataString(manifest.sourceMod);
                }
            }
        }

        private static ThemeSwatchInfo CloneSwatch(ThemeSwatchInfo src)
        {
            if (src == null)
                return null;

            return new ThemeSwatchInfo
            {
                bg = src.bg,
                border = src.border,
                dots = src.dots != null ? new List<string>(src.dots) : new List<string>(),
                btnBg = src.btnBg,
                btnBorder = src.btnBorder,
                btnRadius = src.btnRadius,
                barRadius = src.barRadius,
                btnClipPath = src.btnClipPath,
                btnImageUrl = src.btnImageUrl
            };
        }

        private static ThemeSwatchInfo ParseSwatch(JsonElement root)
        {
            if (!root.TryGetProperty("swatch", out JsonElement swatchElem) || swatchElem.ValueKind != JsonValueKind.Object)
                return null;

            var dots = new List<string>();
            if (swatchElem.TryGetProperty("dots", out JsonElement dotsElem) && dotsElem.ValueKind == JsonValueKind.Array)
            {
                foreach (JsonElement d in dotsElem.EnumerateArray())
                {
                    if (d.ValueKind == JsonValueKind.String)
                    {
                        string val = d.GetString();
                        if (!string.IsNullOrWhiteSpace(val))
                            dots.Add(val.Trim());
                    }
                }
            }

            return new ThemeSwatchInfo
            {
                bg = TryGetString(swatchElem, "bg"),
                border = TryGetString(swatchElem, "border"),
                dots = dots,
                btnBg = TryGetString(swatchElem, "btnBg"),
                btnBorder = TryGetString(swatchElem, "btnBorder"),
                btnRadius = TryGetString(swatchElem, "btnRadius"),
                barRadius = TryGetString(swatchElem, "barRadius"),
                btnClipPath = TryGetString(swatchElem, "btnClipPath"),
                btnImageUrl = TryGetString(swatchElem, "btnImageUrl")
            };
        }

        private static Dictionary<string, string> ParseTokens(JsonElement root)
        {
            var tokens = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (!root.TryGetProperty("tokens", out JsonElement tokensElem) || tokensElem.ValueKind != JsonValueKind.Object)
                return tokens;

            foreach (JsonProperty prop in tokensElem.EnumerateObject())
            {
                if (prop.Value.ValueKind == JsonValueKind.String)
                {
                    tokens[prop.Name] = prop.Value.GetString();
                }
            }

            return tokens;
        }

        private static string TryGetString(JsonElement obj, string propName)
        {
            if (obj.TryGetProperty(propName, out JsonElement prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString();

            return null;
        }

        private static int? TryGetInt(JsonElement obj, string propName)
        {
            if (obj.TryGetProperty(propName, out JsonElement prop) &&
                prop.ValueKind == JsonValueKind.Number &&
                prop.TryGetInt32(out int val))
            {
                return val;
            }

            return null;
        }

        private static string FindFileCaseInsensitive(string dir, string targetFileName)
        {
            try
            {
                string[] files = Directory.GetFiles(dir);
                for (int i = 0; i < files.Length; i++)
                {
                    if (string.Equals(Path.GetFileName(files[i]), targetFileName, StringComparison.OrdinalIgnoreCase))
                        return files[i];
                }
            }
            catch
            {
            }

            return null;
        }

        private static void AddBuiltinLocked(ThemeManifest manifest)
        {
            manifest.isBuiltin = true;
            manifest.sourceMod = "OmniScreen";
            EnsureHoverContrastTokens(manifest.tokens);
            BuiltinThemes.Add(manifest);
            BuiltinIds.Add(manifest.id);
        }

        /// <summary>
        /// 仅在 OmniScreen/themes/ 目录缺失或损坏时使用的最小 rimworld 兜底。
        /// 正常情况下全部内置主题由 OmniScreen/themes/*.json 与同名 *.css 加载。
        /// </summary>
        private static ThemeManifest BuildEmergencyRimWorldFallback()
        {
            return new ThemeManifest
            {
                id = DefaultThemeId,
                order = 1,
                name = "RimWorld 配色",
                nameEn = "RimWorld Palette",
                colorScheme = "dark",
                swatch = new ThemeSwatchInfo
                {
                    bg = "#212121",
                    border = "#686d73",
                    dots = new List<string> { "#e6e4de", "#59BFF2", "#F5BF47" },
                    btnBg = "#6a512e",
                    btnBorder = "#7d6133",
                    btnRadius = "0px",
                    barRadius = "0px"
                },
                tokens = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                {
                    { "--bg-primary", "#15181d" },
                    { "--bg-header", "#15181d" },
                    { "--bg-secondary", "#212121" },
                    { "--bg-card", "#212121" },
                    { "--bg-canvas", "#262626" },
                    { "--bg-log", "#1a1a1a" },
                    { "--bg-tertiary", "#1a1a1a" },
                    { "--border-subtle", "#5c5c5c" },
                    { "--border-strong", "#686d73" },
                    { "--border-divider", "rgba(92, 92, 92, 0.65)" },
                    { "--text-normal", "#e6e6e6" },
                    { "--text-header", "#f2f2f2" },
                    { "--text-muted", "#a3a3a3" },
                    { "--brand", "#7b6036" },
                    { "--brand-hover", "#8d6e3f" },
                    { "--brand-text", "#f7f1e1" },
                    { "--green", "#69b869" },
                    { "--yellow", "#d9ac56" },
                    { "--red", "#d45d5d" },
                    { "--btn-bg", "#6a512e" },
                    { "--btn-bg-hover", "#7a5e36" },
                    { "--btn-border", "#4f3d21" },
                    { "--btn-border-hover", "#92723e" },
                    { "--btn-text", "#f2eee6" },
                    { "--btn-text-hover", "#fff8e6" },
                    { "--btn-primary-bg", "#846537" },
                    { "--btn-primary-bg-hover", "#967340" },
                    { "--btn-primary-border", "#594322" },
                    { "--btn-primary-text", "#fff8e6" },
                    { "--btn-primary-text-hover", "#ffffff" },
                    { "--radius-btn", "0px" },
                    { "--radius-panel", "1px" },
                    { "--radius-badge", "1px" },
                    { "--radius-card", "1px" }
                }
            };
        }
    }
}
