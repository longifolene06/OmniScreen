// AI 辅助生成
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// 缓存的导出贴图 PNG 条目。
    /// </summary>
    public sealed class CachedTextureEntry
    {
        public byte[] pngBytes { get; set; }
        public string etag { get; set; }
        public int width { get; set; }
        public int height { get; set; }
    }

    /// <summary>
    /// 实机 UI 贴图与配色采样器：
    /// - 导出原版/美化 Mod 替换后的 UI Atlas 为 PNG 并进行 ETag 缓存
    /// - 采样 Widgets 窗口/菜单/按钮颜色并自动生成 ingame-live 主题注册进 ThemeRegistry
    /// </summary>
    public static class InGameThemeSampler
    {
        private static readonly ConcurrentDictionary<string, CachedTextureEntry> TextureCache = new ConcurrentDictionary<string, CachedTextureEntry>(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// 在主线程安全执行实机采样并注册 ingame-live 主题（不会抛出未捕获异常）。
        /// </summary>
        public static void SampleAndRegisterSafe()
        {
            try
            {
                Color buttonCenter = new Color(0.415f, 0.318f, 0.180f, 1f);
                Color buttonEdge = new Color(0.490f, 0.380f, 0.200f, 1f);

                // 1. 预缓存核心 UI 贴图槽位
                CachedTextureEntry btnEntry = ExportSlotOnMainThread("button_bg", out Color sampledCenter, out Color sampledEdge);
                if (btnEntry != null)
                {
                    if (sampledCenter.a > 0.1f)
                        buttonCenter = sampledCenter;
                    if (sampledEdge.a > 0.1f)
                        buttonEdge = sampledEdge;
                }

                ExportSlotOnMainThread("button_bg_hover", out _, out _);
                ExportSlotOnMainThread("button_bg_click", out _, out _);
                ExportSlotOnMainThread("window_bg", out _, out _);

                // 2. 读取 Widgets 实时色彩（兼容私有字段反射与安全回退）
                Color windowFill = EnsureOpaque(Widgets.WindowBGFillColor, new Color(0.082f, 0.098f, 0.114f, 1f));
                Color windowBorder = EnsureOpaque(ReadWidgetsColor("WindowBGBorderColor", new Color(0.38f, 0.42f, 0.48f, 1f)), new Color(0.38f, 0.42f, 0.48f, 1f));
                Color menuFill = EnsureOpaque(Widgets.MenuSectionBGFillColor, new Color(0.165f, 0.169f, 0.173f, 1f));
                Color menuBorder = EnsureOpaque(ReadWidgetsColor("MenuSectionBGBorderColor", new Color(0.53f, 0.53f, 0.53f, 1f)), new Color(0.53f, 0.53f, 0.53f, 1f));
                Color normalOption = EnsureOpaque(Widgets.NormalOptionColor, new Color(0.8f, 0.85f, 1f, 1f));
                Color separator = EnsureOpaque(Widgets.SeparatorLineColor, new Color(0.3f, 0.3f, 0.3f, 1f));

                // 若游戏内实际 UI 配色与原版 RimWorld 几乎一致（未安装 YART / RimThemes 等 UI 换肤 Mod），
                // 则跳过注册重复的 ingame-live 主题（已有内置 rimworld 配色），避免设置面板出现多余重复项。
                if (!IsCustomizedInGameSkin(windowFill, windowBorder, menuFill, buttonCenter, buttonEdge))
                {
                    ThemeRegistry.Unregister(ThemeRegistry.InGameLiveThemeId);
                    Log.Message("[OmniScreen] 当前为原版 RimWorld UI 配色，跳过注册重复的 ingame-live 主题。");
                    return;
                }

                Color selectedFill = ReadWidgetsColor("OptionSelectedBGFillColor", buttonCenter);
                Color selectedBorder = ReadWidgetsColor("OptionSelectedBGBorderColor", buttonEdge);
                if (selectedFill.a < 0.1f)
                    selectedFill = buttonCenter;
                if (selectedBorder.a < 0.1f)
                    selectedBorder = buttonEdge;

                double lum = ComputeRelativeLuminance(windowFill);
                bool isLight = lum > 0.42;

                string bgPrimary = ToHex(windowFill);
                string bgHeader = ToHex(ShiftBrightness(windowFill, isLight ? -0.04f : -0.02f));
                string bgSecondary = ToHex(menuFill);
                string bgCard = ToHex(ShiftBrightness(menuFill, isLight ? 0.03f : 0.02f));
                string bgCanvas = ToHex(ShiftBrightness(windowFill, isLight ? -0.02f : 0.05f));
                string bgTertiary = ToHex(ShiftBrightness(windowFill, isLight ? -0.07f : -0.03f));

                string borderSubtle = ToHex(separator);
                string borderStrong = ToHex(windowBorder);
                string borderDivider = ToHex(menuBorder);

                string textNormal = isLight ? "#242424" : "#e8e8e8";
                string textHeader = isLight ? "#141414" : "#f5f5f5";
                string textMuted = isLight ? "#5a5a5a" : "#a6a6a6";

                Color brandColor = EnsureContrast(selectedFill, windowFill, isLight);
                Color brandHoverColor = ShiftBrightness(brandColor, isLight ? -0.08f : 0.09f);
                string brandText = ComputeRelativeLuminance(brandColor) > 0.45 ? "#111111" : "#f8f6f0";

                Color btnFill = buttonCenter;
                Color btnHover = ShiftBrightness(btnFill, isLight ? -0.06f : 0.08f);
                string btnText = ComputeRelativeLuminance(btnFill) > 0.45 ? "#161616" : "#f2eee6";

                string accentDot = ToHex(normalOption);
                string extraCss = BuildLiveThemeExtraCss();

                var manifest = new ThemeManifest
                {
                    id = ThemeRegistry.InGameLiveThemeId,
                    name = "实机当前 UI 皮肤",
                    nameEn = "Live In-Game UI Skin",
                    colorScheme = isLight ? "light" : "dark",
                    sourceMod = "RimWorld Live",
                    isBuiltin = false,
                    swatch = new ThemeSwatchInfo
                    {
                        bg = bgSecondary,
                        border = borderStrong,
                        dots = new List<string> { textHeader, accentDot, ToHex(brandColor) },
                        btnBg = ToHex(btnFill),
                        btnBorder = ToHex(buttonEdge),
                        btnRadius = "0px",
                        btnImageUrl = "/api/v1/omniscreen/texture?slot=button_bg"
                    },
                    tokens = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                    {
                        { "--bg-primary", bgPrimary },
                        { "--bg-header", bgHeader },
                        { "--bg-secondary", bgSecondary },
                        { "--bg-card", bgCard },
                        { "--bg-canvas", bgCanvas },
                        { "--bg-log", bgTertiary },
                        { "--bg-tertiary", bgTertiary },
                        { "--border-subtle", borderSubtle },
                        { "--border-strong", borderStrong },
                        { "--border-divider", borderDivider },
                        { "--text-normal", textNormal },
                        { "--text-header", textHeader },
                        { "--text-muted", textMuted },
                        { "--brand", ToHex(brandColor) },
                        { "--brand-hover", ToHex(brandHoverColor) },
                        { "--brand-text", brandText },
                        { "--green", isLight ? "#1f7a44" : "#69b869" },
                        { "--yellow", isLight ? "#9a6c10" : "#d9ac56" },
                        { "--red", isLight ? "#bc2f3d" : "#d45d5d" },
                        { "--btn-bg", ToHex(btnFill) },
                        { "--btn-bg-hover", ToHex(btnHover) },
                        { "--btn-border", ToHex(buttonEdge) },
                        { "--btn-border-hover", ToHex(selectedBorder) },
                        { "--btn-text", btnText },
                        { "--btn-primary-bg", ToHex(brandColor) },
                        { "--btn-primary-bg-hover", ToHex(brandHoverColor) },
                        { "--btn-primary-border", ToHex(selectedBorder) },
                        { "--btn-primary-text", brandText },
                        { "--radius-btn", "0px" },
                        { "--radius-panel", "1px" },
                        { "--radius-badge", "1px" },
                        { "--radius-card", "1px" }
                    },
                    extraCss = extraCss
                };

                ThemeRegistry.Register(manifest);
                Log.Message($"[OmniScreen] 已完成实机 UI 皮肤采样并注册 '{ThemeRegistry.InGameLiveThemeId}' (scheme={manifest.colorScheme}, bg={bgPrimary})");
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 实机 UI 采样失败（不影响其他内置/扩展主题）: {ex.Message}");
            }
        }

        /// <summary>
        /// 获取或按需导出指定槽位/路径的 PNG 贴图（命中缓存时直接返回，无需切换主线程）。
        /// </summary>
        public static async Task<CachedTextureEntry> GetOrExportTextureAsync(string slot, string path)
        {
            if (!string.IsNullOrWhiteSpace(slot))
            {
                string cleanSlot = slot.Trim().ToLowerInvariant();
                string key = "slot:" + cleanSlot;
                if (TextureCache.TryGetValue(key, out CachedTextureEntry cached))
                    return cached;

                return await MainThreadDispatcher.EnqueueAsync(delegate
                {
                    return ExportSlotOnMainThread(cleanSlot, out _, out _);
                }).ConfigureAwait(false);
            }

            if (!string.IsNullOrWhiteSpace(path))
            {
                string cleanPath = ValidateTexturePath(path);
                if (string.IsNullOrEmpty(cleanPath))
                    return null;

                string key = "path:" + cleanPath.ToLowerInvariant();
                if (TextureCache.TryGetValue(key, out CachedTextureEntry cached))
                    return cached;

                return await MainThreadDispatcher.EnqueueAsync(delegate
                {
                    if (TextureCache.TryGetValue(key, out CachedTextureEntry doubleChecked))
                        return doubleChecked;

                    Texture2D tex = ContentFinder<Texture2D>.Get(cleanPath, false);
                    if (tex == null)
                        return null;

                    byte[] png = ExportTextureToPngOnMainThread(tex, out _, out _);
                    if (png == null || png.Length == 0)
                        return null;

                    var entry = new CachedTextureEntry
                    {
                        pngBytes = png,
                        etag = ComputeETag(png),
                        width = tex.width,
                        height = tex.height
                    };
                    TextureCache[key] = entry;
                    return entry;
                }).ConfigureAwait(false);
            }

            return null;
        }

        private static CachedTextureEntry ExportSlotOnMainThread(string slot, out Color centerColor, out Color edgeColor)
        {
            centerColor = Color.clear;
            edgeColor = Color.clear;

            if (string.IsNullOrWhiteSpace(slot))
                return null;

            string cleanSlot = slot.Trim().ToLowerInvariant();
            string cacheKey = "slot:" + cleanSlot;

            byte[] png = null;
            int w = 0;
            int h = 0;

            if (cleanSlot == "window_bg")
            {
                Color fill = EnsureOpaque(Widgets.WindowBGFillColor, new Color(0.082f, 0.098f, 0.114f, 1f));
                Color border = EnsureOpaque(ReadWidgetsColor("WindowBGBorderColor", new Color(0.38f, 0.42f, 0.48f, 1f)), new Color(0.38f, 0.42f, 0.48f, 1f));
                png = BuildWindowBgPng(fill, border, 8, 8);
                w = 8;
                h = 8;
                centerColor = fill;
                edgeColor = border;
            }
            else
            {
                Texture2D tex = ResolveSlotTexture(cleanSlot);
                if (tex == null)
                    return null;

                w = tex.width;
                h = tex.height;
                png = ExportTextureToPngOnMainThread(tex, out centerColor, out edgeColor);
            }

            if (png == null || png.Length == 0)
                return null;

            var entry = new CachedTextureEntry
            {
                pngBytes = png,
                etag = ComputeETag(png),
                width = w,
                height = h
            };
            TextureCache[cacheKey] = entry;
            return entry;
        }

        private static Texture2D ResolveSlotTexture(string cleanSlot)
        {
            try
            {
                switch (cleanSlot)
                {
                    case "button_bg":
                        return Widgets.ButtonBGAtlas ?? ContentFinder<Texture2D>.Get("UI/Widgets/ButtonBG", false);
                    case "button_bg_hover":
                        return ReadWidgetsTexture("ButtonBGAtlasMouseover") ?? ContentFinder<Texture2D>.Get("UI/Widgets/ButtonBGMouseover", false);
                    case "button_bg_click":
                        return Widgets.ButtonBGAtlasClick ?? ContentFinder<Texture2D>.Get("UI/Widgets/ButtonBGClick", false);
                    case "button_subtle":
                        return Widgets.ButtonSubtleAtlas ?? ContentFinder<Texture2D>.Get("UI/Widgets/ButtonSubtleAtlas", false);
                    case "title_bg":
                        return TexUI.TitleBGTex;
                    default:
                        return null;
                }
            }
            catch
            {
                return null;
            }
        }

        private static byte[] ExportTextureToPngOnMainThread(Texture2D tex, out Color centerColor, out Color edgeColor)
        {
            centerColor = Color.clear;
            edgeColor = Color.clear;

            if (tex == null || tex.width <= 0 || tex.height <= 0)
                return null;

            int w = tex.width;
            int h = tex.height;

            RenderTexture prev = RenderTexture.active;
            RenderTexture rt = null;
            Texture2D readable = null;

            try
            {
                rt = RenderTexture.GetTemporary(w, h, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Default);
                Graphics.Blit(tex, rt);
                RenderTexture.active = rt;

                readable = new Texture2D(w, h, TextureFormat.RGBA32, false);
                readable.ReadPixels(new Rect(0f, 0f, w, h), 0, 0);
                readable.Apply();

                centerColor = readable.GetPixel(w / 2, h / 2);
                edgeColor = readable.GetPixel(w / 2, Math.Max(0, h - 2));

                byte[] png = ImageConversion.EncodeToPNG(readable);
                if (png != null && png.Length > 0 && HasVisiblePixels(readable))
                {
                    return png;
                }
            }
            catch
            {
            }
            finally
            {
                RenderTexture.active = prev;
                if (readable != null)
                {
                    try { UnityEngine.Object.Destroy(readable); } catch { }
                }
                if (rt != null)
                {
                    try { RenderTexture.ReleaseTemporary(rt); } catch { }
                }
            }

            // Waylith / CPU 可读贴图兜底：直接从源贴图采样与编码 PNG
            try
            {
                centerColor = tex.GetPixel(w / 2, h / 2);
                edgeColor = tex.GetPixel(w / 2, Math.Max(0, h - 2));
                return ImageConversion.EncodeToPNG(tex);
            }
            catch
            {
                return null;
            }
        }

        private static bool HasVisiblePixels(Texture2D tex)
        {
            try
            {
                int w = tex.width;
                int h = tex.height;
                Color c1 = tex.GetPixel(w / 2, h / 2);
                Color c2 = tex.GetPixel(0, 0);
                Color c3 = tex.GetPixel(Math.Max(0, w - 1), Math.Max(0, h - 1));
                return c1.a > 0.01f || c2.a > 0.01f || c3.a > 0.01f;
            }
            catch
            {
                return false;
            }
        }

        private static byte[] BuildWindowBgPng(Color fill, Color border, int width, int height)
        {
            Texture2D tex = null;
            try
            {
                tex = new Texture2D(width, height, TextureFormat.RGBA32, false);
                for (int y = 0; y < height; y++)
                {
                    for (int x = 0; x < width; x++)
                    {
                        bool isEdge = x == 0 || y == 0 || x == width - 1 || y == height - 1;
                        tex.SetPixel(x, y, isEdge ? border : fill);
                    }
                }
                tex.Apply();
                return ImageConversion.EncodeToPNG(tex);
            }
            finally
            {
                if (tex != null)
                {
                    try { UnityEngine.Object.Destroy(tex); } catch { }
                }
            }
        }

        private static string ValidateTexturePath(string rawPath)
        {
            if (string.IsNullOrWhiteSpace(rawPath))
                return null;

            string cleaned = rawPath.Trim().Replace('\\', '/');
            if (cleaned.StartsWith("/", StringComparison.Ordinal) ||
                cleaned.Contains("..") ||
                cleaned.IndexOf(':') >= 0 ||
                cleaned.IndexOf('\0') >= 0)
            {
                return null;
            }

            return cleaned;
        }

        private static Color ReadWidgetsColor(string fieldName, Color fallback)
        {
            try
            {
                FieldInfo field = typeof(Widgets).GetField(fieldName, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
                if (field != null && field.FieldType == typeof(Color))
                {
                    return (Color)field.GetValue(null);
                }
            }
            catch
            {
            }

            return fallback;
        }

        private static Texture2D ReadWidgetsTexture(string fieldName)
        {
            try
            {
                FieldInfo field = typeof(Widgets).GetField(fieldName, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
                if (field != null && typeof(Texture2D).IsAssignableFrom(field.FieldType))
                {
                    return field.GetValue(null) as Texture2D;
                }
            }
            catch
            {
            }

            return null;
        }

        private static string BuildLiveThemeExtraCss()
        {
            var sb = new StringBuilder();
            sb.AppendLine("[data-theme=\"ingame-live\"] .omni-action-btn,");
            sb.AppendLine("[data-theme=\"ingame-live\"] button.omni-themed-btn,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"normal\"],");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"primary\"],");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"normal\"],");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"primary\"] {");
            sb.AppendLine("  background: transparent;");
            sb.AppendLine("  border-style: solid;");
            sb.AppendLine("  border-width: 6px;");
            sb.AppendLine("  border-image: url(\"/api/v1/omniscreen/texture?slot=button_bg\") 6 fill / 6px stretch;");
            sb.AppendLine("  box-shadow: none;");
            sb.AppendLine("}");
            sb.AppendLine("[data-theme=\"ingame-live\"] .omni-action-btn:hover,");
            sb.AppendLine("[data-theme=\"ingame-live\"] button.omni-themed-btn:hover,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"normal\"]:hover,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"primary\"]:hover,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"normal\"]:hover,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"primary\"]:hover {");
            sb.AppendLine("  border-image-source: url(\"/api/v1/omniscreen/texture?slot=button_bg_hover\");");
            sb.AppendLine("}");
            sb.AppendLine("[data-theme=\"ingame-live\"] .omni-action-btn:active,");
            sb.AppendLine("[data-theme=\"ingame-live\"] button.omni-themed-btn:active,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"normal\"]:active,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn=\"primary\"]:active,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"normal\"]:active,");
            sb.AppendLine("[data-theme=\"ingame-live\"] [data-omni-btn-auto=\"primary\"]:active {");
            sb.AppendLine("  border-image-source: url(\"/api/v1/omniscreen/texture?slot=button_bg_click\");");
            sb.AppendLine("}");
            return sb.ToString();
        }

        private static string ComputeETag(byte[] data)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(data);
                var sb = new StringBuilder(18);
                sb.Append('"');
                for (int i = 0; i < 8; i++)
                {
                    sb.Append(hash[i].ToString("x2"));
                }
                sb.Append('"');
                return sb.ToString();
            }
        }

        private static bool IsCustomizedInGameSkin(Color windowFill, Color windowBorder, Color menuFill, Color buttonCenter, Color buttonEdge)
        {
            const float threshold = 0.07f;
            return MaxChannelDelta(windowFill, new Color(0.082f, 0.098f, 0.114f, 1f)) > threshold ||
                   MaxChannelDelta(windowBorder, new Color(0.380f, 0.424f, 0.478f, 1f)) > threshold ||
                   MaxChannelDelta(menuFill, new Color(0.165f, 0.169f, 0.173f, 1f)) > threshold ||
                   MaxChannelDelta(buttonCenter, new Color(0.415f, 0.318f, 0.180f, 1f)) > threshold ||
                   MaxChannelDelta(buttonEdge, new Color(0.490f, 0.380f, 0.200f, 1f)) > threshold;
        }

        private static float MaxChannelDelta(Color a, Color b)
        {
            float dr = Mathf.Abs(a.r - b.r);
            float dg = Mathf.Abs(a.g - b.g);
            float db = Mathf.Abs(a.b - b.b);
            return Mathf.Max(dr, Mathf.Max(dg, db));
        }

        private static Color EnsureOpaque(Color c, Color fallback)
        {
            if (c.a < 0.1f)
                return fallback;

            return new Color(Mathf.Clamp01(c.r), Mathf.Clamp01(c.g), Mathf.Clamp01(c.b), 1f);
        }

        private static double ComputeRelativeLuminance(Color c)
        {
            return 0.2126 * Linearize(Mathf.Clamp01(c.r)) +
                   0.7152 * Linearize(Mathf.Clamp01(c.g)) +
                   0.0722 * Linearize(Mathf.Clamp01(c.b));
        }

        private static double Linearize(double channel)
        {
            return channel <= 0.03928 ? channel / 12.92 : Math.Pow((channel + 0.055) / 1.055, 2.4);
        }

        private static Color ShiftBrightness(Color c, float delta)
        {
            return new Color(
                Mathf.Clamp01(c.r + delta),
                Mathf.Clamp01(c.g + delta),
                Mathf.Clamp01(c.b + delta),
                1f);
        }

        private static Color EnsureContrast(Color candidate, Color background, bool isLightBg)
        {
            double l1 = ComputeRelativeLuminance(candidate);
            double l2 = ComputeRelativeLuminance(background);
            double ratio = (Math.Max(l1, l2) + 0.05) / (Math.Min(l1, l2) + 0.05);
            if (ratio >= 2.2)
                return new Color(Mathf.Clamp01(candidate.r), Mathf.Clamp01(candidate.g), Mathf.Clamp01(candidate.b), 1f);

            return isLightBg ? new Color(0.45f, 0.34f, 0.19f, 1f) : new Color(0.55f, 0.43f, 0.24f, 1f);
        }

        private static string ToHex(Color c)
        {
            int r = Mathf.Clamp((int)Math.Round(c.r * 255f), 0, 255);
            int g = Mathf.Clamp((int)Math.Round(c.g * 255f), 0, 255);
            int b = Mathf.Clamp((int)Math.Round(c.b * 255f), 0, 255);
            return $"#{r:x2}{g:x2}{b:x2}";
        }
    }
}
