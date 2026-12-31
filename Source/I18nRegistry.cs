// AI 辅助生成
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Verse;

namespace Omniscreen
{
    public sealed class I18nPayload
    {
        public string Language { get; set; }
        public string LangCode { get; set; }
        public string Prefix { get; set; }
        public Dictionary<string, string> Strings { get; set; }
    }

    /// <summary>
    /// RimWorld 原生 Keyed 本地化只读注册表与线程安全快照缓存：
    /// - 主线程启动完成与 rescan 时安全快照 activeLanguage / defaultLanguage 的 keyedReplacements；
    /// - HTTP 线程查询指定 prefix 与可选 lang 时，绝不写回或调用 LoadedLanguage.LoadData() 破坏游戏内部字典；
    /// - 若请求的非激活语言尚未加载到内存，仅只读解析已启用 Mod 的 Keyed/*.xml 并缓存；
    /// - 缺失键自动回退至 LanguageDatabase.defaultLanguage（English）。
    /// </summary>
    public static class I18nRegistry
    {
        public const string DefaultPrefix = "OmniUI_";
        private const string FallbackLanguageFolder = "English";
        private const string PlaceholderText = "TODO";

        private static readonly Regex ValidPrefixRegex = new Regex("^[A-Za-z0-9_.-]{1,64}$", RegexOptions.Compiled);

        private static readonly JsonSerializerOptions InlineScriptJsonOptions = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            DictionaryKeyPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
        };

