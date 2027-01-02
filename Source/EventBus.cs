// AI 辅助生成
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using RIMAPI.Core;
using RIMAPI.Http;

namespace Omniscreen
{
    /// <summary>
    /// 缓存的最新二进制帧数据（如监控画面截图、图表 PNG）。
    /// </summary>
    public sealed class BinaryFrameEntry
    {
        public string topic { get; set; }
        public long seq { get; set; }
        public string mimeType { get; set; }
        public byte[] data { get; set; }
        public DateTime timestampUtc { get; set; }
    }

    /// <summary>
    /// OmniScreen 统一 SSE 实时事件总线：
    /// - 遵循 RIMAPI.Core.SseService 串行写队列与断线等待模式
    /// - 支持 ?topics=a,b 订阅过滤与 * 全量订阅
    /// - 支持 Publish(topic, payload) 与 PublishBinaryFrame(topic, mimeType, data)
    /// </summary>
    public static class EventBus
    {
        private const string RimApiEventType = "omniscreen_bus";
        private const double HeartbeatIntervalSeconds = 4.0;

        private sealed class BusMessage
        {
            public string topic;
            public string ssePayloadBytesSource;
        }

        private sealed class BusClient
        {
            private readonly object _sendLock = new object();
            private Task _sendTail = Task.CompletedTask;
            private readonly TaskCompletionSource<bool> _disconnectTcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            private readonly HashSet<string> _topicFilter;

            public RimApiResponse Response { get; }
            public bool IsConnected { get; private set; }

            public BusClient(RimApiResponse response, HashSet<string> topicFilter)
            {
                Response = response;
                _topicFilter = topicFilter;
                IsConnected = true;
            }

            public bool AcceptsTopic(string topic)
            {
                if (_topicFilter == null || _topicFilter.Count == 0)
                    return true;

                if (string.IsNullOrEmpty(topic))
                    return false;

                return _topicFilter.Contains(topic);
            }

            public Task WaitForDisconnect()
            {
                return _disconnectTcs.Task;
            }

            public void SignalDisconnect()
            {
                IsConnected = false;
                _disconnectTcs.TrySetResult(true);
            }

            public void EnqueueWrite(byte[] buffer)
            {
                if (!IsConnected || buffer == null || buffer.Length == 0)
                    return;

                lock (_sendLock)
                {
                    _sendTail = _sendTail
                        .ContinueWith(delegate { return WriteAsync(buffer); }, TaskScheduler.Default)
                        .Unwrap();
                }
            }

            private async Task WriteAsync(byte[] buffer)
            {
                if (!IsConnected)
                    return;

                try
                {
                    await Response.WriteChunkAsync(buffer).ConfigureAwait(false);
                }
                catch
                {
                    SignalDisconnect();
                }
            }
        }

        private static readonly JsonSerializerOptions JsonOptions = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            DictionaryKeyPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
        };

        private static readonly object ClientsLock = new object();
        private static readonly List<BusClient> Clients = new List<BusClient>();
        private static readonly ConcurrentQueue<BusMessage> OutgoingQueue = new ConcurrentQueue<BusMessage>();
        private static readonly ConcurrentDictionary<string, BinaryFrameEntry> LatestFrames = new ConcurrentDictionary<string, BinaryFrameEntry>(StringComparer.OrdinalIgnoreCase);

        private static long _frameSeq;
        private static DateTime _lastHeartbeatUtc = DateTime.UtcNow;
        private static IEventRegistry _eventRegistry;

        /// <summary>
        /// 当前已连接的 SSE 客户端数量。
        /// </summary>
        public static int ClientCount
        {
            get
            {
                lock (ClientsLock)
                {
                    return Clients.Count;
                }
            }
        }

        /// <summary>
        /// 绑定 RIMAPI 事件注册表（幂等安全，可传 null）。
        /// </summary>
        public static void AttachEventRegistry(IEventRegistry registry)
        {
            if (registry == null)
                return;

            _eventRegistry = registry;
            try
            {
                if (!registry.IsEventTypeRegistered(RimApiEventType))
                {
                    registry.RegisterEventType(RimApiEventType);
                }
            }
            catch
            {
            }
        }

        /// <summary>
        /// 向 OmniScreen 事件总线发布 JSON 事件。
        /// </summary>
        public static void Publish(string topic, object payload)
        {
            if (string.IsNullOrWhiteSpace(topic))
                return;

            string cleanTopic = topic.Trim();
            long ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var envelope = new
            {
                topic = cleanTopic,
                ts = ts,
                payload = payload
            };

            string json;
            try
            {
                json = JsonSerializer.Serialize(envelope, JsonOptions);
            }
            catch
            {
                return;
            }

            OutgoingQueue.Enqueue(new BusMessage
            {
                topic = cleanTopic,
                ssePayloadBytesSource = json
            });

            if (_eventRegistry != null)
            {
                try
                {
                    _eventRegistry.PublishEvent(RimApiEventType, envelope);
                }
                catch
                {
                }
            }
        }

        /// <summary>
        /// 发布二进制帧（仅保留每个 topic 最新帧），并通过 SSE 广播轻量级元数据引用。
        /// </summary>
        public static void PublishBinaryFrame(string topic, string mimeType, byte[] data)
        {
            if (string.IsNullOrWhiteSpace(topic) || data == null)
                return;

            string cleanTopic = topic.Trim();
            string cleanMime = string.IsNullOrWhiteSpace(mimeType) ? "application/octet-stream" : mimeType.Trim();
            long seq = Interlocked.Increment(ref _frameSeq);

            LatestFrames[cleanTopic] = new BinaryFrameEntry
            {
                topic = cleanTopic,
                seq = seq,
                mimeType = cleanMime,
                data = data,
                timestampUtc = DateTime.UtcNow
            };

            Publish(cleanTopic, new
            {
                topic = cleanTopic,
                seq = seq,
                mimeType = cleanMime,
                bytes = data.Length,
                url = "/api/v1/omniscreen/frame?topic=" + Uri.EscapeDataString(cleanTopic) + "&seq=" + seq
            });
        }

