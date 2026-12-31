/**
 * OmniScreen — 统一实时事件总线（SSE / SharedWorker）、健康指示灯与子窗口消息中继
 * Exposes window.OmniBus.
 */
(function () {
  'use strict';

  function parseBusPayload(rawData) {
    let parsed = null;
    try {
      parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    } catch (_) {
      return null;
    }
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  }

  function classifyHealthEvent(eventName, parsed, prevState, prevSaveKey) {
    if (eventName !== 'connected' && eventName !== 'heartbeat') {
      return null;
    }
    const nextProgramState = (parsed && parsed.programState) || prevState || 'unknown';
    const nextSaveKey =
      parsed && typeof parsed.saveKey === 'string' ? parsed.saveKey : prevSaveKey || '';
    const saveChanged = Boolean(
      prevSaveKey &&
      parsed &&
      typeof parsed.saveKey === 'string' &&
      parsed.saveKey &&
      parsed.saveKey !== prevSaveKey
    );
    return {
      nextProgramState: nextProgramState,
      nextSaveKey: nextSaveKey,
      saveChanged: saveChanged
    };
  }

  function shouldDeliverTopic(topicsSet, topic) {
    if (!topicsSet || !topic) return false;
    return topicsSet.has(topic) || topicsSet.has('*');
  }

  function createController(deps) {
    const t = deps.t;
    const btnHealthStatus = deps.btnHealthStatus;
    const resolveApiBaseUrl = deps.resolveApiBaseUrl;
    const getPanesMap = deps.getPanesMap;
    const onRemoteTheme = deps.onRemoteTheme;
    const onSaveChanged = deps.onSaveChanged;

    let lastProgramState = 'unknown';
    let lastSaveKey = '';
    let busStatus = 'connecting';
    let busWorker = null;
    let busPort = null;
    let busEventSource = null;
    let busReconnectTimer = null;
    const childBusSubs = new Map(); // paneId -> Set<topic>

    function updateHealthIndicator(state, detail) {
      busStatus = state;
      if (!btnHealthStatus) return;
      btnHealthStatus.classList.remove('is-connected', 'is-connecting', 'is-disconnected');
      if (state === 'connected') {
        btnHealthStatus.classList.add('is-connected');
        btnHealthStatus.title = t('healthConnectedTip', detail || lastProgramState || 'Ready');
      } else if (state === 'connecting') {
        btnHealthStatus.classList.add('is-connecting');
        btnHealthStatus.title = t('healthConnectingTip');
      } else {
        btnHealthStatus.classList.add('is-disconnected');
        btnHealthStatus.title = t('healthDisconnectedTip');
      }
    }

    function unsubscribeChild(paneId) {
      childBusSubs.delete(paneId);
    }

    function clearChildSubs() {
      childBusSubs.clear();
    }

    function handleChildSubscribeMessage(senderWindow, topic) {
      if (!senderWindow || typeof topic !== 'string' || !topic) return;
      getPanesMap().forEach(function (pane) {
        if (pane && pane.iframe && pane.iframe.contentWindow === senderWindow) {
          if (!childBusSubs.has(pane.id)) {
            childBusSubs.set(pane.id, new Set());
          }
          childBusSubs.get(pane.id).add(topic);
        }
      });
    }

    function relayBusEventToChildren(topic, payload, ts) {
      if (!topic) return;
      if (topic === 'omniscreen:theme' && payload && typeof payload.id === 'string') {
        if (typeof onRemoteTheme === 'function') {
          onRemoteTheme(payload.id);
        }
        return;
      }
      const panesMap = getPanesMap();
      childBusSubs.forEach(function (topicsSet, paneId) {
        if (!shouldDeliverTopic(topicsSet, topic)) return;
        const pane = panesMap.get(paneId);
        if (!pane || !pane.iframe || !pane.iframe.contentWindow) return;
        try {
          pane.iframe.contentWindow.postMessage(
            { type: 'omniscreen:bus-event', topic: topic, payload: payload, ts: ts || Date.now() },
            '*'
          );
        } catch (_) {}
      });
    }

    function handleIncomingBusEvent(eventName, rawData) {
      const parsed = parseBusPayload(rawData);
      if (!parsed) return;

      const healthUpdate = classifyHealthEvent(eventName, parsed, lastProgramState, lastSaveKey);
      if (healthUpdate) {
        lastProgramState = healthUpdate.nextProgramState;
        lastSaveKey = healthUpdate.nextSaveKey;
        updateHealthIndicator('connected', lastProgramState);
        if (healthUpdate.saveChanged && typeof onSaveChanged === 'function') {
          onSaveChanged();
        }
        return;
      }

      if (parsed.topic) {
        relayBusEventToChildren(parsed.topic, parsed.payload, parsed.ts);
      }
    }

    function disconnectEventBus() {
      if (busReconnectTimer) {
        clearTimeout(busReconnectTimer);
        busReconnectTimer = null;
      }
      if (busPort) {
        try { busPort.postMessage({ cmd: 'disconnect' }); } catch (_) {}
        busPort = null;
      }
      busWorker = null;
      if (busEventSource) {
        try { busEventSource.close(); } catch (_) {}
        busEventSource = null;
      }
    }

    function connectEventBus() {
      disconnectEventBus();
      const streamUrl = new URL(resolveApiBaseUrl() + '/stream', window.location.origin).toString();
      const workerPath = resolveApiBaseUrl() + '/sdk/shared-worker.js';
      const events = ['connected', 'heartbeat', 'message'];

      if (typeof window.SharedWorker === 'function') {
        try {
          busWorker = new SharedWorker(workerPath, { name: 'OmniScreenSseHub' });
          busPort = busWorker.port;
          busPort.onmessage = function (ev) {
            const msg = ev && ev.data;
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'state') {
              if (msg.readyState === 1) {
                updateHealthIndicator('connected', lastProgramState);
              } else if (msg.readyState === 0) {
                updateHealthIndicator('connecting');
              } else if (msg.readyState === 2) {
                updateHealthIndicator('disconnected');
              }
            } else if (msg.type === 'event') {
              handleIncomingBusEvent(msg.event || 'message', msg.data);
            }
          };
          busPort.start();
          busPort.postMessage({ cmd: 'subscribe', subId: 'shell-bus', url: streamUrl, events: events });
          return;
        } catch (err) {
          console.warn('[OmniScreen] SharedWorker 启动失败，回退至 EventSource:', err);
          busPort = null;
          busWorker = null;
        }
      }

      if (typeof window.EventSource === 'function') {
        try {
          busEventSource = new EventSource(streamUrl);
          busEventSource.onopen = function () {
            updateHealthIndicator('connected', lastProgramState);
          };
          busEventSource.onerror = function () {
            updateHealthIndicator('disconnected');
          };
          events.forEach(function (evName) {
            busEventSource.addEventListener(evName, function (ev) {
              handleIncomingBusEvent(evName, ev.data);
            });
          });
        } catch (err) {
          console.warn('[OmniScreen] EventSource 建立失败:', err);
          updateHealthIndicator('disconnected');
        }
      }
    }

    async function probeHealthOnce() {
      try {
        const resp = await fetch(resolveApiBaseUrl() + '/health', { cache: 'no-store' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const payload = await resp.json();
        const data = payload && payload.data ? payload.data : payload;
        if (data && data.programState) {
          lastProgramState = data.programState;
        }
        if (data && typeof data.saveKey === 'string') {
          lastSaveKey = data.saveKey;
        }
        updateHealthIndicator('connected', lastProgramState);
      } catch (_) {
        if (busStatus !== 'connected') {
          updateHealthIndicator('disconnected');
        }
      }
    }

    return {
      updateHealthIndicator: updateHealthIndicator,
      unsubscribeChild: unsubscribeChild,
      clearChildSubs: clearChildSubs,
      handleChildSubscribeMessage: handleChildSubscribeMessage,
      relayBusEventToChildren: relayBusEventToChildren,
      handleIncomingBusEvent: handleIncomingBusEvent,
      disconnectEventBus: disconnectEventBus,
      connectEventBus: connectEventBus,
      probeHealthOnce: probeHealthOnce
    };
  }

  window.OmniBus = {
    parseBusPayload: parseBusPayload,
    classifyHealthEvent: classifyHealthEvent,
    shouldDeliverTopic: shouldDeliverTopic,
    createController: createController
  };
})();
