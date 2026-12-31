/**
 * OmniScreen — 方案 A：同源子页面顶栏 + 空白区智能拖曳 & 复合分屏右上角手柄自动避让
 * Exposes window.OmniIframeDrag.
 */
(function () {
  'use strict';

  const INTERACTIVE_TAGS = new Set([
    'BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'OPTGROUP',
    'LABEL', 'SUMMARY', 'DETAILS', 'CANVAS', 'VIDEO', 'AUDIO',
    'IFRAME', 'OBJECT', 'EMBED', 'METER', 'PROGRESS'
  ]);
  const INTERACTIVE_ROLES = new Set([
    'button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
    'tab', 'switch', 'checkbox', 'radio', 'slider', 'spinbutton',
    'textbox', 'searchbox', 'combobox', 'listbox', 'option', 'scrollbar'
  ]);
  const HEADER_NAME_RE = /(?:^|[-_\s])(header|hdr|topbar|top-bar|toolbar|titlebar|title-bar|panel-head|studio-head|wall-head)(?:$|[-_\s])/i;
  const HEADER_EXCLUDED_TAGS = new Set(['MAIN', 'ARTICLE', 'FORM', 'UL', 'OL', 'TABLE', 'TBODY', 'CANVAS', 'ASIDE']);

  function isLikelyPanelHeaderContainer(cw, el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (!tag || tag === 'HTML' || tag === 'BODY' || HEADER_EXCLUDED_TAGS.has(tag)) return false;
    if (el.hasAttribute('data-omni-no-drag')) return false;

    const rect = el.getBoundingClientRect();
    const vw = cw.innerWidth || 1;
    const vh = cw.innerHeight || 1;
    if (rect.width < Math.min(120, vw * 0.55) || rect.height < 18) return false;
    if (rect.top > 16 || rect.height > 140 || rect.height >= vh * 0.45) return false;
    if (el.scrollHeight > el.clientHeight + 4) return false;

    if (el.hasAttribute('data-omni-drag')) return true;
    const role = (el.getAttribute('role') || '').trim().toLowerCase();
    if (tag === 'HEADER' || role === 'banner' || role === 'toolbar') {
      return rect.width >= vw * 0.5;
    }

    const idAndCls = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
    if (HEADER_NAME_RE.test(idAndCls) && rect.width >= vw * 0.55) {
      return true;
    }

    if (rect.top <= 8 && rect.height <= 96 && rect.width >= vw * 0.65) {
      const cs = cw.getComputedStyle(el);
      if (
        cs.flexShrink === '0' ||
        parseFloat(cs.borderBottomWidth) > 0 ||
        cs.position === 'sticky' ||
        cs.position === 'fixed'
      ) {
        return true;
      }
    }
    return false;
  }

  function installIframeDragAffordance(cw, isLayoutLocked) {
    try {
      const doc = cw && cw.document;
      if (!doc || !doc.documentElement) return;

      if (isLayoutLocked) {
        doc.documentElement.setAttribute('data-omni-layout-locked', 'true');
      } else {
        doc.documentElement.removeAttribute('data-omni-layout-locked');
      }

      const styleId = 'omniscreen-drag-affordance';
      if (doc.head && !doc.getElementById(styleId)) {
        const st = doc.createElement('style');
        st.id = styleId;
        st.textContent =
          '[data-omni-drag-header="1"]:not([data-omni-no-drag]), [data-omni-drag]:not([data-omni-no-drag]) { cursor: grab; user-select: none; -webkit-user-select: none; }\n' +
          '[data-omni-layout-locked="true"] [data-omni-drag-header="1"], [data-omni-layout-locked="true"] [data-omni-drag] { cursor: auto; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(button, a, select, summary, [role="button"], [role="tab"], [role="link"]) { cursor: pointer; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(button:disabled, [aria-disabled="true"]) { cursor: not-allowed; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]) { cursor: text; user-select: text; -webkit-user-select: text; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) [data-omni-no-drag] { cursor: auto; user-select: auto; -webkit-user-select: auto; }\n' +
          '[data-omni-corner-inset="1"] { padding-right: var(--omni-corner-pad-right) !important; box-sizing: border-box; }\n';
        doc.head.appendChild(st);
      }

      if (!doc.body) return;
      const candidates = doc.body.querySelectorAll('header, [role="banner"], [role="toolbar"], [data-omni-drag]');
      let tagged = 0;
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (isLikelyPanelHeaderContainer(cw, el)) {
          el.setAttribute('data-omni-drag-header', '1');
          tagged++;
        }
      }
      if (tagged === 0) {
        const topEls = doc.body.querySelectorAll('div, nav, section');
        const limit = Math.min(topEls.length, 40);
        for (let j = 0; j < limit; j++) {
          const el = topEls[j];
          if (isLikelyPanelHeaderContainer(cw, el)) {
            el.setAttribute('data-omni-drag-header', '1');
            break;
          }
        }
      }
    } catch (_) {}
  }

  function isPointOnScrollbar(cw, targetEl, clientX, clientY) {
    const doc = cw.document;
    const scroller = doc.scrollingElement || doc.documentElement;
    let cur = targetEl;
    while (cur && cur.nodeType === 1) {
      const isRoot = cur === doc.documentElement || cur === doc.body || cur === scroller;
      const cs = cw.getComputedStyle(cur);
      const canScrollY =
        (isRoot || cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1;
      const canScrollX =
        (isRoot || cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
        cur.scrollWidth > cur.clientWidth + 1;

      if (canScrollY || canScrollX) {
        const r = isRoot
          ? { right: cw.innerWidth, bottom: cw.innerHeight }
          : cur.getBoundingClientRect();
        if (canScrollY && clientX >= r.right - 18 && clientX <= r.right + 2) {
          return true;
        }
        if (canScrollX && clientY >= r.bottom - 18 && clientY <= r.bottom + 2) {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isPointOnSelectableText(cw, targetEl, clientX, clientY) {
    const doc = cw.document;
    if (!targetEl) return false;
    try {
      const targetCs = cw.getComputedStyle(targetEl);
      const us = targetCs.userSelect || targetCs.webkitUserSelect || '';
      if (us === 'none') return false;

      let textNode = null;
      let offset = 0;
      if (typeof doc.caretPositionFromPoint === 'function') {
        const pos = doc.caretPositionFromPoint(clientX, clientY);
        if (pos && pos.offsetNode) {
          textNode = pos.offsetNode;
          offset = pos.offset || 0;
        }
      } else if (typeof doc.caretRangeFromPoint === 'function') {
        const rng = doc.caretRangeFromPoint(clientX, clientY);
        if (rng && rng.startContainer) {
          textNode = rng.startContainer;
          offset = rng.startOffset || 0;
        }
      }

      if (!textNode || textNode.nodeType !== 3) return false;
      const str = textNode.nodeValue || '';
      if (!str.trim()) return false;

      const parentEl = textNode.parentElement;
      if (parentEl) {
        const pcs = cw.getComputedStyle(parentEl);
        const pus = pcs.userSelect || pcs.webkitUserSelect || '';
        if (pus === 'none') return false;
      }

      const len = str.length;
      const probeIndices = [];
      if (offset > 0) probeIndices.push(offset - 1);
      if (offset < len) probeIndices.push(offset);

      const range = doc.createRange();
      for (let i = 0; i < probeIndices.length; i++) {
        const idx = probeIndices[i];
        const ch = str.charAt(idx);
        if (!ch || /^\s$/.test(ch)) continue;
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + 1);
        const rects = range.getClientRects();
        for (let j = 0; j < rects.length; j++) {
          const r = rects[j];
          if (r.width <= 0 || r.height <= 0) continue;
          if (
            clientX >= r.left - 4 &&
            clientX <= r.right + 4 &&
            clientY >= r.top - 2 &&
            clientY <= r.bottom + 2
          ) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  function classifyIframeDragCandidate(cw, ev) {
    if (!cw || !cw.document || !ev) return null;
    const targetEl =
      ev.target && ev.target.nodeType === 1
        ? ev.target
        : ev.target && ev.target.parentElement;
    if (!targetEl) return null;

    if (isPointOnScrollbar(cw, targetEl, ev.clientX, ev.clientY)) {
      return null;
    }

    let explicitDragEl = null;
    let headerEl = null;
    const inOwnDragHost = Boolean(
      targetEl.closest && targetEl.closest('[data-omni-drag-header="1"], [data-omni-drag]')
    );
    let cur = targetEl;
    while (cur && cur.nodeType === 1 && cur !== cw.document.documentElement) {
      if (cur.hasAttribute('data-omni-no-drag')) {
        return null;
      }
      if (INTERACTIVE_TAGS.has(cur.tagName)) {
        return null;
      }
      const role = (cur.getAttribute('role') || '').trim().toLowerCase();
      if (role && INTERACTIVE_ROLES.has(role)) {
        return null;
      }
      if (cur.isContentEditable || cur.getAttribute('draggable') === 'true') {
        return null;
      }

      const cs = cw.getComputedStyle(cur);
      const cursor = (cs.cursor || '').trim().toLowerCase();
      if (
        cursor === 'pointer' ||
        cursor === 'text' ||
        cursor === 'crosshair' ||
        cursor === 'zoom-in' ||
        cursor === 'zoom-out' ||
        cursor.indexOf('resize') >= 0
      ) {
        return null;
      }

      if (!explicitDragEl && cur.hasAttribute('data-omni-drag')) {
        explicitDragEl = cur;
      }
      if (!headerEl && (cur.getAttribute('data-omni-drag-header') === '1' || isLikelyPanelHeaderContainer(cw, cur))) {
        headerEl = cur;
      }

      if (!inOwnDragHost && !headerEl && (cursor === 'grab' || cursor === 'grabbing' || cursor === 'move')) {
        return null;
      }

      cur = cur.parentElement;
    }

    if (explicitDragEl) return 'explicit';
    if (headerEl) {
      if (headerEl.getAttribute('data-omni-drag-header') !== '1') {
        headerEl.setAttribute('data-omni-drag-header', '1');
      }
      return 'header';
    }

    if (isPointOnSelectableText(cw, targetEl, ev.clientX, ev.clientY)) {
      return null;
    }
    return 'blank';
  }

  /**
   * 复合分屏单窗格右上角 ≡ 拖出手柄自动避让与垂直居中（零协议改动）：
   * - 在子页面已检测到的顶栏首行右侧自动预留 40px 空间，将原右侧按钮平滑左移，杜绝与 ≡ 重叠；
   * - 按顶栏首行实际渲染高度将 ≡ 精准垂直居中；
   * - 拆离为独立窗或合并进多标签页时立即清除内边距覆写，100% 恢复子页面原样。
   */
  function clearPaneCornerInset(pane) {
    if (!pane || !pane.iframe) return;
    try {
      const doc = pane.iframe.contentWindow && pane.iframe.contentWindow.document;
      if (!doc) return;
      doc.querySelectorAll('[data-omni-corner-inset="1"]').forEach(function (el) {
        el.removeAttribute('data-omni-corner-inset');
        el.style.removeProperty('--omni-corner-pad-right');
      });
    } catch (_) {}
  }

  function findPrimaryHeaderForCornerTools(cw, isLayoutLocked) {
    const doc = cw && cw.document;
    if (!doc || !doc.body) return null;
    let headerEl = doc.body.querySelector('[data-omni-drag-header="1"]');
    if (!headerEl) {
      installIframeDragAffordance(cw, isLayoutLocked);
      headerEl = doc.body.querySelector('[data-omni-drag-header="1"]');
    }
    if (!headerEl || !isLikelyPanelHeaderContainer(cw, headerEl)) return null;
    return headerEl;
  }

  function resolveHeaderInsetAndFirstRow(cw, headerEl) {
    const hRect = headerEl.getBoundingClientRect();
    if (hRect.width <= 0 || hRect.height <= 0) return null;

    const visibleChildren = [];
    for (let i = 0; i < headerEl.children.length; i++) {
      const child = headerEl.children[i];
      if (!child || child.nodeType !== 1) continue;
      const cr = child.getBoundingClientRect();
      if (cr.width > 0 && cr.height >= 12) {
        visibleChildren.push({ el: child, rect: cr });
      }
    }

    const hCs = cw.getComputedStyle(headerEl);
    const isStackedColumn =
      (visibleChildren.length >= 1 && hCs.flexDirection === 'column') ||
      (visibleChildren.length >= 2 &&
        (hCs.display === 'block' || hCs.display === 'grid') &&
        visibleChildren[1].rect.top >= visibleChildren[0].rect.bottom - 2);

    if (isStackedColumn) {
      const firstRow = visibleChildren[0];
      return {
        insetEl: firstRow.el,
        measureRowRect: function () {
          return firstRow.el.getBoundingClientRect();
        }
      };
    }

    return {
      insetEl: headerEl,
      measureRowRect: function () {
        const curRect = headerEl.getBoundingClientRect();
        if (curRect.height <= 48 || visibleChildren.length === 0) {
          return curRect;
        }
        let minTop = Infinity;
        let maxBottom = -Infinity;
        for (let j = 0; j < headerEl.children.length; j++) {
          const c = headerEl.children[j];
          if (!c || c.nodeType !== 1) continue;
          const r = c.getBoundingClientRect();
          if (r.width <= 0 || r.height < 12) continue;
          if (r.top <= curRect.top + 16) {
            if (r.top < minTop) minTop = r.top;
            if (r.bottom > maxBottom) maxBottom = r.bottom;
          }
        }
        if (Number.isFinite(minTop) && maxBottom > minTop) {
          return { top: minTop, bottom: maxBottom, height: maxBottom - minTop };
        }
        return curRect;
      }
    };
  }

  function syncPaneCornerToolsLayout(pane, isLayoutLocked) {
    if (!pane || !pane.iframe) return;
    const toolsEl = pane.cornerToolsEl;
    if (!toolsEl || !toolsEl.isConnected) {
      clearPaneCornerInset(pane);
      return;
    }

    try {
      const cw = pane.iframe.contentWindow;
      const doc = cw && cw.document;
      if (!cw || !doc || !doc.body) return;

      const headerEl = findPrimaryHeaderForCornerTools(cw, isLayoutLocked);
      if (!headerEl) {
        clearPaneCornerInset(pane);
        toolsEl.style.top = '';
        toolsEl.style.right = '';
        return;
      }

      const target = resolveHeaderInsetAndFirstRow(cw, headerEl);
      if (!target || !target.insetEl) {
        clearPaneCornerInset(pane);
        toolsEl.style.top = '';
        toolsEl.style.right = '';
        return;
      }

      const insetEl = target.insetEl;
      doc.querySelectorAll('[data-omni-corner-inset="1"]').forEach(function (el) {
        if (el !== insetEl) {
          el.removeAttribute('data-omni-corner-inset');
          el.style.removeProperty('--omni-corner-pad-right');
        }
      });

      if (insetEl.dataset.omniOrigPadRight === undefined && !insetEl.hasAttribute('data-omni-corner-inset')) {
        const origPr = parseFloat(cw.getComputedStyle(insetEl).paddingRight) || 0;
        insetEl.dataset.omniOrigPadRight = String(origPr);
      }
      const origPadRight = parseFloat(insetEl.dataset.omniOrigPadRight) || 0;

      const toolsW = toolsEl.offsetWidth || 24;
      const toolsH = toolsEl.offsetHeight || 24;

      const rowRect = target.measureRowRect();
      let topPx = 8;
      if (rowRect && rowRect.height > 0) {
        const hCs = cw.getComputedStyle(headerEl);
        const bt = rowRect.top <= 2 ? (parseFloat(hCs.borderTopWidth) || 0) : 0;
        const bb =
          Math.abs(rowRect.bottom - headerEl.getBoundingClientRect().bottom) <= 2
            ? (parseFloat(hCs.borderBottomWidth) || 0)
            : 0;
        const innerTop = rowRect.top + bt;
        const innerBottom = Math.max(innerTop + 1, rowRect.bottom - bb);
        const centerY = (innerTop + innerBottom) / 2;
        topPx = Math.max(2, Math.round(centerY - toolsH / 2));
        toolsEl.style.top = topPx + 'px';
      } else {
        toolsEl.style.top = '';
      }

      // 令右、左间距与上、下间距保持四向匀称（rightPx = clamp(topPx, 6, 12)）
      const rightPx = Math.max(6, Math.min(12, topPx));
      toolsEl.style.right = rightPx + 'px';
      const reserveFromRightEdge = rightPx + toolsW + rightPx;
      const insetRect = insetEl.getBoundingClientRect();
      const targetContentRight = cw.innerWidth - reserveFromRightEdge;
      const neededPadRight = Math.max(origPadRight, Math.ceil(insetRect.right - targetContentRight));

      insetEl.style.setProperty('--omni-corner-pad-right', neededPadRight + 'px');
      insetEl.setAttribute('data-omni-corner-inset', '1');
    } catch (_) {
      toolsEl.style.top = '';
      toolsEl.style.right = '';
    }
  }

  window.OmniIframeDrag = {
    INTERACTIVE_TAGS: INTERACTIVE_TAGS,
    INTERACTIVE_ROLES: INTERACTIVE_ROLES,
    HEADER_NAME_RE: HEADER_NAME_RE,
    HEADER_EXCLUDED_TAGS: HEADER_EXCLUDED_TAGS,
    isLikelyPanelHeaderContainer: isLikelyPanelHeaderContainer,
    installIframeDragAffordance: installIframeDragAffordance,
    isPointOnScrollbar: isPointOnScrollbar,
    isPointOnSelectableText: isPointOnSelectableText,
    classifyIframeDragCandidate: classifyIframeDragCandidate,
    clearPaneCornerInset: clearPaneCornerInset,
    syncPaneCornerToolsLayout: syncPaneCornerToolsLayout
  };
})();