        private static readonly Dictionary<string, string> FolderToBcp47 = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "English", "en" },
            { "ChineseSimplified", "zh-CN" },
            { "ChineseTraditional", "zh-TW" },
            { "Japanese", "ja" },
            { "Korean", "ko" },
            { "Russian", "ru" },
            { "French", "fr" },
            { "German", "de" },
            { "Spanish", "es" },
            { "SpanishLatin", "es-419" },
            { "Portuguese", "pt" },
            { "PortugueseBrazilian", "pt-BR" },
            { "Italian", "it" },
            { "Polish", "pl" },
            { "Turkish", "tr" },
            { "Ukrainian", "uk" },
            { "Dutch", "nl" },
            { "Czech", "cs" },
            { "Danish", "da" },
            { "Estonian", "et" },
            { "Finnish", "fi" },
            { "Hungarian", "hu" },
            { "Norwegian", "nb" },
            { "Romanian", "ro" },
            { "Slovak", "sk" },
            { "Swedish", "sv" },
            { "Arabic", "ar" },
            { "Catalan", "ca" },
            { "Greek", "el" },
            { "Vietnamese", "vi" },
            { "Thai", "th" },
            { "Indonesian", "id" }
        };

        private static readonly Dictionary<string, string> LangAliasToFolder = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "en", "English" },
            { "en-us", "English" },
            { "en-gb", "English" },
            { "zh", "ChineseSimplified" },
            { "zh-cn", "ChineseSimplified" },
            { "zh-hans", "ChineseSimplified" },
            { "zh-sg", "ChineseSimplified" },
            { "zh-tw", "ChineseTraditional" },
            { "zh-hk", "ChineseTraditional" },
            { "zh-mo", "ChineseTraditional" },
            { "zh-hant", "ChineseTraditional" },
            { "ja", "Japanese" },
            { "ja-jp", "Japanese" },
            { "ko", "Korean" },
            { "ko-kr", "Korean" },
            { "ru", "Russian" },
            { "ru-ru", "Russian" },
            { "fr", "French" },
            { "fr-fr", "French" },
            { "fr-ca", "French" },
            { "de", "German" },
            { "de-de", "German" },
            { "es", "Spanish" },
            { "es-es", "Spanish" },
            { "es-419", "SpanishLatin" },
            { "es-mx", "SpanishLatin" },
            { "es-la", "SpanishLatin" },
            { "pt", "Portuguese" },
            { "pt-pt", "Portuguese" },
            { "pt-br", "PortugueseBrazilian" },
            { "it", "Italian" },
            { "it-it", "Italian" },
            { "pl", "Polish" },
            { "pl-pl", "Polish" },
            { "tr", "Turkish" },
            { "tr-tr", "Turkish" },
            { "uk", "Ukrainian" },
            { "uk-ua", "Ukrainian" },
            { "nl", "Dutch" },
            { "nl-nl", "Dutch" },
            { "cs", "Czech" },
            { "cs-cz", "Czech" },
            { "da", "Danish" },
            { "da-dk", "Danish" },
            { "et", "Estonian" },
            { "fi", "Finnish" },
            { "hu", "Hungarian" },
            { "nb", "Norwegian" },
            { "no", "Norwegian" },
            { "nb-no", "Norwegian" },
            { "ro", "Romanian" },
            { "sk", "Slovak" },
            { "sv", "Swedish" },
            { "sv-se", "Swedish" },
            { "ar", "Arabic" },
            { "ca", "Catalan" },
            { "el", "Greek" },
            { "vi", "Vietnamese" },
            { "th", "Thai" },
            { "id", "Indonesian" }
        };

        private static readonly object SyncLock = new object();
        private static readonly Dictionary<string, IReadOnlyDictionary<string, string>> Snapshots =
            new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.OrdinalIgnoreCase);
        private static string _lastActiveFolderName;

        public static bool IsValidPrefix(string prefix)
        {
            return !string.IsNullOrEmpty(prefix) && ValidPrefixRegex.IsMatch(prefix);
        }

        public static string MapFolderToLangCode(string folderName)
        {
            if (string.IsNullOrWhiteSpace(folderName))
                return "en";

            string trimmed = folderName.Trim();
            if (FolderToBcp47.TryGetValue(trimmed, out string code))
                return code;

            // RimWorld 非英文语言目录名通常带括号原生名，如 "ChineseSimplified (简体中文)"
            int parenIdx = trimmed.IndexOf('(');
            if (parenIdx > 0)
            {
                string baseName = trimmed.Substring(0, parenIdx).Trim();
                if (FolderToBcp47.TryGetValue(baseName, out string baseCode))
                    return baseCode;
            }

            return trimmed;
        }

        /// <summary>
        /// 清空并重建当前激活语言与默认语言的 Keyed 快照（推荐在主线程启动完成与 rescan 时调用）。
        /// </summary>
        public static void RefreshSnapshots()
        {
            LoadedLanguage active = null;
            LoadedLanguage fallback = null;
            try
            {
                active = LanguageDatabase.activeLanguage;
                fallback = LanguageDatabase.defaultLanguage;
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取 LanguageDatabase 状态失败: {ex.Message}");
            }

            IReadOnlyDictionary<string, string> fallbackSnap = fallback != null ? BuildSnapshot(fallback) : null;
            IReadOnlyDictionary<string, string> activeSnap = null;
            if (active != null)
            {
                if (fallback != null && string.Equals(active.folderName, fallback.folderName, StringComparison.OrdinalIgnoreCase))
                {
                    activeSnap = fallbackSnap;
                }
                else
                {
                    activeSnap = BuildSnapshot(active);
                }
            }

            lock (SyncLock)
            {
                Snapshots.Clear();
                if (fallback != null && !string.IsNullOrWhiteSpace(fallback.folderName) && fallbackSnap != null)
                {
                    Snapshots[fallback.folderName] = fallbackSnap;
                }
                if (active != null && !string.IsNullOrWhiteSpace(active.folderName) && activeSnap != null)
                {
                    Snapshots[active.folderName] = activeSnap;
                }
                _lastActiveFolderName = active?.folderName;
            }
        }

        /// <summary>
        /// 按指定前缀与可选语言参数获取本地化词典（缺失键自动回退至 defaultLanguage）。
        /// </summary>
        public static I18nPayload GetTranslations(string prefix, string requestedLang = null)
        {
            string effectivePrefix = string.IsNullOrEmpty(prefix) ? DefaultPrefix : prefix;
            LoadedLanguage active = LanguageDatabase.activeLanguage;
            LoadedLanguage defaultLang = LanguageDatabase.defaultLanguage;

            // 若游戏在运行期切换了激活语言，自动失效旧缓存
            string currentActiveFolder = active?.folderName;
            lock (SyncLock)
            {
                if (!string.Equals(_lastActiveFolderName, currentActiveFolder, StringComparison.OrdinalIgnoreCase))
                {
                    Snapshots.Clear();
                    _lastActiveFolderName = currentActiveFolder;
                }
            }

            LoadedLanguage targetLang = ResolveTargetLanguage(requestedLang, active, defaultLang);
            string targetFolder = !string.IsNullOrWhiteSpace(targetLang?.folderName)
                ? targetLang.folderName
                : (!string.IsNullOrWhiteSpace(defaultLang?.folderName) ? defaultLang.folderName : FallbackLanguageFolder);

            IReadOnlyDictionary<string, string> defaultDict = defaultLang != null ? GetOrCreateSnapshot(defaultLang) : null;
            IReadOnlyDictionary<string, string> targetDict = targetLang != null ? GetOrCreateSnapshot(targetLang) : null;

            var merged = new Dictionary<string, string>(StringComparer.Ordinal);
            if (defaultDict != null)
            {
                CopyMatchingEntries(defaultDict, effectivePrefix, merged);
            }

            if (targetDict != null && !ReferenceEquals(targetDict, defaultDict))
            {
                CopyMatchingEntries(targetDict, effectivePrefix, merged);
            }

            return new I18nPayload
            {
                Language = targetFolder,
                LangCode = MapFolderToLangCode(targetFolder),
                Prefix = effectivePrefix,
                Strings = merged
            };
        }

        /// <summary>
        /// 将 I18nPayload 序列化为可安全内联到 HTML &lt;script&gt; 标签中的 JSON 字符串（防 &lt;/script&gt; 与行分隔符注入）。
        /// </summary>
        public static string SerializeForInlineScript(I18nPayload payload)
        {
            string json = JsonSerializer.Serialize(payload, InlineScriptJsonOptions);
            return json
                .Replace("</", "<\\/")
                .Replace("\u2028", "\\u2028")
                .Replace("\u2029", "\\u2029");
        }

        private static LoadedLanguage ResolveTargetLanguage(string requestedLang, LoadedLanguage active, LoadedLanguage defaultLang)
        {
            if (string.IsNullOrWhiteSpace(requestedLang))
                return active ?? defaultLang;

            string normalized = requestedLang.Trim().Replace('_', '-');
            List<LoadedLanguage> allLanguages = SnapshotAllLoadedLanguages();
            if (allLanguages.Count == 0)
                return active ?? defaultLang;

            // 1. 精确匹配目录名或旧目录名
            LoadedLanguage direct = FindByFolderName(allLanguages, normalized);
            if (direct != null)
                return direct;

            // 2. 匹配完整 BCP-47 / 简写别名（如 zh-TW、zh-CN、en、ja）
            if (LangAliasToFolder.TryGetValue(normalized, out string mappedFolder))
            {
                LoadedLanguage mapped = FindByFolderName(allLanguages, mappedFolder);
                if (mapped != null)
                    return mapped;
            }

            // 3. 匹配主语言子标签（如 fr-CH -> fr -> French）
            int dashIdx = normalized.IndexOf('-');
            if (dashIdx > 0)
            {
                string primarySubtag = normalized.Substring(0, dashIdx);
                if (LangAliasToFolder.TryGetValue(primarySubtag, out string baseFolder))
                {
                    LoadedLanguage mappedBase = FindByFolderName(allLanguages, baseFolder);
                    if (mappedBase != null)
                        return mappedBase;
                }
            }

            return active ?? defaultLang;
        }

        private static List<LoadedLanguage> SnapshotAllLoadedLanguages()
        {
            var list = new List<LoadedLanguage>();
            try
            {
                IEnumerable<LoadedLanguage> all = LanguageDatabase.AllLoadedLanguages;
                if (all != null)
                {
                    foreach (LoadedLanguage lang in all)
                    {
                        if (lang != null)
                            list.Add(lang);
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 遍历 LanguageDatabase.AllLoadedLanguages 失败: {ex.Message}");
            }

            return list;
        }

        private static LoadedLanguage FindByFolderName(List<LoadedLanguage> languages, string name)
        {
            for (int i = 0; i < languages.Count; i++)
            {
                LoadedLanguage lang = languages[i];
                if (lang == null)
                    continue;

                if (string.Equals(lang.folderName, name, StringComparison.OrdinalIgnoreCase) ||
                    (!string.IsNullOrEmpty(lang.LegacyFolderName) &&
                     string.Equals(lang.LegacyFolderName, name, StringComparison.OrdinalIgnoreCase)))
                {
                    return lang;
                }
            }

            return null;
        }

        private static IReadOnlyDictionary<string, string> GetOrCreateSnapshot(LoadedLanguage lang)
        {
            if (lang == null || string.IsNullOrWhiteSpace(lang.folderName))
                return null;

            lock (SyncLock)
            {
                if (Snapshots.TryGetValue(lang.folderName, out IReadOnlyDictionary<string, string> cached))
                    return cached;
            }

            IReadOnlyDictionary<string, string> built = BuildSnapshot(lang);
            lock (SyncLock)
            {
                Snapshots[lang.folderName] = built;
            }
            return built;
        }

        private static IReadOnlyDictionary<string, string> BuildSnapshot(LoadedLanguage lang)
        {
            var result = new Dictionary<string, string>(StringComparer.Ordinal);
            if (lang == null)
                return result;

            // 1. 若 RimWorld 已将该语言的 keyedReplacements 加载进内存（如 activeLanguage / defaultLanguage），直接只读快照
            try
            {
                Dictionary<string, LoadedLanguage.KeyedReplacement> source = lang.keyedReplacements;
                if (source != null && source.Count > 0)
                {
                    List<KeyValuePair<string, LoadedLanguage.KeyedReplacement>> entries = source.ToList();
                    for (int i = 0; i < entries.Count; i++)
                    {
                        KeyValuePair<string, LoadedLanguage.KeyedReplacement> kv = entries[i];
                        if (string.IsNullOrEmpty(kv.Key) || kv.Value == null || kv.Value.isPlaceholder || kv.Value.value == null)
                            continue;

                        result[kv.Key] = kv.Value.value;
                    }
                    return result;
                }
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 读取 {lang.folderName} 内存 keyedReplacements 失败，尝试只读 XML 回退: {ex.Message}");
            }

            // 2. 非激活语言尚未 LoadData() 时，只读扫描已启用 Mod 的 Keyed/*.xml（不触碰或修改 LoadedLanguage 内部状态）
            LoadKeyedXmlReadOnly(lang.folderName, lang.LegacyFolderName, result);
            return result;
        }

        private static void LoadKeyedXmlReadOnly(string folderName, string legacyFolderName, Dictionary<string, string> target)
        {
            if (string.IsNullOrWhiteSpace(folderName))
                return;

            List<ModContentPack> runningMods;
            try
            {
                runningMods = LoadedModManager.RunningMods?.ToList();
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 获取已启用 Mod 列表失败: {ex.Message}");
                return;
            }

            if (runningMods == null || runningMods.Count == 0)
                return;

            for (int m = 0; m < runningMods.Count; m++)
            {
                ModContentPack mod = runningMods[m];
                if (mod == null || mod.foldersToLoadDescendingOrder == null)
                    continue;

                var loadedRelFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (string rootDir in mod.foldersToLoadDescendingOrder)
                {
                    if (string.IsNullOrWhiteSpace(rootDir))
                        continue;

                    string langDir = Path.Combine(rootDir, "Languages", folderName);
                    if (!Directory.Exists(langDir) &&
                        !string.IsNullOrWhiteSpace(legacyFolderName) &&
                        !string.Equals(legacyFolderName, folderName, StringComparison.OrdinalIgnoreCase))
                    {
                        langDir = Path.Combine(rootDir, "Languages", legacyFolderName);
                    }

                    if (!Directory.Exists(langDir))
                        continue;

                    ReadKeyedDir(Path.Combine(langDir, "Keyed"), loadedRelFiles, target);
                    ReadKeyedDir(Path.Combine(langDir, "CodeLinked"), loadedRelFiles, target);
                }
            }
        }

        private static void ReadKeyedDir(string keyedDir, HashSet<string> loadedRelFiles, Dictionary<string, string> target)
        {
            if (!Directory.Exists(keyedDir))
                return;

            string[] files;
            try
            {
                files = Directory.GetFiles(keyedDir, "*.xml", SearchOption.AllDirectories);
                Array.Sort(files, StringComparer.OrdinalIgnoreCase);
            }
            catch (Exception ex)
            {
                Log.Warning($"[OmniScreen] 扫描 Keyed 目录失败 ({keyedDir}): {ex.Message}");
                return;
            }

            string normalizedRoot = keyedDir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
            for (int i = 0; i < files.Length; i++)
            {
                string filePath = files[i];
                string rel = filePath.StartsWith(normalizedRoot, StringComparison.OrdinalIgnoreCase)
                    ? filePath.Substring(normalizedRoot.Length)
                    : Path.GetFileName(filePath);

                if (!loadedRelFiles.Add(rel))
                    continue;

                try
                {
                    XDocument doc = XDocument.Load(filePath);
                    XElement root = doc.Root;
                    if (root == null)
                        continue;

                    foreach (XElement elem in root.Elements())
                    {
                        string key = elem.Name.LocalName;
                        if (string.IsNullOrEmpty(key))
                            continue;

                        string val = elem.Value;
                        if (val == null || string.Equals(val, PlaceholderText, StringComparison.Ordinal))
                            continue;

                        target[key] = val.Replace("\\n", "\n");
                    }
                }
                catch (Exception ex)
                {
                    Log.Warning($"[OmniScreen] 只读解析 Keyed XML 失败 ({filePath}): {ex.Message}");
                }
            }
        }

        private static void CopyMatchingEntries(
            IReadOnlyDictionary<string, string> source,
            string prefix,
            Dictionary<string, string> destination)
        {
            foreach (KeyValuePair<string, string> kv in source)
            {
                if (kv.Key == null || kv.Value == null)
                    continue;

                if (kv.Key.Length <= prefix.Length || !kv.Key.StartsWith(prefix, StringComparison.Ordinal))
                    continue;

                string strippedKey = kv.Key.Substring(prefix.Length);
                if (!string.IsNullOrEmpty(strippedKey))
                {
                    destination[strippedKey] = kv.Value;
                }
            }
        }
    }
}
