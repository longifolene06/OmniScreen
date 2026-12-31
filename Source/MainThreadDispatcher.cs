// AI 辅助生成
using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using Verse;

namespace Omniscreen
{
    /// <summary>
    /// 启动期静态入口：捕获主线程 ID，挂载常驻 Runner 对象，并在加载完成后触发声明式扫描与实机 UI 采样。
    /// </summary>
    [StaticConstructorOnStartup]
    public static class OmniScreenStartup
    {
        private static GameObject _runnerObject;

        static OmniScreenStartup()
        {
            MainThreadDispatcher.Initialize();
            EnsureRunnerObject();

            try
            {
                LongEventHandler.ExecuteWhenFinished(delegate
                {
                    DeclarativeScanner.ScanAllRunningMods();
                    InGameThemeSampler.SampleAndRegisterSafe();
                    I18nRegistry.RefreshSnapshots();
                });
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 调度启动后初始化任务失败: {ex.Message}");
            }
        }

        private static void EnsureRunnerObject()
        {
            try
            {
                if (_runnerObject != null)
                    return;

                var go = new GameObject("OmniScreen_MainThreadRunner");
                go.hideFlags = HideFlags.HideAndDontSave;
                UnityEngine.Object.DontDestroyOnLoad(go);
                go.AddComponent<OmniScreenRunner>();
                _runnerObject = go;
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 挂载主线程 Runner 失败（将在需要时降级）: {ex.Message}");
            }
        }
    }

    /// <summary>
    /// 附着于隐藏 GameObject 的轻量 MonoBehaviour，每帧驱动主线程任务队列与 SSE 事件总线心跳。
    /// </summary>
    public sealed class OmniScreenRunner : MonoBehaviour
    {
        public void Update()
        {
            MainThreadDispatcher.PumpFrame();
            EventBus.PumpTick();
        }
    }

    /// <summary>
    /// 线程安全的主线程调度器与轻量级游戏状态只读查询助手。
    /// </summary>
    public static class MainThreadDispatcher
    {
        private const int MaxActionsPerFrame = 16;

        private static int _mainThreadId;
        private static readonly ConcurrentQueue<Action> Queue = new ConcurrentQueue<Action>();

        /// <summary>
        /// 当前调用线程是否为 Unity/Waylith 主线程。
        /// </summary>
        public static bool IsMainThread
        {
            get
            {
                return _mainThreadId != 0 && Thread.CurrentThread.ManagedThreadId == _mainThreadId;
            }
        }

        public static void Initialize()
        {
            if (_mainThreadId == 0)
            {
                _mainThreadId = Thread.CurrentThread.ManagedThreadId;
            }
        }

        /// <summary>
        /// 每帧最多消费 16 个主线程回调，单个回调异常不影响队列其他项。
        /// </summary>
        public static void PumpFrame()
        {
            int processed = 0;
            while (processed < MaxActionsPerFrame && Queue.TryDequeue(out Action action))
            {
                processed++;
                if (action == null)
                    continue;

                try
                {
                    action();
                }
                catch (Exception ex)
                {
                    Log.Warning($"[OmniScreen] 主线程调度任务异常: {ex.Message}");
                }
            }
        }

        /// <summary>
        /// 在主线程执行指定委托并异步返回结果；若当前已在主线程则立即同步执行。
        /// </summary>
        public static async Task<T> EnqueueAsync<T>(Func<T> work, int timeoutMs = 5000)
        {
            if (work == null)
                throw new ArgumentNullException(nameof(work));

            if (IsMainThread)
            {
                try
                {
                    return work();
                }
                catch (Exception ex)
                {
                    return await Task.FromException<T>(ex).ConfigureAwait(false);
                }
            }

            if (timeoutMs <= 0)
                timeoutMs = 5000;

            var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
            Queue.Enqueue(delegate
            {
                if (tcs.Task.IsCompleted)
                    return;

                try
                {
                    tcs.TrySetResult(work());
                }
                catch (Exception ex)
                {
                    tcs.TrySetException(ex);
                }
            });

            Task delayTask = Task.Delay(timeoutMs);
            Task completed = await Task.WhenAny(tcs.Task, delayTask).ConfigureAwait(false);
            if (completed != tcs.Task)
            {
                tcs.TrySetCanceled();
                throw new TimeoutException($"OmniScreen main-thread dispatch timed out after {timeoutMs}ms.");
            }

            return await tcs.Task.ConfigureAwait(false);
        }

        /// <summary>
        /// 安全获取当前 RimWorld ProgramState 字符串（主菜单与无存档时均可安全调用）。
        /// </summary>
        public static string GetProgramState()
        {
            try
            {
                return Current.ProgramState.ToString();
            }
            catch
            {
                return "Unknown";
            }
        }

        /// <summary>
        /// 安全获取当前游戏 Tick（主菜单返回 0）。
        /// </summary>
        public static int GetTick()
        {
            try
            {
                if (Current.Game != null && Find.TickManager != null)
                {
                    return Find.TickManager.TicksGame;
                }
            }
            catch
            {
            }

            return 0;
        }

        /// <summary>
        /// 安全获取当前存档的轻量级识别键（主菜单返回空字符串）。
        /// </summary>
        public static string GetSaveKey()
        {
            try
            {
                if (Current.ProgramState != ProgramState.Playing || Current.Game == null)
                    return string.Empty;

                if (Current.Game.Info != null && !string.IsNullOrEmpty(Current.Game.Info.permadeathModeUniqueName))
                {
                    return Current.Game.Info.permadeathModeUniqueName;
                }

                if (Find.World != null && Find.World.info != null)
                {
                    string worldName = Find.World.info.name ?? string.Empty;
                    string seed = Find.World.info.seedString ?? string.Empty;
                    int persistent = Find.World.info.persistentRandomValue;
                    return $"{worldName}:{seed}:{persistent}";
                }
            }
            catch
            {
            }

            return string.Empty;
        }
    }
}
