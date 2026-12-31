// OmniScreen v1.3.2 — Drop-in Panel Bridge SDK
// Safe in <head> or <body>; zero dependencies, zero build tools, ES2018+.
// Usage: <script src="/api/v1/omniscreen/sdk/bridge.js"></script>
(function () {
  'use strict';

  if (window.OmniScreen && window.OmniScreen.version) {
    return;
  }

  var SDK_VERSION = '1.3.2';
  var DEFAULT_API_BASE = '/api/v1/omniscreen';
  var THEME_STORAGE_KEY = 'omniscreen_theme';
  var DEFAULT_THEME_ID = 'rimworld';
  var SDK_STYLE_ID = 'omniscreen-sdk-theme';
  var SHELL_STYLE_ID = 'omniscreen-injected-theme';
  var WORKER_NAME = 'OmniScreenSseHub';
  var DEFAULT_I18N_PREFIX = 'OmniUI_';
  var VALID_I18N_PREFIX_RE = /^[A-Za-z0-9_.-]{1,64}$/;

  var THEME_SCHEMES = {
    rimworld: 'dark',
    discord: 'dark',
    monolyn: 'dark',
    cyberpunk: 'dark',
    ratkin: 'light',
    milira: 'light',
    kurin: 'dark'
  };

  var VALID_VISIBILITY = {
    visible: true,
    minimized: true,
    hidden: true
  };

  var isEmbedded = (function () {
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  })();

  var apiBase = (function () {
    try {
      var script = document.currentScript;
      if (script && script.src) {
        var parsed = new URL(script.src, window.location.href);
        if (parsed.origin === window.location.origin) {
          var pathname = parsed.pathname || '';
          var sdkSuffix = '/sdk/bridge.js';
          var lower = pathname.toLowerCase();
          var sdkIdx = lower.lastIndexOf(sdkSuffix);
          if (sdkIdx > 0) {
            return pathname.slice(0, sdkIdx).replace(/\/+$/, '') || DEFAULT_API_BASE;
          }
          var marker = '/api/v1/omniscreen';
          var markerIdx = lower.indexOf(marker);
          if (markerIdx >= 0) {
            return pathname.slice(0, markerIdx + marker.length);
          }
        }
      }
    } catch (_) {}
    return DEFAULT_API_BASE;
  })();

  var workerUrl = apiBase + '/sdk/shared-worker.js';

  var currentTheme = {
    id: DEFAULT_THEME_ID,
    colorScheme: 'dark',
    tokens: null
  };
  var currentVisibility = {
    state: 'visible',
    hidden: false
  };
  var currentDockState = {
    docked: false,
    mode: 'standalone'
  };

  var hasExplicitQueryTheme = false;
  var hasReceivedLiveTheme = false;

  var themeListeners = new Set();
  var visibilityListeners = new Set();
  var dockListeners = new Set();
  var busListeners = new Map();
  var notifiedParentTopics = new Set();
  var standaloneBusSse = null;
  var i18nCache = new Map();
  var i18nInFlight = new Map();

  var sharedWorker = null;
  var sharedPort = null;
  var workerUnavailable = false;
  var workerVerified = false;
  var nextSubId = 0;
  var activeWorkerSubs = new Map();

  function onBodyReady(fn) {
    if (document.body) {
      fn();
      return;
    }
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  function onHeadReady(fn) {
    if (document.head || document.documentElement) {
      fn();
      return;
    }
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  function normalizeThemeId(themeId) {
    if (typeof themeId !== 'string') {
      return '';
    }
    return themeId.trim().toLowerCase();
  }

  function resolveColorScheme(themeId, explicitScheme) {
    if (explicitScheme === 'light' || explicitScheme === 'dark') {
      return explicitScheme;
    }
    return THEME_SCHEMES[themeId] || 'dark';
  }

  function resolveAbsoluteUrl(rawUrl) {
    try {
      return new URL(rawUrl, window.location.href).href;
    } catch (_) {
      return String(rawUrl || '');
    }
  }

  function snapshotTheme() {
    var tokensCopy = null;
    if (currentTheme.tokens && typeof currentTheme.tokens === 'object') {
      tokensCopy = {};
      var keys = Object.keys(currentTheme.tokens);
      for (var i = 0; i < keys.length; i++) {
        tokensCopy[keys[i]] = currentTheme.tokens[keys[i]];
      }
    }
    return {
      id: currentTheme.id,
      colorScheme: currentTheme.colorScheme,
      tokens: tokensCopy
    };
  }

  function buildSdkStyleText(themeId, tokens, extraCss, adapterCss) {
    var parts = [];
    if (tokens && typeof tokens === 'object') {
      var keys = Object.keys(tokens);
      var decls = [];
      for (var i = 0; i < keys.length; i++) {
        var rawKey = keys[i];
        var val = tokens[rawKey];
        if (typeof val !== 'string' && typeof val !== 'number') {
          continue;
        }
        var key = rawKey.indexOf('--') === 0 ? rawKey : '--' + rawKey;
        decls.push('  ' + key + ': ' + String(val) + ';');
      }
      if (decls.length > 0) {
        var safeId = String(themeId || '').replace(/["\\]/g, '');
        var selector = safeId
          ? ':root, [data-theme="' + safeId + '"]'
          : ':root';
        parts.push(selector + ' {\n' + decls.join('\n') + '\n}');
      }
    }
    if (typeof extraCss === 'string' && extraCss.trim()) {
      parts.push(extraCss);
    }
    if (typeof adapterCss === 'string' && adapterCss.trim()) {
      parts.push(adapterCss);
    }
    return parts.join('\n\n');
  }

  function syncInjectedStyle(themeId, tokens, extraCss, adapterCss) {
    onHeadReady(function () {
      var existingSdkStyle = document.getElementById(SDK_STYLE_ID);
      if (document.getElementById(SHELL_STYLE_ID)) {
        if (existingSdkStyle && existingSdkStyle.parentNode) {
          existingSdkStyle.parentNode.removeChild(existingSdkStyle);
        }
        return;
      }

      var hasPayload =
        (tokens && typeof tokens === 'object') ||
        (typeof extraCss === 'string' && extraCss.length > 0) ||
        (typeof adapterCss === 'string' && adapterCss.length > 0);
      if (!hasPayload) {
        return;
      }

      var cssText = buildSdkStyleText(themeId, tokens, extraCss, adapterCss);
      var styleEl = existingSdkStyle;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = SDK_STYLE_ID;
        var parent = document.head || document.documentElement;
        if (parent) {
          parent.appendChild(styleEl);
        }
      }
      styleEl.textContent = cssText;
    });
  }

  function notifyThemeListeners() {
    var snap = snapshotTheme();
    var list = Array.from(themeListeners);
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](snap);
      } catch (_) {}
    }
  }

  function applyThemeData(data, notify) {
    var id = normalizeThemeId(data.theme || data.id) || currentTheme.id || DEFAULT_THEME_ID;
    var scheme = resolveColorScheme(id, data.colorScheme);
    var tokens =
      data.tokens && typeof data.tokens === 'object' ? data.tokens : null;

    currentTheme.id = id;
    currentTheme.colorScheme = scheme;
    if (tokens !== null || Object.prototype.hasOwnProperty.call(data, 'tokens')) {
      currentTheme.tokens = tokens;
    }

    if (document.documentElement) {
      document.documentElement.setAttribute('data-theme', id);
      document.documentElement.setAttribute('data-color-scheme', scheme);
    }

    syncInjectedStyle(id, tokens, data.extraCss, data.adapterCss);
    scheduleAutoButtonSync();

    if (notify) {
      notifyThemeListeners();
    }
  }

  var autoBtnObserver = null;
  var autoBtnTimer = null;
  var autoBtnProbeEl = null;

  function parseCssRgb(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var m = raw.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4])
    };
  }

  function rgbNear(c1, c2) {
    if (!c1 || !c2 || c1.a < 0.5 || c2.a < 0.5) return false;
    return (
      Math.abs(c1.r - c2.r) <= 5 &&
      Math.abs(c1.g - c2.g) <= 5 &&
      Math.abs(c1.b - c2.b) <= 5
    );
  }

  function resolveCssColorVar(varExpr) {
    if (!document.body) return null;
    if (!autoBtnProbeEl) {
      autoBtnProbeEl = document.createElement('span');
      autoBtnProbeEl.style.display = 'none';
      autoBtnProbeEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(autoBtnProbeEl);
    }
    autoBtnProbeEl.style.backgroundColor = '';
    autoBtnProbeEl.style.backgroundColor = varExpr;
    return parseCssRgb(window.getComputedStyle(autoBtnProbeEl).backgroundColor);
  }

  function syncAutoButtonMarkers() {
    if (!document.body) return;
    var normalRgb = resolveCssColorVar('var(--btn-bg)');
    var primaryRgb = resolveCssColorVar('var(--btn-primary-bg)');
    if (!normalRgb && !primaryRgb) return;

    var sameNormalAndPrimary = Boolean(normalRgb && primaryRgb && rgbNear(normalRgb, primaryRgb));
    var nodes = document.body.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]');

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.hasAttribute('data-omni-btn')) continue;
      if (el.classList && (el.classList.contains('theme-card') || el.classList.contains('layout-card'))) continue;

      var prev = el.getAttribute('data-omni-btn-auto') || '';
      var isHovering = false;
      try {
        isHovering = el.matches(':hover');
      } catch (_) {}
      if (isHovering && prev) continue;

      if (prev) el.removeAttribute('data-omni-btn-auto');
      var bgRgb = parseCssRgb(window.getComputedStyle(el).backgroundColor);
      var next = '';

      if (bgRgb && bgRgb.a >= 0.5) {
        var looksPrimary = Boolean(
          (el.classList && (el.classList.contains('primary') || el.classList.contains('btn-primary') || el.classList.contains('active') || el.classList.contains('is-active'))) ||
          el.getAttribute('aria-pressed') === 'true' ||
          el.getAttribute('aria-selected') === 'true'
        );
        if (primaryRgb && rgbNear(bgRgb, primaryRgb) && (!sameNormalAndPrimary || looksPrimary)) {
          next = 'primary';
        } else if (normalRgb && rgbNear(bgRgb, normalRgb)) {
          next = 'normal';
        }
      }

      if (next) {
        el.setAttribute('data-omni-btn-auto', next);
      }
    }
  }

  function scheduleAutoButtonSync() {
    if (autoBtnTimer) return;
    autoBtnTimer = setTimeout(function () {
      autoBtnTimer = null;
      syncAutoButtonMarkers();
    }, 16);
  }

  function ensureAutoButtonObserver() {
    if (autoBtnObserver || typeof MutationObserver !== 'function') return;
    onBodyReady(function () {
      if (autoBtnObserver || !document.body) return;
      syncAutoButtonMarkers();
      autoBtnObserver = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.type === 'childList' && m.addedNodes && m.addedNodes.length > 0) {
            scheduleAutoButtonSync();
            return;
          }
          if (m.type === 'attributes' && m.attributeName !== 'data-omni-btn-auto') {
            scheduleAutoButtonSync();
            return;
          }
        }
      });
      autoBtnObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'aria-pressed', 'aria-selected']
      });
    });
  }

  function applyVisibilityData(state, hidden) {
    var normState = VALID_VISIBILITY[state]
      ? state
      : hidden
        ? 'hidden'
        : 'visible';
    var normHidden =
      typeof hidden === 'boolean' ? hidden : normState !== 'visible';

    currentVisibility.state = normState;
    currentVisibility.hidden = normHidden;

    if (document.documentElement) {
      document.documentElement.setAttribute('data-omni-visibility', normState);
    }

    var snap = { state: normState, hidden: normHidden };
    var list = Array.from(visibilityListeners);
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](snap);
      } catch (_) {}
    }
  }

  function dispatchBusEvent(topic, payload, ts) {
    if (typeof topic !== 'string' || !topic) {
      return;
    }
    var eventMeta = {
      topic: topic,
      payload: payload,
      ts: typeof ts === 'number' ? ts : Date.now()
    };

    var exactSet = busListeners.get(topic);
    if (exactSet) {
      var exactList = Array.from(exactSet);
      for (var i = 0; i < exactList.length; i++) {
        try {
          exactList[i](payload, eventMeta);
        } catch (_) {}
      }
    }

    if (topic !== '*') {
      var wildSet = busListeners.get('*');
      if (wildSet) {
        var wildList = Array.from(wildSet);
        for (var j = 0; j < wildList.length; j++) {
          try {
            wildList[j](payload, eventMeta);
          } catch (_) {}
        }
      }
    }
  }

  function initThemeAndEmbeddedClass() {
    if (isEmbedded) {
      onBodyReady(function () {
        if (document.body) {
          document.body.classList.add('embedded-mode');
        }
      });
    }

    var queryTheme = '';
    try {
      var q = new URLSearchParams(window.location.search).get('theme');
      queryTheme = normalizeThemeId(q);
    } catch (_) {}

    var storedTheme = '';
    if (!queryTheme) {
      try {
        storedTheme = normalizeThemeId(window.localStorage.getItem(THEME_STORAGE_KEY));
      } catch (_) {}
    }

    var existingAttr = document.documentElement
      ? normalizeThemeId(document.documentElement.getAttribute('data-theme'))
      : '';
    var existingScheme = document.documentElement
      ? document.documentElement.getAttribute('data-color-scheme')
      : null;

    if (queryTheme) {
      hasExplicitQueryTheme = true;
      applyThemeData({ id: queryTheme }, false);
    } else if (storedTheme) {
      applyThemeData({ id: storedTheme }, false);
    } else if (existingAttr) {
      applyThemeData({ id: existingAttr, colorScheme: existingScheme }, false);
    } else {
      applyThemeData({ id: DEFAULT_THEME_ID }, false);
    }

    if (typeof window.fetch === 'function') {
      try {
        window
          .fetch(apiBase + '/theme', { method: 'GET', credentials: 'same-origin' })
          .then(function (res) {
            if (!res || !res.ok) {
              return null;
            }
            var contentType = res.headers && res.headers.get('content-type');
            if (contentType && contentType.toLowerCase().indexOf('json') < 0) {
              return null;
            }
            return res.json();
          })
          .then(function (json) {
            if (!json || typeof json !== 'object') {
              return;
            }
            if (hasExplicitQueryTheme || hasReceivedLiveTheme) {
              return;
            }
            var payload =
              json.data && typeof json.data === 'object' ? json.data : json;
            var probedId = normalizeThemeId(payload.theme || payload.id);
            if (!probedId) {
              return;
            }
            applyThemeData(payload, true);
          })
          .catch(function () {});
      } catch (_) {}
    }
  }

  function applyDockData(docked, mode) {
    var nextMode = mode === 'split' || mode === 'tab' ? mode : 'standalone';
    var nextDocked = typeof docked === 'boolean' ? docked : nextMode !== 'standalone';
    var changed = currentDockState.docked !== nextDocked || currentDockState.mode !== nextMode;
    currentDockState.docked = nextDocked;
    currentDockState.mode = nextMode;
    try {
      document.documentElement.setAttribute('data-omni-docked', nextDocked ? 'true' : 'false');
      document.documentElement.setAttribute('data-omni-dock-mode', nextMode);
    } catch (_) {}
    if (changed) {
      var snap = { docked: nextDocked, mode: nextMode };
      dockListeners.forEach(function (fn) {
        try {
          fn(snap);
        } catch (_) {}
      });
    }
  }

  function handleWindowMessage(ev) {
    var msg = ev && ev.data;
    if (!msg || typeof msg !== 'object') {
      return;
    }

    if (msg.type === 'omniscreen:theme-change') {
      hasReceivedLiveTheme = true;
      applyThemeData(msg, true);
      return;
    }

    if (msg.type === 'omniscreen:visibility') {
      applyVisibilityData(msg.state, msg.hidden);
      return;
    }

    if (msg.type === 'omniscreen:dock-change') {
      applyDockData(msg.docked, msg.mode);
      return;
    }

    if (msg.type === 'omniscreen:bus-event') {
      dispatchBusEvent(msg.topic, msg.payload, msg.ts);
    }
  }

  function createEventObject(type, detail) {
    if (detail) {
      try {
        return new MessageEvent(type, {
          data: detail.data,
          lastEventId: detail.lastEventId || '',
          origin: window.location.origin
        });
      } catch (_) {
        return {
          type: type,
          data: detail.data,
          lastEventId: detail.lastEventId || '',
          origin: window.location.origin
        };
      }
    }
    try {
      return new Event(type);
    } catch (_) {
      return { type: type };
    }
  }

  function fallbackAllWorkerSubsToNative() {
    var list = Array.from(activeWorkerSubs.values());
    activeWorkerSubs.clear();
    for (var i = 0; i < list.length; i++) {
      list[i].switchToNative();
    }
  }

  function ensureSharedWorkerPort() {
    if (workerUnavailable || typeof window.SharedWorker !== 'function') {
      return null;
    }
    if (sharedPort) {
      return sharedPort;
    }

    try {
      sharedWorker = new window.SharedWorker(workerUrl, { name: WORKER_NAME });
      sharedPort = sharedWorker.port;

      sharedWorker.onerror = function (ev) {
        if (!workerVerified) {
          if (ev && typeof ev.preventDefault === 'function') {
            ev.preventDefault();
          }
          workerUnavailable = true;
          sharedWorker = null;
          sharedPort = null;
          fallbackAllWorkerSubsToNative();
        }
      };

      sharedPort.onmessage = function (ev) {
        workerVerified = true;
        var msg = ev && ev.data;
        if (!msg || typeof msg !== 'object') {
          return;
        }
        var record = activeWorkerSubs.get(String(msg.subId));
        if (!record) {
          return;
        }
        if (msg.type === 'state') {
          record.handleWorkerState(msg.readyState);
        } else if (msg.type === 'event') {
          record.handleWorkerEvent(msg.event, msg.data, msg.lastEventId);
        }
      };

      sharedPort.onmessageerror = function () {};
      sharedPort.start();
      return sharedPort;
    } catch (_) {
      workerUnavailable = true;
      sharedWorker = null;
      sharedPort = null;
      return null;
    }
  }

  function openSharedSse(url, opts) {
    var absUrl = resolveAbsoluteUrl(url);
    var withCredentials = Boolean(opts && opts.withCredentials);
    var subId = 's' + (++nextSubId);

    var state = 0; // CONNECTING
    var closed = false;
    var mode = 'none'; // 'worker' | 'native' | 'none'
    var nativeEs = null;
    var boundNativeEvents = new Set();

    var listeners = new Map();
    var subscribedEvents = new Set();
    if (opts && Array.isArray(opts.events) && opts.events.length > 0) {
      for (var i = 0; i < opts.events.length; i++) {
        var evItem = typeof opts.events[i] === 'string' ? opts.events[i].trim() : '';
        if (evItem) {
          subscribedEvents.add(evItem);
        }
      }
    }
    if (subscribedEvents.size === 0) {
      subscribedEvents.add('message');
    }

    var wrapper = {
      CONNECTING: 0,
      OPEN: 1,
      CLOSED: 2,
      url: absUrl,
      withCredentials: withCredentials,
      onopen: null,
      onmessage: null,
      onerror: null,
      addEventListener: addListener,
      removeEventListener: removeListener,
      close: closeWrapper
    };

    Object.defineProperty(wrapper, 'readyState', {
      enumerable: true,
      get: function () {
        if (closed) {
          return 2;
        }
        if (mode === 'native' && nativeEs) {
          return nativeEs.readyState;
        }
        return state;
      }
    });

    function emit(type, eventObj) {
      var propHandler = null;
      if (type === 'open') {
        propHandler = wrapper.onopen;
      } else if (type === 'message') {
        propHandler = wrapper.onmessage;
      } else if (type === 'error') {
        propHandler = wrapper.onerror;
      }

      if (typeof propHandler === 'function') {
        try {
          propHandler.call(wrapper, eventObj);
        } catch (_) {}
      }

      var set = listeners.get(type);
      if (!set || set.size === 0) {
        return;
      }
      var snapshot = Array.from(set);
      for (var j = 0; j < snapshot.length; j++) {
        var entry = snapshot[j];
        if (entry.once) {
          set.delete(entry);
        }
        try {
          if (typeof entry.fn === 'function') {
            entry.fn.call(wrapper, eventObj);
          } else if (entry.fn && typeof entry.fn.handleEvent === 'function') {
            entry.fn.handleEvent(eventObj);
          }
        } catch (_) {}
      }
    }

    function sendWorkerSubscribe() {
      var port = sharedPort;
      if (!port || closed || mode !== 'worker') {
        return;
      }
      try {
        port.postMessage({
          cmd: 'subscribe',
          subId: subId,
          url: absUrl,
          events: Array.from(subscribedEvents)
        });
      } catch (_) {}
    }

    function bindNativeEvent(evName) {
      if (!nativeEs || boundNativeEvents.has(evName)) {
        return;
      }
      boundNativeEvents.add(evName);
      nativeEs.addEventListener(evName, function (e) {
        if (closed) {
          return;
        }
        emit(evName, e);
      });
    }

    function switchToNative() {
      if (closed || mode === 'native') {
        return;
      }
      mode = 'native';
      boundNativeEvents.clear();
      try {
        nativeEs = withCredentials
          ? new window.EventSource(absUrl, { withCredentials: true })
          : new window.EventSource(absUrl);
      } catch (_) {
        state = 2;
        emit('error', createEventObject('error'));
        return;
      }

      state = nativeEs.readyState;
      nativeEs.onopen = function (e) {
        if (closed) {
          return;
        }
        state = nativeEs.readyState;
        emit('open', e || createEventObject('open'));
      };
      nativeEs.onerror = function (e) {
        if (closed) {
          return;
        }
        state = nativeEs.readyState;
        emit('error', e || createEventObject('error'));
      };
      subscribedEvents.forEach(function (evName) {
        bindNativeEvent(evName);
      });
    }

    function handleWorkerState(nextState) {
      if (closed || mode !== 'worker') {
        return;
      }
      var prev = state;
      state = typeof nextState === 'number' ? nextState : state;
      if (state === 1 && prev !== 1) {
        emit('open', createEventObject('open'));
      } else if (state !== 1 && (prev === 1 || state === 2 || state === 0)) {
        if (prev !== 0 || state === 2) {
          emit('error', createEventObject('error'));
        }
      }
    }

    function handleWorkerEvent(evName, data, lastEventId) {
      if (closed || mode !== 'worker') {
        return;
      }
      emit(evName, createEventObject(evName, { data: data, lastEventId: lastEventId }));
    }

    function addListener(type, listener, options) {
      if (typeof type !== 'string' || !type || !listener) {
        return;
      }
      var set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      var once = Boolean(options && typeof options === 'object' && options.once);
      var exists = false;
      set.forEach(function (entry) {
        if (entry.fn === listener) {
          exists = true;
        }
      });
      if (!exists) {
        set.add({ fn: listener, once: once });
      }

      if (type !== 'open' && type !== 'error' && !subscribedEvents.has(type)) {
        subscribedEvents.add(type);
        if (mode === 'worker') {
          sendWorkerSubscribe();
        } else if (mode === 'native') {
          bindNativeEvent(type);
        }
      }
    }

    function removeListener(type, listener) {
      var set = listeners.get(type);
      if (!set) {
        return;
      }
      set.forEach(function (entry) {
        if (entry.fn === listener) {
          set.delete(entry);
        }
      });
      if (set.size === 0) {
        listeners.delete(type);
      }
    }

    function closeWrapper() {
      if (closed) {
        return;
      }
      closed = true;
      state = 2;

      if (mode === 'worker') {
        activeWorkerSubs.delete(subId);
        if (sharedPort) {
          try {
            sharedPort.postMessage({
              cmd: 'unsubscribe',
              subId: subId,
              url: absUrl
            });
          } catch (_) {}
        }
      } else if (mode === 'native' && nativeEs) {
        try {
          nativeEs.close();
        } catch (_) {}
        nativeEs = null;
      }
      mode = 'none';
    }

    var record = {
      resubscribe: sendWorkerSubscribe,
      switchToNative: switchToNative,
      handleWorkerState: handleWorkerState,
      handleWorkerEvent: handleWorkerEvent
    };

    // Prefer SharedWorker when available and credentials aren't customized
    var port = ensureSharedWorkerPort();
    if (port && !withCredentials) {
      mode = 'worker';
      activeWorkerSubs.set(subId, record);
      sendWorkerSubscribe();
    } else {
      switchToNative();
    }

    return wrapper;
  }

  function ensureStandaloneBusStream() {
    if (standaloneBusSse) {
      return;
    }
    standaloneBusSse = openSharedSse(apiBase + '/stream', { events: ['message'] });
    standaloneBusSse.addEventListener('message', function (ev) {
      if (!ev || typeof ev.data !== 'string' || !ev.data) {
        return;
      }
      var parsed = null;
      try {
        parsed = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (!parsed || typeof parsed !== 'object' || typeof parsed.topic !== 'string') {
        return;
      }
      dispatchBusEvent(parsed.topic, parsed.payload, parsed.ts);
    });
  }

  function getTheme() {
    return snapshotTheme();
  }

  function setTheme(themeId) {
    var normalized = normalizeThemeId(themeId);
    if (!normalized) {
      return;
    }

    if (isEmbedded) {
      try {
        window.parent.postMessage(
          { type: 'omniscreen:request-theme', theme: normalized },
          '*'
        );
      } catch (_) {}
    } else {
      hasReceivedLiveTheme = true;
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch (_) {}
      applyThemeData({ id: normalized }, true);
    }

    if (typeof window.fetch === 'function') {
      try {
        window
          .fetch(apiBase + '/theme', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ id: normalized })
          })
          .catch(function () {});
      } catch (_) {}
    }
  }

  function onThemeChange(cb, opts) {
    if (typeof cb !== 'function') {
      return function () {};
    }
    themeListeners.add(cb);
    if (opts && opts.immediate === true) {
      try {
        cb(snapshotTheme());
      } catch (_) {}
    }
    return function unsubscribe() {
      themeListeners.delete(cb);
    };
  }

  function getVisibility() {
    return currentVisibility.state;
  }

  function onVisibilityChange(cb) {
    if (typeof cb !== 'function') {
      return function () {};
    }
    visibilityListeners.add(cb);
    return function unsubscribe() {
      visibilityListeners.delete(cb);
    };
  }

  function getDockState() {
    return {
      docked: Boolean(currentDockState.docked),
      mode: currentDockState.mode || 'standalone'
    };
  }

  function onDockChange(cb) {
    if (typeof cb !== 'function') {
      return function () {};
    }
    dockListeners.add(cb);
    return function unsubscribe() {
      dockListeners.delete(cb);
    };
  }

  function subscribe(topic, cb) {
    if (typeof topic !== 'string' || !topic || typeof cb !== 'function') {
      return function () {};
    }
    var set = busListeners.get(topic);
    if (!set) {
      set = new Set();
      busListeners.set(topic, set);
    }
    set.add(cb);

    if (isEmbedded) {
      if (!notifiedParentTopics.has(topic)) {
        notifiedParentTopics.add(topic);
        try {
          window.parent.postMessage(
            { type: 'omniscreen:bus-subscribe', topic: topic },
            '*'
          );
        } catch (_) {}
      }
    } else {
      ensureStandaloneBusStream();
    }

    return function unsubscribe() {
      var targetSet = busListeners.get(topic);
      if (targetSet) {
        targetSet.delete(cb);
        if (targetSet.size === 0) {
          busListeners.delete(topic);
        }
      }
      if (!isEmbedded && busListeners.size === 0 && standaloneBusSse) {
        try {
          standaloneBusSse.close();
        } catch (_) {}
        standaloneBusSse = null;
      }
    };
  }

  function publish(topic, payload) {
    if (typeof topic !== 'string' || !topic || typeof window.fetch !== 'function') {
      return Promise.resolve(false);
    }
    return window
      .fetch(apiBase + '/bus/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ topic: topic, payload: payload })
      })
      .then(function (res) {
        if (!res || !res.ok) {
          return false;
        }
        var contentType = res.headers && res.headers.get('content-type');
        if (contentType && contentType.toLowerCase().indexOf('json') >= 0) {
          return res.json().catch(function () {
            return true;
          });
        }
        return true;
      })
      .catch(function () {
        return false;
      });
  }

  function cloneI18nResult(entry) {
    if (!entry || typeof entry !== 'object') {
      return null;
    }
    var stringsCopy = {};
    if (entry.strings && typeof entry.strings === 'object') {
      var keys = Object.keys(entry.strings);
      for (var i = 0; i < keys.length; i++) {
        stringsCopy[keys[i]] = entry.strings[keys[i]];
      }
    }
    return {
      language: String(entry.language || ''),
      langCode: String(entry.langCode || ''),
      prefix: String(entry.prefix || ''),
      strings: stringsCopy
    };
  }

  function getTranslations(prefix, opts) {
    var rawPrefix = prefix === undefined || prefix === null || prefix === ''
      ? DEFAULT_I18N_PREFIX
      : String(prefix);
    if (!VALID_I18N_PREFIX_RE.test(rawPrefix)) {
      return Promise.resolve(null);
    }

    var normLang =
      opts && typeof opts === 'object' && typeof opts.lang === 'string'
        ? opts.lang.trim()
        : '';
    var force = Boolean(opts && typeof opts === 'object' && opts.force === true);
    var cacheKey = rawPrefix + '\n' + normLang;

    if (!force && i18nCache.has(cacheKey)) {
      return Promise.resolve(cloneI18nResult(i18nCache.get(cacheKey)));
    }

    if (!force && i18nInFlight.has(cacheKey)) {
      return i18nInFlight.get(cacheKey).then(function (entry) {
        return cloneI18nResult(entry);
      });
    }

    if (typeof window.fetch !== 'function') {
      return Promise.resolve(null);
    }

    var query = '?prefix=' + encodeURIComponent(rawPrefix);
    if (normLang) {
      query += '&lang=' + encodeURIComponent(normLang);
    }

    var reqPromise;
    try {
      reqPromise = window
        .fetch(apiBase + '/i18n' + query, {
          method: 'GET',
          credentials: 'same-origin'
        })
        .then(function (res) {
          if (!res || !res.ok) {
            return null;
          }
          var contentType = res.headers && res.headers.get('content-type');
          if (contentType && contentType.toLowerCase().indexOf('json') < 0) {
            return null;
          }
          return res.json();
        })
        .then(function (json) {
          if (!json || typeof json !== 'object') {
            return null;
          }
          var payload =
            json.data && typeof json.data === 'object' ? json.data : json;
          if (!payload.strings || typeof payload.strings !== 'object') {
            return null;
          }
          var normalized = cloneI18nResult({
            language: payload.language || '',
            langCode: payload.langCode || '',
            prefix: payload.prefix || rawPrefix,
            strings: payload.strings
          });
          i18nCache.set(cacheKey, normalized);
          return normalized;
        })
        .catch(function () {
          return null;
        })
        .then(function (result) {
          i18nInFlight.delete(cacheKey);
          return result;
        });
    } catch (_) {
      return Promise.resolve(null);
    }

    i18nInFlight.set(cacheKey, reqPromise);
    return reqPromise.then(function (entry) {
      return cloneI18nResult(entry);
    });
  }

  function formatString(template) {
    if (template === undefined || template === null) {
      return '';
    }
    var str = String(template);
    if (arguments.length <= 1) {
      return str;
    }
    var args = Array.prototype.slice.call(arguments, 1);
    return str.replace(/\{(\d+)\}/g, function (match, idxStr) {
      var idx = Number(idxStr);
      if (idx >= 0 && idx < args.length && args[idx] !== undefined && args[idx] !== null) {
        return String(args[idx]);
      }
      return match;
    });
  }

  window.addEventListener('message', handleWindowMessage);

  window.addEventListener('pagehide', function () {
    if (sharedPort) {
      try {
        sharedPort.postMessage({ cmd: 'disconnect' });
      } catch (_) {}
    }
  });

  window.addEventListener('pageshow', function (ev) {
    if (ev && ev.persisted && sharedPort && activeWorkerSubs.size > 0) {
      activeWorkerSubs.forEach(function (record) {
        record.resubscribe();
      });
    }
  });

  initThemeAndEmbeddedClass();
  ensureAutoButtonObserver();

  window.OmniScreen = {
    version: SDK_VERSION,
    isEmbedded: isEmbedded,
    getTheme: getTheme,
    setTheme: setTheme,
    onThemeChange: onThemeChange,
    getVisibility: getVisibility,
    onVisibilityChange: onVisibilityChange,
    getDockState: getDockState,
    onDockChange: onDockChange,
    openSharedSse: openSharedSse,
    subscribe: subscribe,
    publish: publish,
    getTranslations: getTranslations,
    formatString: formatString,
    _syncAutoButtons: syncAutoButtonMarkers
  };
})();
