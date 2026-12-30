// AI 辅助生成
using System.Collections.Generic;
using RimWorld;
using UnityEngine;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// 底部主按钮栏（菜单键左侧）OmniScreen 快捷入口：
    /// 点击弹出浮动菜单，提供「打开本地网页」与「进入设置」两个选项。
    /// </summary>
    public sealed class MainButtonWorker_Omniscreen : MainButtonWorker
    {
        public override bool Visible => base.Visible && (OmniscreenMod.Settings == null || OmniscreenMod.Settings.showMainButton);

        public override void DoButton(Rect rect)
        {
            base.DoButton(rect);
            if (!Disabled && Mouse.IsOver(rect))
            {
                TooltipHandler.TipRegion(rect, "Omniscreen_MainBtn_Tooltip".Translate());
            }
        }

        public override void Activate()
        {
            var options = new List<FloatMenuOption>(2)
            {
                new FloatMenuOption(
                    "Omniscreen_MainBtn_OpenWebUI".Translate(),
                    OmniscreenMod.OpenLocalWorkspaceInBrowser
                ),
                new FloatMenuOption(
                    "Omniscreen_MainBtn_OpenSettings".Translate(),
                    OpenModSettingsDialog
                )
            };

            Find.WindowStack.Add(new FloatMenu(options));
        }

        private static void OpenModSettingsDialog()
        {
            OmniscreenMod mod = LoadedModManager.GetMod<OmniscreenMod>();
            if (mod != null)
            {
                Find.WindowStack.Add(new Dialog_ModSettings(mod));
            }
        }
    }
}