        /// <summary>
        /// 获取指定 topic 最新缓存的二进制帧。
        /// </summary>
        public static bool TryGetLatestBinaryFrame(string topic, out BinaryFrameEntry frame)
        {
            frame = null;
            if (string.IsNullOrWhiteSpace(topic))
                return false;

            return LatestFrames.TryGetValue(topic.Trim(), out frame);
        }

        /// <summary>
        /// 处理 GET /api/v1/omniscreen/stream 与 GET /api/v1/omniscreen/bus 长连接。
        /// </summary>
        public static async Task HandleStreamConnectionAsync(RimApiContext context)
        {
            RimApiResponse response = context.Response;
            HashSet<string> topicFilter = ParseTopicFilter(context.Request?.QueryString?["topics"]);
            var client = new BusClient(response, topicFilter);

            try
            {
                response.StatusCode = 200;
                response.ContentType = "text/event-stream; charset=utf-8";
                response.Headers.Set("Cache-Control", "no-cache");
                response.SendChunked = true;

                lock (ClientsLock)
                {
                    Clients.Add(client);
                }

                string connectedJson = JsonSerializer.Serialize(new
                {
                    version = "1.5.0",
                    activeTheme = ThemeRegistry.GetActiveThemeId(),
                    programState = MainThreadDispatcher.GetProgramState(),
                    tick = MainThreadDispatcher.GetTick(),
                    saveKey = MainThreadDispatcher.GetSaveKey(),
                    timestamp = DateTime.UtcNow.ToString("O")
                }, JsonOptions);

                SendRawEvent(client, "connected", connectedJson);
                await client.WaitForDisconnect().ConfigureAwait(false);
            }
            catch (IOException)
            {
            }
            catch
            {
            }
            finally
            {
                RemoveClient(client);
            }
        }

        /// <summary>
        /// 由 OmniScreenRunner.Update() 每帧调用：冲刷待发送事件并每 4 秒发送一次 heartbeat。
        /// </summary>
        public static void PumpTick()
        {
            FlushOutgoingMessages();
            SendHeartbeatIfDue();
        }

        private static void FlushOutgoingMessages()
        {
            if (OutgoingQueue.IsEmpty)
                return;

            List<BusClient> snapshot = SnapshotClients();
            if (snapshot.Count == 0)
            {
                while (OutgoingQueue.TryDequeue(out _))
                {
                }
                return;
            }

            while (OutgoingQueue.TryDequeue(out BusMessage msg))
            {
                byte[] frameBytes = FormatSseEventBytes("message", msg.ssePayloadBytesSource);
                for (int i = 0; i < snapshot.Count; i++)
                {
                    BusClient client = snapshot[i];
                    if (!client.IsConnected)
                    {
                        client.SignalDisconnect();
                        continue;
                    }

                    if (client.AcceptsTopic(msg.topic))
                    {
                        client.EnqueueWrite(frameBytes);
                    }
                }
            }
        }

        private static void SendHeartbeatIfDue()
        {
            DateTime now = DateTime.UtcNow;
            if ((now - _lastHeartbeatUtc).TotalSeconds < HeartbeatIntervalSeconds)
                return;

            _lastHeartbeatUtc = now;

            List<BusClient> snapshot = SnapshotClients();
            if (snapshot.Count == 0)
                return;

            string heartbeatJson = JsonSerializer.Serialize(new
            {
                tick = MainThreadDispatcher.GetTick(),
                programState = MainThreadDispatcher.GetProgramState(),
                saveKey = MainThreadDispatcher.GetSaveKey(),
                activeTheme = ThemeRegistry.GetActiveThemeId(),
                timestamp = now.ToString("O")
            }, JsonOptions);

            byte[] frameBytes = FormatSseEventBytes("heartbeat", heartbeatJson);
            for (int i = 0; i < snapshot.Count; i++)
            {
                BusClient client = snapshot[i];
                if (!client.IsConnected)
                {
                    client.SignalDisconnect();
                    continue;
                }

                client.EnqueueWrite(frameBytes);
            }
        }

        private static List<BusClient> SnapshotClients()
        {
            lock (ClientsLock)
            {
                return Clients.Count == 0 ? new List<BusClient>(0) : new List<BusClient>(Clients);
            }
        }

        private static void RemoveClient(BusClient client)
        {
            if (client == null)
                return;

            lock (ClientsLock)
            {
                Clients.Remove(client);
            }

            client.SignalDisconnect();
            try
            {
                client.Response.Close();
            }
            catch
            {
            }
        }

        private static void SendRawEvent(BusClient client, string eventName, string jsonData)
        {
            if (client == null || !client.IsConnected)
                return;

            byte[] bytes = FormatSseEventBytes(eventName, jsonData);
            client.EnqueueWrite(bytes);
        }

        private static byte[] FormatSseEventBytes(string eventName, string jsonData)
        {
            return Encoding.UTF8.GetBytes($"event: {eventName}\ndata: {jsonData}\n\n");
        }

        private static HashSet<string> ParseTopicFilter(string rawTopics)
        {
            if (string.IsNullOrWhiteSpace(rawTopics))
                return null;

            string[] parts = rawTopics.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0)
                return null;

            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < parts.Length; i++)
            {
                string topic = parts[i].Trim();
                if (topic == "*")
                    return null;

                if (topic.Length > 0)
                    set.Add(topic);
            }

            return set.Count == 0 ? null : set;
        }
    }
}
