// AI 辅助生成
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using RIMAPI.Core;
using RIMAPI.Http;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// RIMAPI 扩展路由入口（RIMAPI 启动时自动扫描并挂载到 /api/v1/omniscreen/*）：
    /// - GET  /api/v1/omniscreen/panels       返回已注册面板 JSON 数组
    /// - GET  /api/v1/omniscreen/ui           返回工作台首页 index.html
    /// - GET  /api/v1/omniscreen/ui/...       托管纯原生零依赖 WebUI 静态资源
    /// - GET  /api/v1/omniscreen/sdk/...      托管跨面板共享 SDK 静态资源
    /// - GET  /api/v1/omniscreen/themes       返回主题列表、当前激活主题及适配器 CSS
    /// - GET  /api/v1/omniscreen/theme        返回当前激活主题
    /// - POST /api/v1/omniscreen/theme        切换并持久化激活主题
    /// - GET  /api/v1/omniscreen/adapters     返回子面板适配器 CSS 映射
    /// - GET  /api/v1/omniscreen/i18n         返回 RimWorld 原生 Keyed 本地化词典（支持 prefix/lang）
    /// - POST /api/v1/omniscreen/rescan       重新扫描声明式扩展、重采实机 UI 皮肤并刷新 i18n 快照
    /// - GET  /api/v1/omniscreen/assets/...   白名单静态托管其他 Mod 的 OmniScreen/ 资源
    /// - GET  /api/v1/omniscreen/texture      导出并缓存实机 UI 贴图 PNG
    /// - GET  /api/v1/omniscreen/stream|bus   统一 SSE 事件总线长连接
    /// - POST /api/v1/omniscreen/bus/publish  向 SSE 事件总线发布事件
    /// - GET  /api/v1/omniscreen/frame        读取最新二进制帧
    /// - GET  /api/v1/omniscreen/health       返回运行健康状态与统计信息
    /// </summary>
    public sealed class OmniscreenExtension : IRimApiExtension
    {
        private const string ExtensionPrefix = "/api/v1/omniscreen/";
        private const string UiPrefix = "/api/v1/omniscreen/ui/";
        private const string AssetsPrefix = "/api/v1/omniscreen/assets/";

        private static readonly JsonSerializerOptions CamelJsonOptions = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            DictionaryKeyPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
        };

        private static readonly HashSet<string> AllowedStaticExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".html", ".htm", ".css", ".js", ".mjs", ".json", ".map",
            ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico",
            ".woff", ".woff2", ".ttf", ".txt", ".md"
        };

        public string ExtensionId => "omniscreen";
        public string ExtensionName => "OmniScreen Workspace";
        public string Version => "1.4.0";

        public void RegisterServices(IServiceCollection services)
        {
        }

        public void RegisterEvents(IEventRegistry eventRegistry)
        {
            EventBus.AttachEventRegistry(eventRegistry);
        }

        public void RegisterEndpoints(IExtensionRouter router)
        {
            if (router == null)
                return;

            // 1. 面板注册表 API
            router.Get("panels", HandleGetPanelsAsync);

            // 2. 统一主题、适配器与本地化 API
            router.Get("themes", HandleGetThemesAsync);
            router.Get("theme", HandleGetActiveThemeAsync);
            router.Post("theme", HandleSetActiveThemeAsync);
            router.Get("adapters", HandleGetAdaptersAsync);
            router.Get("i18n", HandleGetI18nAsync);
            router.Post("rescan", HandleRescanAsync);

            // 3. 实机贴图、Mod 图标与 Mod 资产白名单 API
            router.Get("texture", HandleGetTextureAsync);
            router.Get("mod-icon", HandleGetModIconAsync);
            router.Get("assets/{pkg}/{p1}", HandleGetModAssetAsync);
            router.Get("assets/{pkg}/{p1}/{p2}", HandleGetModAssetAsync);
            router.Get("assets/{pkg}/{p1}/{p2}/{p3}", HandleGetModAssetAsync);
            router.Get("assets/{pkg}/{p1}/{p2}/{p3}/{p4}", HandleGetModAssetAsync);

            // 4. 统一 SSE 事件总线与二进制帧 API
            router.Get("stream", HandleGetEventStreamAsync);
            router.Get("bus", HandleGetEventStreamAsync);
            router.Post("bus/publish", HandlePostBusPublishAsync);
            router.Get("frame", HandleGetFrameAsync);

            // 5. 健康检查
            router.Get("health", HandleGetHealthAsync);

            // 6. 静态页面与共享 SDK / vendor 路由
            router.Get("ui", HandleGetUiIndexAsync);
            router.Get("ui/{p1}", HandleGetUiSubpathAsync);
            router.Get("ui/{p1}/{p2}", HandleGetUiSubpathAsync);
            router.Get("ui/{p1}/{p2}/{p3}", HandleGetUiSubpathAsync);
            router.Get("sdk/{p1}", HandleGetExtensionRelativeAssetAsync);
            router.Get("sdk/{p1}/{p2}", HandleGetExtensionRelativeAssetAsync);
            router.Get("vendor/{p1}", HandleGetExtensionRelativeAssetAsync);
            router.Get("vendor/{p1}/{p2}", HandleGetExtensionRelativeAssetAsync);

            // 7. 兜底相对静态资源（必须最后注册，避免拦截具名 API 路由）
            router.Get("{file}", HandleGetExtensionRelativeAssetAsync);

            Log.Message("[OmniScreen] 已挂载 RIMAPI v1.4.0 路由: ui, panels, themes, theme, adapters, i18n, rescan, assets, mod-icon, texture, stream/bus, bus/publish, frame, health, sdk");
        }

        private static async Task HandleGetPanelsAsync(RimApiContext context)
        {
            try
            {
                List<PanelInfo> panels = PanelRegistry.GetPanels();
                await SendJsonAsync(context.Response, panels);
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetThemesAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.EnsureScanned();
                var payload = new
                {
                    activeThemeId = ThemeRegistry.GetActiveThemeId(),
                    themes = ThemeRegistry.GetThemes(),
                    adapters = ThemeRegistry.GetAdapters()
                };
                await SendJsonAsync(context.Response, payload);
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetActiveThemeAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.EnsureScanned();
                string activeId = ThemeRegistry.GetActiveThemeId();
                ThemeManifest theme = ThemeRegistry.GetTheme(activeId) ?? ThemeRegistry.GetTheme(ThemeRegistry.DefaultThemeId);
                var payload = new
                {
                    id = activeId,
                    colorScheme = theme?.colorScheme ?? "dark",
                    theme = theme
                };
                await SendJsonAsync(context.Response, payload);
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleSetActiveThemeAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.EnsureScanned();
                string requestedId = context.Request?.QueryString?["id"];

                if (string.IsNullOrWhiteSpace(requestedId) && context.Request != null && context.Request.HasEntityBody)
                {
                    byte[] bodyBytes = await context.Request.ReadBodyBytesAsync();
                    if (bodyBytes != null && bodyBytes.Length > 0)
                    {
                        string bodyText = Encoding.UTF8.GetString(bodyBytes);
                        using (JsonDocument doc = JsonDocument.Parse(bodyText, new JsonDocumentOptions
                        {
                            AllowTrailingCommas = true,
                            CommentHandling = JsonCommentHandling.Skip
                        }))
                        {
                            if (doc.RootElement.ValueKind == JsonValueKind.Object)
                            {
                                if (doc.RootElement.TryGetProperty("id", out JsonElement idElem) && idElem.ValueKind == JsonValueKind.String)
                                {
                                    requestedId = idElem.GetString();
                                }
                                else if (doc.RootElement.TryGetProperty("theme", out JsonElement themeElem) && themeElem.ValueKind == JsonValueKind.String)
                                {
                                    requestedId = themeElem.GetString();
                                }
                            }
                        }
                    }
                }

                if (string.IsNullOrWhiteSpace(requestedId))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing theme id.");
                    return;
                }

                if (!ThemeRegistry.SetActiveTheme(requestedId, true))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, $"Theme not found: {requestedId}");
                    return;
                }

                string activeId = ThemeRegistry.GetActiveThemeId();
                ThemeManifest theme = ThemeRegistry.GetTheme(activeId);
                await SendJsonAsync(context.Response, new
                {
                    id = activeId,
                    colorScheme = theme?.colorScheme ?? "dark",
                    theme = theme
                });
            }
            catch (JsonException ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, $"Invalid JSON body: {ex.Message}");
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetAdaptersAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.EnsureScanned();
                await SendJsonAsync(context.Response, ThemeRegistry.GetAdapters());
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetI18nAsync(RimApiContext context)
        {
            try
            {
                string rawPrefix = context.Request?.QueryString?["prefix"];
                string prefix = string.IsNullOrEmpty(rawPrefix) ? I18nRegistry.DefaultPrefix : rawPrefix;
                if (!I18nRegistry.IsValidPrefix(prefix))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Invalid prefix parameter. Expected [A-Za-z0-9_.-]{1,64}.");
                    return;
                }

                string lang = context.Request?.QueryString?["lang"];
                I18nPayload payload = I18nRegistry.GetTranslations(prefix, lang);
                context.Response.Headers.Set("Cache-Control", "no-cache");
                await SendJsonAsync(context.Response, payload);
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleRescanAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.ScanAllRunningMods();
                bool sampled = false;
                try
                {
                    sampled = await MainThreadDispatcher.EnqueueAsync(delegate
                    {
                        InGameThemeSampler.SampleAndRegisterSafe();
                        I18nRegistry.RefreshSnapshots();
                        return true;
                    }, 4000);
                }
                catch (Exception ex)
                {
                    Log.Warning($"[OmniScreen] rescan 主线程重采皮肤/刷新 i18n 超时或失败: {ex.Message}");
                    I18nRegistry.RefreshSnapshots();
                }

                await SendJsonAsync(context.Response, new
                {
                    ok = true,
                    themeSampled = sampled,
                    activeThemeId = ThemeRegistry.GetActiveThemeId(),
                    panelCount = PanelRegistry.GetPanels().Count,
                    themeCount = ThemeRegistry.GetThemes().Count,
                    adapterCount = ThemeRegistry.GetAdapters().Count
                });
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetModIconAsync(RimApiContext context)
        {
            try
            {
                string pkgId = context.Request?.QueryString?["packageId"];
                if (string.IsNullOrWhiteSpace(pkgId))
                    pkgId = context.Request?.QueryString?["id"];

                if (string.IsNullOrWhiteSpace(pkgId))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing packageId query parameter.");
                    return;
                }

                string iconPath = DeclarativeScanner.ResolveModIconFilePath(pkgId);
                if (string.IsNullOrEmpty(iconPath) || !File.Exists(iconPath))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Mod icon not found.");
                    return;
                }

                string ext = Path.GetExtension(iconPath);
                byte[] content = await File.ReadAllBytesAsync(iconPath);
                string etag = ComputeETag(content);
                context.Response.Headers.Set("ETag", etag);
                context.Response.Headers.Set("Cache-Control", "public, max-age=600");

                if (MatchesIfNoneMatch(context.Request, etag))
                {
                    context.Response.StatusCode = (int)HttpStatusCode.NotModified;
                    context.Response.ContentType = ResolveContentType(ext);
                    await context.Response.SendAsync(Array.Empty<byte>());
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = ResolveContentType(ext);
                await context.Response.SendAsync(content);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取 Mod 图标失败: {ex.Message}");
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, "Failed to serve mod icon.");
            }
        }

        private static async Task HandleGetModAssetAsync(RimApiContext context)
        {
            try
            {
                string absPath = context?.Request?.Url?.AbsolutePath ?? string.Empty;
                if (!TryExtractModAssetParts(absPath, out string pkgId, out string relativePath))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Mod asset not found.");
                    return;
                }

                string ext = Path.GetExtension(relativePath);
                if (string.IsNullOrEmpty(ext) || !AllowedStaticExtensions.Contains(ext))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Unsupported asset type.");
                    return;
                }

                string fullPath = DeclarativeScanner.ResolveModAssetPath(pkgId, relativePath);
                if (string.IsNullOrEmpty(fullPath))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Mod asset not found.");
                    return;
                }

                byte[] content = await File.ReadAllBytesAsync(fullPath);
                string etag = ComputeETag(content);
                context.Response.Headers.Set("ETag", etag);
                context.Response.Headers.Set("Cache-Control", IsRevalidateCodeExtension(ext) ? "no-cache" : "public, max-age=300");

                if (MatchesIfNoneMatch(context.Request, etag))
                {
                    context.Response.StatusCode = (int)HttpStatusCode.NotModified;
                    context.Response.ContentType = ResolveContentType(ext);
                    await context.Response.SendAsync(Array.Empty<byte>());
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = ResolveContentType(ext);
                await context.Response.SendAsync(content);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取 Mod 资产失败: {ex.Message}");
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, "Failed to serve mod asset.");
            }
        }

        private static async Task HandleGetTextureAsync(RimApiContext context)
        {
            try
            {
                string slot = context.Request?.QueryString?["slot"];
                string path = context.Request?.QueryString?["path"];
                if (string.IsNullOrWhiteSpace(slot) && string.IsNullOrWhiteSpace(path))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing slot or path query parameter.");
                    return;
                }

                CachedTextureEntry entry = await InGameThemeSampler.GetOrExportTextureAsync(slot, path);
                if (entry == null || entry.pngBytes == null || entry.pngBytes.Length == 0)
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Texture not found.");
                    return;
                }

                context.Response.Headers.Set("ETag", entry.etag);
                context.Response.Headers.Set("Cache-Control", "public, max-age=600");

                if (MatchesIfNoneMatch(context.Request, entry.etag))
                {
                    context.Response.StatusCode = (int)HttpStatusCode.NotModified;
                    context.Response.ContentType = "image/png";
                    await context.Response.SendAsync(Array.Empty<byte>());
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = "image/png";
                await context.Response.SendAsync(entry.pngBytes);
            }
            catch (TimeoutException ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.GatewayTimeout, ex.Message);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 导出贴图失败: {ex.Message}");
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, "Failed to export texture.");
            }
        }

        private static Task HandleGetEventStreamAsync(RimApiContext context)
        {
            return EventBus.HandleStreamConnectionAsync(context);
        }

        private static async Task HandlePostBusPublishAsync(RimApiContext context)
        {
            try
            {
                if (context.Request == null || !context.Request.HasEntityBody)
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing JSON body.");
                    return;
                }

                byte[] bodyBytes = await context.Request.ReadBodyBytesAsync();
                if (bodyBytes == null || bodyBytes.Length == 0)
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Empty JSON body.");
                    return;
                }

                string topic = null;
                object payload = null;
                string bodyText = Encoding.UTF8.GetString(bodyBytes);
                using (JsonDocument doc = JsonDocument.Parse(bodyText, new JsonDocumentOptions
                {
                    AllowTrailingCommas = true,
                    CommentHandling = JsonCommentHandling.Skip
                }))
                {
                    if (doc.RootElement.ValueKind != JsonValueKind.Object)
                    {
                        await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Body must be a JSON object.");
                        return;
                    }

                    if (doc.RootElement.TryGetProperty("topic", out JsonElement topicElem) && topicElem.ValueKind == JsonValueKind.String)
                    {
                        topic = topicElem.GetString();
                    }

                    if (doc.RootElement.TryGetProperty("payload", out JsonElement payloadElem))
                    {
                        // 克隆出独立的 JsonElement，避免 JsonDocument 释放后读取失效
                        payload = payloadElem.Clone();
                    }
                }

                if (string.IsNullOrWhiteSpace(topic))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing topic.");
                    return;
                }

                EventBus.Publish(topic, payload);
                await SendJsonAsync(context.Response, new { ok = true });
            }
            catch (JsonException ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, $"Invalid JSON body: {ex.Message}");
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetFrameAsync(RimApiContext context)
        {
            try
            {
                string topic = context.Request?.QueryString?["topic"];
                if (string.IsNullOrWhiteSpace(topic))
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.BadRequest, "Missing topic query parameter.");
                    return;
                }

                if (!EventBus.TryGetLatestBinaryFrame(topic, out BinaryFrameEntry frame) || frame == null || frame.data == null)
                {
                    await SendErrorJsonAsync(context.Response, HttpStatusCode.NotFound, "Frame not found.");
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = string.IsNullOrWhiteSpace(frame.mimeType) ? "application/octet-stream" : frame.mimeType;
                context.Response.Headers.Set("Cache-Control", "no-store");
                context.Response.Headers.Set("X-OmniScreen-Seq", frame.seq.ToString());
                await context.Response.SendAsync(frame.data);
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetHealthAsync(RimApiContext context)
        {
            try
            {
                DeclarativeScanner.EnsureScanned();
                await SendJsonAsync(context.Response, new
                {
                    status = "ok",
                    version = "1.4.0",
                    programState = MainThreadDispatcher.GetProgramState(),
                    tick = MainThreadDispatcher.GetTick(),
                    saveKey = MainThreadDispatcher.GetSaveKey(),
                    activeTheme = ThemeRegistry.GetActiveThemeId(),
                    panelCount = PanelRegistry.GetPanels().Count,
                    themeCount = ThemeRegistry.GetThemes().Count,
                    busClients = EventBus.ClientCount
                });
            }
            catch (Exception ex)
            {
                await SendErrorJsonAsync(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetUiIndexAsync(RimApiContext context)
        {
            try
            {
                string webUiDir = OmniscreenMod.ResolveWebUiDir();
                if (string.IsNullOrEmpty(webUiDir) || !Directory.Exists(webUiDir))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "OmniScreen WebUI directory not found.");
                    return;
                }

                string indexPath = Path.Combine(Path.GetFullPath(webUiDir), "index.html");
                if (!File.Exists(indexPath))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "Static file not found: index.html");
                    return;
                }

                string html = await File.ReadAllTextAsync(indexPath, Encoding.UTF8);
                try
                {
                    string requestedLang = context.Request?.QueryString?["lang"];
                    I18nPayload i18nPayload = I18nRegistry.GetTranslations(I18nRegistry.DefaultPrefix, requestedLang);
                    string safeJson = I18nRegistry.SerializeForInlineScript(i18nPayload);
                    string inlineTag = $"  <script>window.__OMNI_I18N__={safeJson};</script>\n";

                    int headCloseIdx = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
                    if (headCloseIdx >= 0)
                    {
                        html = html.Insert(headCloseIdx, inlineTag);
                    }
                    else
                    {
                        html = inlineTag + html;
                    }
                }
                catch (Exception ex)
                {
                    Log.Warning($"[OmniScreen] 首页内联注入 window.__OMNI_I18N__ 失败（已回退原页面）: {ex.Message}");
                }

                byte[] content = Encoding.UTF8.GetBytes(html);
                string etag = ComputeETag(content);
                context.Response.Headers.Set("ETag", etag);
                context.Response.Headers.Set("Cache-Control", "no-cache");

                if (MatchesIfNoneMatch(context.Request, etag))
                {
                    context.Response.StatusCode = (int)HttpStatusCode.NotModified;
                    context.Response.ContentType = "text/html; charset=utf-8";
                    await context.Response.SendAsync(Array.Empty<byte>());
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = "text/html; charset=utf-8";
                await context.Response.SendAsync(content);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取首页 index.html 失败: {ex.Message}");
                await ResponseBuilder.Error(context.Response, HttpStatusCode.InternalServerError, "Failed to serve static resource.");
            }
        }

        private static async Task HandleGetUiSubpathAsync(RimApiContext context)
        {
            string absPath = context?.Request?.Url?.AbsolutePath ?? string.Empty;
            if (!TryExtractRelativePath(absPath, UiPrefix, out string relativePath))
            {
                await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "Static resource not found.");
                return;
            }

            await ServeStaticFileAsync(context, relativePath);
        }

        private static async Task HandleGetExtensionRelativeAssetAsync(RimApiContext context)
        {
            string absPath = context?.Request?.Url?.AbsolutePath ?? string.Empty;
            if (!TryExtractRelativePath(absPath, ExtensionPrefix, out string relativePath))
            {
                await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "Static resource not found.");
                return;
            }

            await ServeStaticFileAsync(context, relativePath);
        }

        private static bool TryExtractRelativePath(string requestAbsolutePath, string prefix, out string relativePath)
        {
            relativePath = null;
            if (string.IsNullOrEmpty(requestAbsolutePath))
                return false;

            string decoded = Uri.UnescapeDataString(requestAbsolutePath);
            if (!decoded.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return false;

            string sub = decoded.Substring(prefix.Length).Trim('/');
            if (string.IsNullOrEmpty(sub))
            {
                relativePath = "index.html";
                return true;
            }

            // 拦截任何目录穿越字符与非法字符
            if (sub.Contains("..") || sub.IndexOf(':') >= 0 || sub.IndexOf('\0') >= 0)
                return false;

            string[] segments = sub.Split(new[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length == 0)
                return false;

            foreach (string seg in segments)
            {
                if (seg == "." || seg == ".." || seg.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    return false;
            }

            relativePath = Path.Combine(segments);
            return true;
        }

        private static bool TryExtractModAssetParts(string requestAbsolutePath, out string packageId, out string relativePath)
        {
            packageId = null;
            relativePath = null;
            if (string.IsNullOrEmpty(requestAbsolutePath))
                return false;

            if (!requestAbsolutePath.StartsWith(AssetsPrefix, StringComparison.OrdinalIgnoreCase))
                return false;

            string rawSub = requestAbsolutePath.Substring(AssetsPrefix.Length).Trim('/');
            if (string.IsNullOrEmpty(rawSub))
                return false;

            // 先按原始 '/' 分段，再逐段 URL 解码，防止 %2F 绕过层级校验
            string[] rawSegments = rawSub.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (rawSegments.Length < 2)
                return false;

            char[] invalidChars = Path.GetInvalidFileNameChars();
            var decodedSegments = new string[rawSegments.Length];
            for (int i = 0; i < rawSegments.Length; i++)
            {
                string seg = Uri.UnescapeDataString(rawSegments[i]);
                if (string.IsNullOrWhiteSpace(seg) ||
                    seg == "." ||
                    seg == ".." ||
                    seg.Contains("..") ||
                    seg.IndexOf('/') >= 0 ||
                    seg.IndexOf('\\') >= 0 ||
                    seg.IndexOf(':') >= 0 ||
                    seg.IndexOf('\0') >= 0 ||
                    seg.IndexOfAny(invalidChars) >= 0)
                {
                    return false;
                }

                decodedSegments[i] = seg;
            }

            packageId = decodedSegments[0];
            relativePath = Path.Combine(decodedSegments.AsSpan(1).ToArray());
            return true;
        }

        private static Task SendJsonAsync(RimApiResponse response, object payload, HttpStatusCode statusCode = HttpStatusCode.OK)
        {
            string json = JsonSerializer.Serialize(payload, CamelJsonOptions);
            return ResponseBuilder.SendRawJson(response, json, statusCode);
        }

        private static Task SendErrorJsonAsync(RimApiResponse response, HttpStatusCode statusCode, string message)
        {
            return SendJsonAsync(response, new { error = message }, statusCode);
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

        private static bool MatchesIfNoneMatch(RimApiRequest request, string etag)
        {
            string header = request?.Headers?["If-None-Match"];
            if (string.IsNullOrWhiteSpace(header) || string.IsNullOrWhiteSpace(etag))
                return false;

            string trimmedHeader = header.Trim();
            if (trimmedHeader == "*")
                return true;

            string[] candidates = trimmedHeader.Split(',');
            for (int i = 0; i < candidates.Length; i++)
            {
                string candidate = candidates[i].Trim();
                if (candidate.StartsWith("W/", StringComparison.OrdinalIgnoreCase))
                {
                    candidate = candidate.Substring(2).Trim();
                }

                if (string.Equals(candidate, etag, StringComparison.Ordinal))
                    return true;
            }

            return false;
        }

        private static async Task ServeStaticFileAsync(RimApiContext context, string relativePath)
        {
            try
            {
                string webUiDir = OmniscreenMod.ResolveWebUiDir();
                if (string.IsNullOrEmpty(webUiDir) || !Directory.Exists(webUiDir))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "OmniScreen WebUI directory not found.");
                    return;
                }

                string ext = Path.GetExtension(relativePath);
                if (string.IsNullOrEmpty(ext) || !AllowedStaticExtensions.Contains(ext))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "Unsupported static resource type.");
                    return;
                }

                string fullRoot = Path.GetFullPath(webUiDir);
                if (!fullRoot.EndsWith(Path.DirectorySeparatorChar.ToString()))
                {
                    fullRoot += Path.DirectorySeparatorChar;
                }

                string fullFilePath = Path.GetFullPath(Path.Combine(fullRoot, relativePath));
                if (!fullFilePath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(fullFilePath))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, $"Static file not found: {relativePath}");
                    return;
                }

                byte[] content = await File.ReadAllBytesAsync(fullFilePath);
                string etag = ComputeETag(content);
                context.Response.Headers.Set("ETag", etag);
                context.Response.Headers.Set("Cache-Control", IsRevalidateCodeExtension(ext) ? "no-cache" : "public, max-age=300");

                if (MatchesIfNoneMatch(context.Request, etag))
                {
                    context.Response.StatusCode = (int)HttpStatusCode.NotModified;
                    context.Response.ContentType = ResolveContentType(ext);
                    await context.Response.SendAsync(Array.Empty<byte>());
                    return;
                }

                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = ResolveContentType(ext);
                await context.Response.SendAsync(content);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取静态文件失败 ({relativePath}): {ex.Message}");
                await ResponseBuilder.Error(context.Response, HttpStatusCode.InternalServerError, "Failed to serve static resource.");
            }
        }

        private static bool IsRevalidateCodeExtension(string ext)
        {
            switch (ext?.ToLowerInvariant())
            {
                case ".html":
                case ".htm":
                case ".js":
                case ".mjs":
                case ".css":
                case ".json":
                case ".map":
                    return true;
                default:
                    return false;
            }
        }

        private static string ResolveContentType(string ext)
        {
            switch (ext?.ToLowerInvariant())
            {
                case ".html":
                case ".htm":
                    return "text/html; charset=utf-8";
                case ".css":
                    return "text/css; charset=utf-8";
                case ".js":
                case ".mjs":
                    return "application/javascript; charset=utf-8";
                case ".json":
                case ".map":
                    return "application/json; charset=utf-8";
                case ".svg":
                    return "image/svg+xml";
                case ".png":
                    return "image/png";
                case ".jpg":
                case ".jpeg":
                    return "image/jpeg";
                case ".gif":
                    return "image/gif";
                case ".webp":
                    return "image/webp";
                case ".ico":
                    return "image/x-icon";
                case ".woff":
                    return "font/woff";
                case ".woff2":
                    return "font/woff2";
                case ".ttf":
                    return "font/ttf";
                case ".txt":
                case ".md":
                    return "text/plain; charset=utf-8";
                default:
                    return "application/octet-stream";
            }
        }
    }
}
