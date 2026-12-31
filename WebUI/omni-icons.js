/**
 * OmniScreen — 内联 SVG 图标常量集合
 * Exposes window.OmniIcons.
 */
(function () {
  'use strict';

  const SVG_REFRESH =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M13.3 8a5.3 5.3 0 1 1-1.36-3.56" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>' +
    '<path d="M13.3 2.6v2.5h-2.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CLOSE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_MINIMIZE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3.5 8.5h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_EXTERNAL =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M9.5 2.8h3.7v3.7M13 3L7.4 8.6M12.2 9.2v3.3a.9.9 0 0 1-.9.9H3.5a.9.9 0 0 1-.9-.9V4.7a.9.9 0 0 1 .9-.9h3.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_MAXIMIZE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="3" y="3" width="10" height="10" rx="1.2" stroke="currentColor" stroke-width="1.35"/>' +
    '</svg>';

  const SVG_RESTORE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="2.8" y="5" width="8.2" height="8.2" rx="1" stroke="currentColor" stroke-width="1.3"/>' +
    '<path d="M5.4 5V3.6c0-.45.35-.8.8-.8h6c.45 0 .8.35.8.8v6c0 .45-.35.8-.8.8H11" stroke="currentColor" stroke-width="1.3"/>' +
    '</svg>';

  const SVG_PLUS =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M8 3.2v9.6M3.2 8h9.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_EDIT =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M11.4 2.6a1.4 1.4 0 0 1 2 2L5.6 12.4l-2.8.7.7-2.8 7.9-7.7Z" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_SETTINGS =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<circle cx="8" cy="8" r="2.2" stroke="currentColor" stroke-width="1.35"/>' +
    '<path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.75 3.75l1.06 1.06M11.19 11.19l1.06 1.06M12.25 3.75l-1.06 1.06M4.81 11.19l-1.06 1.06" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_DETACH =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3 4.5h10M3 8h10M3 11.5h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_DOCK_BACK =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.2" stroke="currentColor" stroke-width="1.3"/>' +
    '<path d="M7.5 3v10" stroke="currentColor" stroke-width="1.2" opacity="0.65"/>' +
    '<path d="M11.8 8H8.8M10.4 6.3 8.6 8l1.8 1.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_LEFT =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_RIGHT =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_UP =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M2.5 7.5 6 4l3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_DOWN =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  window.OmniIcons = {
    SVG_REFRESH: SVG_REFRESH,
    SVG_CLOSE: SVG_CLOSE,
    SVG_MINIMIZE: SVG_MINIMIZE,
    SVG_EXTERNAL: SVG_EXTERNAL,
    SVG_MAXIMIZE: SVG_MAXIMIZE,
    SVG_RESTORE: SVG_RESTORE,
    SVG_PLUS: SVG_PLUS,
    SVG_EDIT: SVG_EDIT,
    SVG_SETTINGS: SVG_SETTINGS,
    SVG_DETACH: SVG_DETACH,
    SVG_DOCK_BACK: SVG_DOCK_BACK,
    SVG_CHEVRON_LEFT: SVG_CHEVRON_LEFT,
    SVG_CHEVRON_RIGHT: SVG_CHEVRON_RIGHT,
    SVG_CHEVRON_UP: SVG_CHEVRON_UP,
    SVG_CHEVRON_DOWN: SVG_CHEVRON_DOWN
  };
})();
