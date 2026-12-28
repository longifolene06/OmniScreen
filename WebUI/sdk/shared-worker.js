// OmniScreen v1.2.0 — Same-origin SSE Multiplexer SharedWorker
// Pure vanilla ES2018+, zero dependencies, zero build tools.
(function () {
  'use strict';

  var GRACE_CLOSE_MS = 1500;
  var streams = new Map();
  var ports = new Map();
  var nextPortId = 0;

  function normalizeUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      return null;
    }
    try {
      var parsed = new URL(rawUrl, self.location.href);
      if (parsed.origin !== self.location.origin) {
        return null;
      }
      return parsed.href;
    } catch (_) {
      return null;
    }
  }

  function normalizeEvents(events) {
    var result = [];
    var seen = new Set();
    if (Array.isArray(events)) {
      for (var i = 0; i < events.length; i++) {
        var name = typeof events[i] === 'string' ? events[i].trim() : '';
        if (name && !seen.has(name)) {
          seen.add(name);
          result.push(name);
        }
      }
    }
    if (result.length === 0) {
      result.push('message');
    }
    return result;
  }

  function safePost(portId, port, message) {
    try {
      port.postMessage(message);
      return true;
    } catch (_) {
      cleanupPort(portId);
      return false;
    }
  }

  function broadcastState(entry, url) {
    var readyState = entry.es ? entry.es.readyState : 2;
    entry.readyState = readyState;
    var snapshot = Array.from(entry.subs.values());
    for (var i = 0; i < snapshot.length; i++) {
      var sub = snapshot[i];
      safePost(sub.portId, sub.port, {
        type: 'state',
        subId: sub.subId,
        url: url,
        readyState: readyState
      });
    }
  }

  function bindEventOnStream(entry, url, evName) {
    if (entry.boundEvents.has(evName)) {
      return;
    }
    entry.boundEvents.add(evName);
    entry.es.addEventListener(evName, function (e) {
      var snapshot = Array.from(entry.subs.values());
      var data = e && typeof e.data !== 'undefined' ? e.data : '';
      var lastEventId = e && e.lastEventId ? e.lastEventId : '';
      for (var i = 0; i < snapshot.length; i++) {
        var sub = snapshot[i];
        if (sub.events.has(evName)) {
          safePost(sub.portId, sub.port, {
            type: 'event',
            subId: sub.subId,
            url: url,
            event: evName,
            data: data,
            lastEventId: lastEventId
          });
        }
      }
    });
  }

  function attachLifecycleHandlers(entry, url) {
    entry.es.onopen = function () {
      broadcastState(entry, url);
    };
    entry.es.onerror = function () {
      broadcastState(entry, url);
    };
  }

  function createStreamEntry(url) {
    var es = new EventSource(url);
    var entry = {
      es: es,
      subs: new Map(),
      boundEvents: new Set(),
      readyState: es.readyState,
      closeTimer: null
    };
    attachLifecycleHandlers(entry, url);
    streams.set(url, entry);
    return entry;
  }

  function reopenStreamEntry(entry, url) {
    try {
      entry.es.close();
    } catch (_) {}
    var es = new EventSource(url);
    entry.es = es;
    entry.boundEvents = new Set();
    entry.readyState = es.readyState;
    attachLifecycleHandlers(entry, url);
    entry.subs.forEach(function (sub) {
      sub.events.forEach(function (evName) {
        bindEventOnStream(entry, url, evName);
      });
    });
  }

  function scheduleCloseIfIdle(url, entry) {
    if (!entry || entry.subs.size > 0 || entry.closeTimer !== null) {
      return;
    }
    entry.closeTimer = setTimeout(function () {
      entry.closeTimer = null;
      if (streams.get(url) === entry && entry.subs.size === 0) {
        try {
          entry.es.close();
        } catch (_) {}
        streams.delete(url);
      }
    }, GRACE_CLOSE_MS);
  }

  function removeSubscription(url, key) {
    var entry = streams.get(url);
    if (!entry) {
      return;
    }
    entry.subs.delete(key);
    scheduleCloseIfIdle(url, entry);
  }

  function cleanupPort(portId) {
    var portRecord = ports.get(portId);
    if (!portRecord) {
      return;
    }
    ports.delete(portId);
    portRecord.refs.forEach(function (ref) {
      removeSubscription(ref.url, ref.key);
    });
  }

  function handleSubscribe(portId, port, msg) {
    var subId = msg.subId != null ? String(msg.subId) : '';
    var normUrl = normalizeUrl(msg.url);
    if (!subId) {
      return;
    }
    if (!normUrl) {
      safePost(portId, port, {
        type: 'state',
        subId: subId,
        url: typeof msg.url === 'string' ? msg.url : '',
        readyState: 2
      });
      return;
    }

    var evList = normalizeEvents(msg.events);
    var entry = streams.get(normUrl);
    if (!entry) {
      try {
        entry = createStreamEntry(normUrl);
      } catch (_) {
        safePost(portId, port, {
          type: 'state',
          subId: subId,
          url: normUrl,
          readyState: 2
        });
        return;
      }
    } else {
      if (entry.closeTimer !== null) {
        clearTimeout(entry.closeTimer);
        entry.closeTimer = null;
      }
      if (entry.es.readyState === 2) {
        try {
          reopenStreamEntry(entry, normUrl);
        } catch (_) {
          safePost(portId, port, {
            type: 'state',
            subId: subId,
            url: normUrl,
            readyState: 2
          });
          return;
        }
      }
    }

    var key = portId + ':' + subId;
    var existingSub = entry.subs.get(key);
    var evSet = existingSub ? existingSub.events : new Set();
    for (var i = 0; i < evList.length; i++) {
      evSet.add(evList[i]);
    }

    var subRecord = {
      port: port,
      portId: portId,
      subId: subId,
      events: evSet
    };
    entry.subs.set(key, subRecord);

    var portRecord = ports.get(portId);
    if (portRecord) {
      portRecord.refs.set(normUrl + '\n' + key, { url: normUrl, key: key });
    }

    evSet.forEach(function (evName) {
      bindEventOnStream(entry, normUrl, evName);
    });

    entry.readyState = entry.es.readyState;
    safePost(portId, port, {
      type: 'state',
      subId: subId,
      url: normUrl,
      readyState: entry.readyState
    });
  }

  function handleUnsubscribe(portId, msg) {
    var subId = msg.subId != null ? String(msg.subId) : '';
    if (!subId) {
      return;
    }
    var key = portId + ':' + subId;
    var portRecord = ports.get(portId);
    var normUrl = msg.url ? normalizeUrl(msg.url) : null;

    if (normUrl) {
      removeSubscription(normUrl, key);
      if (portRecord) {
        portRecord.refs.delete(normUrl + '\n' + key);
      }
      return;
    }

    if (portRecord) {
      var toDelete = [];
      portRecord.refs.forEach(function (ref, refId) {
        if (ref.key === key) {
          toDelete.push(refId);
          removeSubscription(ref.url, ref.key);
        }
      });
      for (var i = 0; i < toDelete.length; i++) {
        portRecord.refs.delete(toDelete[i]);
      }
    }
  }

  self.onconnect = function (ev) {
    var port = ev && ev.ports && ev.ports[0];
    if (!port) {
      return;
    }

    var portId = ++nextPortId;
    ports.set(portId, {
      port: port,
      refs: new Map()
    });

    port.onmessage = function (msgEv) {
      var msg = msgEv && msgEv.data;
      if (!msg || typeof msg !== 'object') {
        return;
      }
      var cmd = msg.cmd;
      if (cmd === 'subscribe') {
        handleSubscribe(portId, port, msg);
      } else if (cmd === 'unsubscribe') {
        handleUnsubscribe(portId, msg);
      } else if (cmd === 'disconnect') {
        cleanupPort(portId);
      }
    };

    port.onmessageerror = function () {};
    port.start();
  };
})();
