/**
 * OmniScreen — 纯数学几何计算 & Windows Aero Snap 区域解析（无 DOM / 无状态依赖）
 * Exposes window.OmniGeometry.
 */
(function () {
  'use strict';

  const EDGE_TRIGGER_PX = 24;
  const CORNER_TRIGGER_PX = 72;

  function snapBoxToDevicePixels(box, hostRect, dpr, minW, minH) {
    const scale = dpr || 1;
    const rawLeft = Number.isFinite(box.left) ? box.left : Number.isFinite(box.x) ? box.x : 24;
    const rawTop = Number.isFinite(box.top) ? box.top : Number.isFinite(box.y) ? box.y : 20;
    const rawW = Number.isFinite(box.width) ? box.width : 760;
    const rawH = Number.isFinite(box.height) ? box.height : 540;

    const absLeft = Math.round((hostRect.left + rawLeft) * scale) / scale;
    const absTop = Math.round((hostRect.top + rawTop) * scale) / scale;
    return {
      left: absLeft - hostRect.left,
      top: absTop - hostRect.top,
      width: Math.max(minW, Math.round(rawW * scale) / scale),
      height: Math.max(minH, Math.round(rawH * scale) / scale)
    };
  }

  function zoneRect(zoneName, W, H) {
    const halfW = Math.floor(W / 2);
    const halfH = Math.floor(H / 2);
    switch (zoneName) {
      case 'maximized':
        return { name: zoneName, left: 0, top: 0, width: W, height: H };
      case 'left':
        return { name: zoneName, left: 0, top: 0, width: halfW, height: H };
      case 'right':
        return { name: zoneName, left: halfW, top: 0, width: W - halfW, height: H };
      case 'top':
        return { name: zoneName, left: 0, top: 0, width: W, height: halfH };
      case 'bottom':
        return { name: zoneName, left: 0, top: halfH, width: W, height: H - halfH };
      case 'top-left':
        return { name: zoneName, left: 0, top: 0, width: halfW, height: halfH };
      case 'top-right':
        return { name: zoneName, left: halfW, top: 0, width: W - halfW, height: halfH };
      case 'bottom-left':
        return { name: zoneName, left: 0, top: halfH, width: halfW, height: H - halfH };
      case 'bottom-right':
        return { name: zoneName, left: halfW, top: halfH, width: W - halfW, height: H - halfH };
      default:
        return null;
    }
  }

  function resolveSnapZoneName(relX, relY, W, H) {
    if (relX < -32 || relX > W + 32 || relY < -40 || relY > H + 32) {
      return null;
    }

    const nearLeft = relX <= EDGE_TRIGGER_PX;
    const nearRight = relX >= W - EDGE_TRIGGER_PX;
    const nearTop = relY <= EDGE_TRIGGER_PX;
    const nearBottom = relY >= H - EDGE_TRIGGER_PX;

    const inLeftCornerBand = relX <= CORNER_TRIGGER_PX;
    const inRightCornerBand = relX >= W - CORNER_TRIGGER_PX;
    const inTopCornerBand = relY <= CORNER_TRIGGER_PX;
    const inBottomCornerBand = relY >= H - CORNER_TRIGGER_PX;

    if ((nearLeft && inTopCornerBand) || (nearTop && inLeftCornerBand)) {
      return 'top-left';
    }
    if ((nearRight && inTopCornerBand) || (nearTop && inRightCornerBand)) {
      return 'top-right';
    }
    if ((nearLeft && inBottomCornerBand) || (nearBottom && inLeftCornerBand)) {
      return 'bottom-left';
    }
    if ((nearRight && inBottomCornerBand) || (nearBottom && inRightCornerBand)) {
      return 'bottom-right';
    }

    if (nearLeft) return 'left';
    if (nearRight) return 'right';
    if (nearTop) return 'top';
    if (nearBottom) return 'bottom';

    return null;
  }

  function defaultFloatingBoxRaw(host, step, minW, minH) {
    const maxFitW = Math.max(minW, host.width - 16);
    const maxFitH = Math.max(minH, host.height - 16);
    const width = Math.min(maxFitW, Math.round(Math.max(280, Math.min(960, host.width * 0.74))));
    const height = Math.min(maxFitH, Math.round(Math.max(220, Math.min(680, host.height * 0.76))));
    const offset = (step % 6) * 26;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 24);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.46) - 20);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return { left: left, top: top, width: width, height: height };
  }

  function compositeFloatingBoxRaw(host, direction, step, minW, minH) {
    const maxFitW = Math.max(minW, host.width - 16);
    const maxFitH = Math.max(minH, host.height - 16);
    const isVert = direction === 'vertical';
    const width = Math.min(
      maxFitW,
      Math.round(Math.max(420, Math.min(isVert ? 920 : 1120, host.width * (isVert ? 0.72 : 0.86))))
    );
    const height = Math.min(
      maxFitH,
      Math.round(Math.max(300, Math.min(isVert ? 740 : 680, host.height * (isVert ? 0.84 : 0.80))))
    );
    const offset = (step % 5) * 24;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 12);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.45) - 12);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return { left: left, top: top, width: width, height: height };
  }

  window.OmniGeometry = {
    zoneRect: zoneRect,
    resolveSnapZoneName: resolveSnapZoneName,
    snapBoxToDevicePixels: snapBoxToDevicePixels,
    defaultFloatingBoxRaw: defaultFloatingBoxRaw,
    compositeFloatingBoxRaw: compositeFloatingBoxRaw,
    EDGE_TRIGGER_PX: EDGE_TRIGGER_PX,
    CORNER_TRIGGER_PX: CORNER_TRIGGER_PX
  };
})();
