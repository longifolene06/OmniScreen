// AI 辅助生成
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// 声明式扩展扫描器：按加载顺序扫描所有已启用 Mod 根目录下的 OmniScreen/ 目录：
    /// - OmniScreen/panels.json      声明式面板注册
    /// - OmniScreen/themes/*.json    声明式主题清单（自动关联同目录 &lt;id&gt;.css）
    /// - OmniScreen/adapters/*.css   子面板主题适配器 CSS
    /// </summary>
    public static class DeclarativeScanner
    {
        private static readonly object ScanLock = new object();
        private static int _hasScanned;

        /// <summary>
        /// 惰性确保至少已尝试扫描一次（用于请求先于 LongEventHandler.ExecuteWhenFinished 到达的场景）。
        /// </summary>
        public static void EnsureScanned()
        {
            if (Volatile.Read(ref _hasScanned) == 1)
                return;

            ScanAllRunningMods();
        }

        /// <summary>
        /// 线程安全、幂等地重新扫描所有正在运行的 Mod 的 OmniScreen/ 声明式资源。
        /// 不会清除代码显式注册的面板/主题/适配器、7 套内置主题或 ingame-live。
        /// </summary>
        public static void ScanAllRunningMods()
        {
            lock (ScanLock)
            {
                IReadOnlyList<ModContentPack> runningMods = null;
                try
                {
                    runningMods = LoadedModManager.RunningModsListForReading;
                }
                catch
                {
                    return;
                }

                if (runningMods == null || runningMods.Count == 0)
                    return;

                PanelRegistry.ClearDeclarative();
                ThemeRegistry.ClearDeclarative();

                int panelCount = 0;
                int themeCount = 0;
                int adapterCount = 0;

                for (int i = 0; i < runningMods.Count; i++)
                {
                    ModContentPack mod = runningMods[i];
                    if (mod == null || string.IsNullOrEmpty(mod.RootDir) || !Directory.Exists(mod.RootDir))
                        continue;

                    string omniDir = FindSubdirectoryCaseInsensitive(mod.RootDir, "OmniScreen");
                    if (string.IsNullOrEmpty(omniDir))
                        continue;

                    string pkgId = GetModPackageId(mod);
                    if (string.IsNullOrEmpty(pkgId))
                        continue;

                    panelCount += ScanPanelsJson(omniDir, pkgId);
                    themeCount += ScanThemesDir(omniDir, pkgId);
                    adapterCount += ScanAdaptersDir(omniDir, pkgId);
                }

                Volatile.Write(ref _hasScanned, 1);

                if (panelCount > 0 || themeCount > 0 || adapterCount > 0)
                {
                    Log.Message($"[OmniScreen] 声明式扫描完成: panels={panelCount}, themes={themeCount}, adapters={adapterCount}");
                }
            }
        }

        /// <summary>
        /// 安全解析指定 Mod 的 OmniScreen/ 白名单目录下的静态资源绝对路径。
        /// 严格拦截目录穿越、盘符、空字节及越界访问。
        /// </summary>
        public static string ResolveModAssetPath(string packageId, string relativePath)
        {
            if (string.IsNullOrWhiteSpace(packageId) || string.IsNullOrWhiteSpace(relativePath))
                return null;

            string cleanPkg = packageId.Trim();
            string cleanRel = relativePath.Replace('\\', '/');

            if (cleanRel.StartsWith("/", StringComparison.Ordinal) ||
                cleanRel.Contains("..") ||
                cleanRel.IndexOf(':') >= 0 ||
                cleanRel.IndexOf('\0') >= 0)
            {
                return null;
            }

            string[] segments = cleanRel.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length == 0)
                return null;

            char[] invalidChars = Path.GetInvalidFileNameChars();
            for (int i = 0; i < segments.Length; i++)
            {
                string seg = segments[i];
                if (seg == "." || seg == ".." || seg.IndexOfAny(invalidChars) >= 0)
                    return null;
            }

            ModContentPack targetMod = FindRunningMod(cleanPkg);
            if (targetMod == null || string.IsNullOrEmpty(targetMod.RootDir) || !Directory.Exists(targetMod.RootDir))
                return null;

            string omniDir = FindSubdirectoryCaseInsensitive(targetMod.RootDir, "OmniScreen");
            if (string.IsNullOrEmpty(omniDir))
                return null;

            try
            {
                string fullRoot = Path.GetFullPath(omniDir);
                if (!fullRoot.EndsWith(Path.DirectorySeparatorChar.ToString()))
                {
                    fullRoot += Path.DirectorySeparatorChar;
                }

                string combined = Path.Combine(segments);
                string fullPath = Path.GetFullPath(Path.Combine(fullRoot, combined));
                if (!fullPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                    return null;

                return File.Exists(fullPath) ? fullPath : null;
            }
            catch
            {
                return null;
            }
        }

        public static string GetModPackageId(ModContentPack mod)
        {
            if (mod == null)
                return null;

            if (!string.IsNullOrWhiteSpace(mod.PackageIdPlayerFacing))
                return mod.PackageIdPlayerFacing.Trim();

            if (!string.IsNullOrWhiteSpace(mod.PackageId))
                return mod.PackageId.Trim();

            return null;
        }

        /// <summary>
        /// 按 packageId 查找已启用 Mod 的显示名称。
        /// </summary>
        public static string ResolveModDisplayName(string packageId)
        {
            if (string.IsNullOrWhiteSpace(packageId))
                return null;

            string effectivePkg = NormalizeModIconPackageAlias(packageId);
            ModContentPack mod = FindRunningMod(effectivePkg);
            if (mod != null && !string.IsNullOrWhiteSpace(mod.Name))
                return mod.Name.Trim();

            if (string.Equals(effectivePkg, "Longifolene.Omniscreen", StringComparison.OrdinalIgnoreCase))
                return "OmniScreen";

            return null;
        }

        /// <summary>
        /// 按 packageId 查找 Mod 专属图标文件的安全绝对路径（严格限制在目标 Mod 根目录内）：
        /// 优先级：About/ModIcon.* -> About.xml &lt;modIconPath&gt; -> OmniScreen/icon.*。
        /// 注意：不回退 About/Preview.*（Preview 为横幅预览图，不适合塞进方形图标位）。
        /// </summary>
        public static string ResolveModIconFilePath(string packageId)
        {
            if (string.IsNullOrWhiteSpace(packageId))
                return null;

            string effectivePkg = NormalizeModIconPackageAlias(packageId);
            ModContentPack mod = FindRunningMod(effectivePkg);
            if (mod == null && string.Equals(effectivePkg, "Longifolene.Omniscreen", StringComparison.OrdinalIgnoreCase))
            {
                mod = OmniscreenMod.ModContent;
            }

            if (mod == null || string.IsNullOrEmpty(mod.RootDir) || !Directory.Exists(mod.RootDir))
                return null;

            string rootFull;
            try
            {
                rootFull = Path.GetFullPath(mod.RootDir);
                if (!rootFull.EndsWith(Path.DirectorySeparatorChar.ToString()))
                {
                    rootFull += Path.DirectorySeparatorChar;
                }
            }
            catch
            {
                return null;
            }

            string aboutDir = FindSubdirectoryCaseInsensitive(mod.RootDir, "About");

            // 1. 标准 RimWorld ModIcon.*
            if (!string.IsNullOrEmpty(aboutDir))
            {
                string directIcon = FindImageByBaseName(aboutDir, "ModIcon", rootFull);
                if (!string.IsNullOrEmpty(directIcon))
                    return directIcon;

                // 2. About/About.xml 中声明的 <modIconPath>
                string aboutXml = FindFileCaseInsensitive(aboutDir, "About.xml");
                if (!string.IsNullOrEmpty(aboutXml))
                {
                    string modIconRel = TryReadModIconPathFromAboutXml(aboutXml);
                    if (!string.IsNullOrEmpty(modIconRel))
                    {
                        string texIcon = ResolveTextureIconInsideMod(mod.RootDir, rootFull, modIconRel);
                        if (!string.IsNullOrEmpty(texIcon))
                            return texIcon;
                    }
                }
            }

            // 3. OmniScreen/ 目录下的可选自定义图标
            string omniDir = FindSubdirectoryCaseInsensitive(mod.RootDir, "OmniScreen");
            if (!string.IsNullOrEmpty(omniDir))
            {
                string omniIcon = FindImageByBaseName(omniDir, "icon", rootFull);
                if (!string.IsNullOrEmpty(omniIcon))
                    return omniIcon;

                string assetsDir = FindSubdirectoryCaseInsensitive(omniDir, "assets");
                if (!string.IsNullOrEmpty(assetsDir))
                {
                    string assetIcon = FindImageByBaseName(assetsDir, "icon", rootFull);
                    if (!string.IsNullOrEmpty(assetIcon))
                        return assetIcon;
                }
            }

            return null;
        }

        private static string NormalizeModIconPackageAlias(string packageId)
        {
            string trimmed = packageId.Trim();
            if (string.Equals(trimmed, "OmniScreen", StringComparison.OrdinalIgnoreCase))
                return "Longifolene.Omniscreen";

            if (string.Equals(trimmed, "RimWorld Live", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(trimmed, "RimWorld", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(trimmed, "Core", StringComparison.OrdinalIgnoreCase))
                return "Ludeon.RimWorld";

            return trimmed;
        }

        private static string FindImageByBaseName(string dir, string baseName, string rootFull)
        {
            string[] exts = { ".png", ".webp", ".jpg", ".jpeg", ".svg" };
            for (int i = 0; i < exts.Length; i++)
            {
                string found = FindFileCaseInsensitive(dir, baseName + exts[i]);
                if (!string.IsNullOrEmpty(found) && IsInsideRoot(found, rootFull))
                    return found;
            }
            return null;
        }

        private static string TryReadModIconPathFromAboutXml(string aboutXmlPath)
        {
            try
            {
                string xml = File.ReadAllText(aboutXmlPath, Encoding.UTF8);
                int openIdx = xml.IndexOf("<modIconPath>", StringComparison.OrdinalIgnoreCase);
                if (openIdx < 0)
                    return null;

                int start = openIdx + "<modIconPath>".Length;
                int closeIdx = xml.IndexOf("</modIconPath>", start, StringComparison.OrdinalIgnoreCase);
                if (closeIdx <= start)
                    return null;

                string raw = xml.Substring(start, closeIdx - start).Trim().Replace('\\', '/').TrimStart('/');
                if (string.IsNullOrEmpty(raw) || raw.Contains("..") || raw.IndexOf(':') >= 0 || raw.IndexOf('\0') >= 0)
                    return null;

                return raw;
            }
            catch
            {
                return null;
            }
        }

        private static string ResolveTextureIconInsideMod(string modRootDir, string rootFull, string modIconRel)
        {
            string[] prefixes = { "Textures", "1.7/Textures", "Common/Textures" };
            string[] exts = { ".png", ".webp", ".jpg", ".jpeg", "" };

            for (int p = 0; p < prefixes.Length; p++)
            {
                string baseRel = prefixes[p] + "/" + modIconRel;
                for (int e = 0; e < exts.Length; e++)
                {
                    string candidateRel = baseRel + exts[e];
                    string[] segments = candidateRel.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
                    try
                    {
                        string full = Path.GetFullPath(Path.Combine(modRootDir, Path.Combine(segments)));
                        if (IsInsideRoot(full, rootFull) && File.Exists(full))
                            return full;
                    }
                    catch
                    {
                    }
                }
            }

            return null;
        }

        private static bool IsInsideRoot(string filePath, string rootFull)
        {
            try
            {
                string full = Path.GetFullPath(filePath);
                return full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static ModContentPack FindRunningMod(string packageId)
        {
            try
            {
                IReadOnlyList<ModContentPack> runningMods = LoadedModManager.RunningModsListForReading;
                if (runningMods == null)
                    return null;

                for (int i = 0; i < runningMods.Count; i++)
                {
                    ModContentPack mod = runningMods[i];
                    if (mod == null)
                        continue;

                    if (string.Equals(mod.PackageIdPlayerFacing, packageId, StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(mod.PackageId, packageId, StringComparison.OrdinalIgnoreCase))
                    {
                        return mod;
                    }
                }
            }
            catch
            {
            }

            return null;
        }

        private static int ScanPanelsJson(string omniDir, string pkgId)
        {
            string panelsPath = FindFileCaseInsensitive(omniDir, "panels.json");
            if (string.IsNullOrEmpty(panelsPath))
                return 0;

            int registered = 0;
            try
            {
                string json = File.ReadAllText(panelsPath, Encoding.UTF8);
                using (JsonDocument doc = JsonDocument.Parse(json, new JsonDocumentOptions
                {
                    AllowTrailingCommas = true,
                    CommentHandling = JsonCommentHandling.Skip
                }))
                {
                    if (doc.RootElement.ValueKind != JsonValueKind.Array)
                        return 0;

                    foreach (JsonElement elem in doc.RootElement.EnumerateArray())
                    {
                        if (elem.ValueKind != JsonValueKind.Object)
                            continue;

                        string id = TryGetString(elem, "id")?.Trim();
                        string url = TryGetString(elem, "url")?.Trim();
                        string title = TryGetString(elem, "title")?.Trim();

                        if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(url))
                            continue;

                        bool? allowStyleInjection = null;
                        if (elem.TryGetProperty("allowStyleInjection", out JsonElement injElem))
                        {
                            if (injElem.ValueKind == JsonValueKind.True)
                                allowStyleInjection = true;
                            else if (injElem.ValueKind == JsonValueKind.False)
                                allowStyleInjection = false;
                        }

                        string groupId = TryGetString(elem, "groupId")?.Trim();
                        string groupTitle = TryGetString(elem, "groupTitle")?.Trim();
                        PanelDockSpec defaultDock = ParseDockSpec(elem);

                        PanelRegistry.RegisterDeclarative(new PanelInfo
                        {
                            id = id,
                            title = string.IsNullOrEmpty(title) ? id : title,
                            url = url,
                            sourceMod = pkgId,
                            allowStyleInjection = allowStyleInjection,
                            groupId = string.IsNullOrEmpty(groupId) ? null : groupId,
                            groupTitle = string.IsNullOrEmpty(groupTitle) ? null : groupTitle,
                            defaultDock = defaultDock
                        });
                        registered++;
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 解析声明式 panels.json 失败 ({pkgId}): {ex.Message}");
            }

            return registered;
        }

        private static PanelDockSpec ParseDockSpec(JsonElement panelElem)
        {
            if (!panelElem.TryGetProperty("defaultDock", out JsonElement dockElem) || dockElem.ValueKind != JsonValueKind.Object)
                return null;

            string target = TryGetString(dockElem, "target")?.Trim();
            string side = TryGetString(dockElem, "side")?.Trim();

            double? ratio = null;
            if (dockElem.TryGetProperty("ratio", out JsonElement ratioElem) && ratioElem.ValueKind == JsonValueKind.Number &&
                ratioElem.TryGetDouble(out double rVal) && !double.IsNaN(rVal) && !double.IsInfinity(rVal))
            {
                ratio = Math.Max(0.15, Math.Min(0.85, rVal));
            }

            bool? openTogether = TryGetBool(dockElem, "openTogether");
            bool? collapsible = TryGetBool(dockElem, "collapsible");
            bool? collapsed = TryGetBool(dockElem, "collapsed");

            if (string.IsNullOrEmpty(target) && string.IsNullOrEmpty(side) && !ratio.HasValue &&
                !openTogether.HasValue && !collapsible.HasValue && !collapsed.HasValue)
            {
                return null;
            }

            return new PanelDockSpec
            {
                target = string.IsNullOrEmpty(target) ? null : target,
                side = string.IsNullOrEmpty(side) ? null : side.ToLowerInvariant(),
                ratio = ratio,
                openTogether = openTogether,
                collapsible = collapsible,
                collapsed = collapsed
            };
        }

        private static bool? TryGetBool(JsonElement obj, string propName)
        {
            if (!obj.TryGetProperty(propName, out JsonElement prop))
                return null;

            if (prop.ValueKind == JsonValueKind.True) return true;
            if (prop.ValueKind == JsonValueKind.False) return false;
            return null;
        }

        private static int ScanThemesDir(string omniDir, string pkgId)
        {
            string themesDir = FindSubdirectoryCaseInsensitive(omniDir, "themes");
            if (string.IsNullOrEmpty(themesDir))
                return 0;

            if (string.Equals(pkgId, "Longifolene.Omniscreen", StringComparison.OrdinalIgnoreCase))
            {
                return ThemeRegistry.ReloadBuiltinsFromDir(themesDir);
            }

            int registered = 0;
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
                        if (ThemeRegistry.RegisterFromJson(json, pkgId, true, themesDir))
                        {
                            registered++;
                        }
                    }
                    catch (Exception ex)
                    {
                        Log.Warning($"[OmniScreen] 读取声明式主题失败 ({files[i]}): {ex.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 扫描 themes 目录失败 ({pkgId}): {ex.Message}");
            }

            return registered;
        }

        private static int ScanAdaptersDir(string omniDir, string pkgId)
        {
            string adaptersDir = FindSubdirectoryCaseInsensitive(omniDir, "adapters");
            if (string.IsNullOrEmpty(adaptersDir))
                return 0;

            int registered = 0;
            try
            {
                string[] files = Directory.GetFiles(adaptersDir, "*.css")
                    .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                    .ToArray();

                for (int i = 0; i < files.Length; i++)
                {
                    try
                    {
                        string filePath = files[i];
                        string fileName = Path.GetFileName(filePath);
                        string panelId = Path.GetFileNameWithoutExtension(fileName)?.Trim();
                        if (string.IsNullOrEmpty(panelId))
                            continue;

                        string cssText = File.ReadAllText(filePath, Encoding.UTF8);
                        string adapterUrl = "/api/v1/omniscreen/assets/" + Uri.EscapeDataString(pkgId) + "/adapters/" + Uri.EscapeDataString(fileName);
                        ThemeRegistry.RegisterDeclarativeAdapterCss(panelId, cssText, pkgId, adapterUrl);
                        registered++;
                    }
                    catch (Exception ex)
                    {
                        Log.Warning($"[OmniScreen] 读取声明式适配器 CSS 失败 ({files[i]}): {ex.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 扫描 adapters 目录失败 ({pkgId}): {ex.Message}");
            }

            return registered;
        }

        private static string FindSubdirectoryCaseInsensitive(string parentDir, string targetName)
        {
            try
            {
                string[] dirs = Directory.GetDirectories(parentDir);
                for (int i = 0; i < dirs.Length; i++)
                {
                    if (string.Equals(Path.GetFileName(dirs[i]), targetName, StringComparison.OrdinalIgnoreCase))
                        return dirs[i];
                }
            }
            catch
            {
            }

            return null;
        }

        private static string FindFileCaseInsensitive(string parentDir, string targetName)
        {
            try
            {
                string[] files = Directory.GetFiles(parentDir);
                for (int i = 0; i < files.Length; i++)
                {
                    if (string.Equals(Path.GetFileName(files[i]), targetName, StringComparison.OrdinalIgnoreCase))
                        return files[i];
                }
            }
            catch
            {
            }

            return null;
        }

        private static string TryGetString(JsonElement obj, string propName)
        {
            if (obj.TryGetProperty(propName, out JsonElement prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString();

            return null;
        }
    }
}
