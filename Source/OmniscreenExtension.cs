// AI 辅助生成
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using RIMAPI.Core;
using RIMAPI.Http;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// RIMAPI 扩展路由入口（RIMAPI 启动时自动扫描并挂载到 /api/v1/omniscreen/*）：
    /// - GET /api/v1/omniscreen/panels       返回已注册面板 JSON 数组
    /// - GET /api/v1/omniscreen/ui           返回工作台首页 index.html
    /// - GET /api/v1/omniscreen/ui/...       托管纯原生零依赖 WebUI 静态资源
    /// </summary>
    public sealed class OmniscreenExtension : IRimApiExtension
    {
        private const string ExtensionPrefix = "/api/v1/omniscreen/";
        private const string UiPrefix = "/api/v1/omniscreen/ui/";

        private static readonly HashSet<string> AllowedStaticExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".html", ".htm", ".css", ".js", ".mjs", ".json", ".map",
            ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico",
            ".woff", ".woff2", ".ttf", ".txt", ".md"
        };

        public string ExtensionId => "omniscreen";
        public string ExtensionName => "Omniscreen Workspace";
        public string Version => "1.0.0";

        public void RegisterServices(IServiceCollection services)
        {
        }

        public void RegisterEvents(IEventRegistry eventRegistry)
        {
        }

        public void RegisterEndpoints(IExtensionRouter router)
        {
            if (router == null)
                return;

            // 1. 面板注册表 API: GET /api/v1/omniscreen/panels
            router.Get("panels", HandleGetPanelsAsync);

            // 2. 静态页面入口: GET /api/v1/omniscreen/ui (兼容末尾有无斜杠)
            router.Get("ui", HandleGetUiIndexAsync);

            // 3. 挂载在 /api/v1/omniscreen/ui/... 下的多级静态资源路由（如 /ui/app.js、/ui/vendor/dockview-core.js）
            router.Get("ui/{p1}", HandleGetUiSubpathAsync);
            router.Get("ui/{p1}/{p2}", HandleGetUiSubpathAsync);
            router.Get("ui/{p1}/{p2}/{p3}", HandleGetUiSubpathAsync);

            // 4. 兼容浏览器打开 /api/v1/omniscreen/ui（无尾斜杠）时的相对路径解析（如 ./style.css -> /api/v1/omniscreen/style.css）
            router.Get("vendor/{p1}", HandleGetExtensionRelativeAssetAsync);
            router.Get("vendor/{p1}/{p2}", HandleGetExtensionRelativeAssetAsync);
            router.Get("{file}", HandleGetExtensionRelativeAssetAsync);

            Log.Message("[Omniscreen] 已挂载 RIMAPI 路由: /api/v1/omniscreen/ui 与 /api/v1/omniscreen/panels");
        }

        private static async Task HandleGetPanelsAsync(RimApiContext context)
        {
            try
            {
                List<PanelInfo> panels = PanelRegistry.GetPanels();
                await ResponseBuilder.Success(context.Response, panels);
            }
            catch (Exception ex)
            {
                await ResponseBuilder.Error(context.Response, HttpStatusCode.InternalServerError, ex.Message);
            }
        }

        private static async Task HandleGetUiIndexAsync(RimApiContext context)
        {
            await ServeStaticFileAsync(context, "index.html");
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

        private static async Task ServeStaticFileAsync(RimApiContext context, string relativePath)
        {
            try
            {
                string webUiDir = OmniscreenMod.ResolveWebUiDir();
                if (string.IsNullOrEmpty(webUiDir) || !Directory.Exists(webUiDir))
                {
                    await ResponseBuilder.Error(context.Response, HttpStatusCode.NotFound, "Omniscreen WebUI directory not found.");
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
                context.Response.StatusCode = (int)HttpStatusCode.OK;
                context.Response.ContentType = ResolveContentType(ext);
                await context.Response.SendAsync(content);
            }
            catch (Exception ex)
            {
                Log.Warning($"[Omniscreen] 读取静态文件失败 ({relativePath}): {ex.Message}");
                await ResponseBuilder.Error(context.Response, HttpStatusCode.InternalServerError, "Failed to serve static resource.");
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
