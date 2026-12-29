// AI 辅助生成
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using RIMAPI;
using RIMAPI.Core;
using UnityEngine;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// Omniscreen 轻量配置项（仅存于本地 Config 目录，完全不写入游戏存档）。
    /// </summary>
    public sealed class OmniscreenSettings : ModSettings
    {
        public bool enableFallbackPanels = true;
        public bool showMainButton = true;
        public string activeThemeId = "rimworld";

        public override void ExposeData()
        {
            base.ExposeData();
            Scribe_Values.Look(ref enableFallbackPanels, "enableFallbackPanels", true);
            Scribe_Values.Look(ref showMainButton, "showMainButton", true);
            Scribe_Values.Look(ref activeThemeId, "activeThemeId", "rimworld");
        }
    }

    /// <summary>
    /// Omniscreen Mod 主入口：管理目录定位与游戏内快捷打开面板的 Mod Settings 页。
    /// </summary>
    public sealed class OmniscreenMod : Mod
    {
        public static ModContentPack ModContent { get; private set; }
        public static OmniscreenSettings Settings { get; private set; }

        private List<string> _cachedLanIps;

        public OmniscreenMod(ModContentPack content) : base(content)
        {
            ModContent = content;
            Settings = GetSettings<OmniscreenSettings>();
        }

        public override string SettingsCategory()
        {
            return "Omniscreen_SettingsCategory".Translate();
        }

        public override void DoSettingsWindowContents(Rect inRect)
        {
            var listing = new Listing_Standard();
            listing.Begin(inRect);

            int port = GetRimApiPort();
            string serverIp = RIMAPI_Mod.Settings?.serverIP ?? "localhost";
            bool isRunning = RIMAPI_GameComponent.IsServerRunning();
            string statusText = isRunning
                ? "Omniscreen_StatusRunning".Translate().ToString()
                : "Omniscreen_StatusStopped".Translate().ToString();

            List<PanelInfo> effectivePanels = PanelRegistry.GetPanels();
            listing.Label("Omniscreen_StatusSummary".Translate(
                statusText,
                serverIp,
                port,
                effectivePanels.Count,
                PanelRegistry.ExplicitCount));
            listing.Label($"Themes: {ThemeRegistry.GetThemes().Count}  |  Active: {ThemeRegistry.GetActiveThemeId()}  |  Bus clients: {EventBus.ClientCount}");

            if (listing.ButtonText("Omniscreen_RestartServerBtn".Translate()))
            {
                RIMAPI_GameComponent.RestartServer();
            }

            if (Settings != null)
            {
                listing.CheckboxLabeled("Omniscreen_ShowMainButtonLabel".Translate(), ref Settings.showMainButton);
                listing.CheckboxLabeled("Omniscreen_FallbackToggleLabel".Translate(), ref Settings.enableFallbackPanels);
            }

            listing.GapLine();

            // 1. 本机入口
            string localUrl = GetLocalWorkspaceUrl();
            listing.Label("Omniscreen_LocalUrlTitle".Translate());
            listing.TextEntry(localUrl);
            if (listing.ButtonText("Omniscreen_OpenLocalBtn".Translate()))
            {
                OpenUrlInBrowser(localUrl);
            }

            listing.Gap(10f);

            // 2. 局域网入口
            if (_cachedLanIps == null)
            {
                _cachedLanIps = GetLocalIPv4Addresses();
            }

            listing.Label("Omniscreen_LanUrlsTitle".Translate());
            if (_cachedLanIps.Count == 0)
            {
                listing.Label("Omniscreen_NoLanIp".Translate());
            }
            else
            {
                foreach (string ip in _cachedLanIps)
                {
                    string lanUrl = $"http://{ip}:{port}/api/v1/omniscreen/ui";
                    listing.TextEntry(lanUrl);
                    if (listing.ButtonText("Omniscreen_OpenLanBtn".Translate(ip)))
                    {
                        OpenUrlInBrowser(lanUrl);
                    }
                }
            }

            if (listing.ButtonText("Omniscreen_RefreshIpBtn".Translate()))
            {
                _cachedLanIps = GetLocalIPv4Addresses();
            }

            listing.Gap(10f);
            listing.GapLine();

            // 3. 已生效面板预览
            listing.Label("Omniscreen_RegisteredPanelsTitle".Translate());
            if (effectivePanels.Count == 0)
            {
                listing.Label("Omniscreen_NoPanels".Translate());
            }
            else
            {
                foreach (PanelInfo p in effectivePanels)
                {
                    listing.Label($"  • [{p.id}] {p.title}  ->  {p.url}");
                }
            }

            listing.End();
            base.DoSettingsWindowContents(inRect);
        }

        public static string ResolveModRootDir()
        {
            if (ModContent != null && !string.IsNullOrEmpty(ModContent.RootDir))
            {
                return ModContent.RootDir;
            }

            try
            {
                var runningMods = LoadedModManager.RunningModsListForReading;
                if (runningMods != null)
                {
                    foreach (ModContentPack pack in runningMods)
                    {
                        if (pack != null && string.Equals(pack.PackageIdPlayerFacing, "Longifolene.Omniscreen", StringComparison.OrdinalIgnoreCase))
                        {
                            return pack.RootDir;
                        }
                    }
                }
            }
            catch
            {
            }

            try
            {
                string asmLocation = typeof(OmniscreenMod).Assembly.Location;
                if (!string.IsNullOrEmpty(asmLocation))
                {
                    string asmDir = Path.GetDirectoryName(asmLocation);
                    if (!string.IsNullOrEmpty(asmDir))
                    {
                        return Path.GetFullPath(Path.Combine(asmDir, ".."));
                    }
                }
            }
            catch
            {
            }

            return null;
        }

        public static string ResolveWebUiDir()
        {
            string root = ResolveModRootDir();
            return string.IsNullOrEmpty(root) ? null : Path.Combine(root, "WebUI");
        }

        public static int GetRimApiPort()
        {
            const int defaultPort = 8765;
            try
            {
                if (RIMAPI_Mod.Settings != null && RIMAPI_Mod.Settings.serverPort > 0)
                {
                    return RIMAPI_Mod.Settings.serverPort;
                }

                Type settingsType = typeof(ApiServer).Assembly.GetTypes()
                    .FirstOrDefault(t => t.Name.IndexOf("Settings", StringComparison.OrdinalIgnoreCase) >= 0);
                if (settingsType != null && RIMAPI_Mod.Settings != null)
                {
                    var flags = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static;
                    foreach (string name in new[] { "serverPort", "Port", "port" })
                    {
                        FieldInfo f = settingsType.GetField(name, flags);
                        if (f != null && f.FieldType == typeof(int))
                        {
                            int val = (int)f.GetValue(f.IsStatic ? null : RIMAPI_Mod.Settings);
                            if (val > 0)
                                return val;
                        }
                    }
                }
            }
            catch
            {
            }

            return defaultPort;
        }

        private static List<string> GetLocalIPv4Addresses()
        {
            var result = new List<string>();
            try
            {
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up ||
                        ni.NetworkInterfaceType == NetworkInterfaceType.Loopback)
                    {
                        continue;
                    }

                    foreach (UnicastIPAddressInformation ipInfo in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (ipInfo.Address.AddressFamily == AddressFamily.InterNetwork &&
                            !IPAddress.IsLoopback(ipInfo.Address))
                        {
                            string ipStr = ipInfo.Address.ToString();
                            if (!ipStr.StartsWith("169.254.") && !result.Contains(ipStr))
                            {
                                result.Add(ipStr);
                            }
                        }
                    }
                }
            }
            catch
            {
            }

            return result;
        }

        public static string GetLocalWorkspaceUrl()
        {
            int port = GetRimApiPort();
            return $"http://localhost:{port}/api/v1/omniscreen/ui";
        }

        public static void OpenLocalWorkspaceInBrowser()
        {
            OpenUrlInBrowser(GetLocalWorkspaceUrl());
        }

        public static void OpenUrlInBrowser(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = url,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 无法打开浏览器: {ex.Message}");
            }
        }
    }
}
