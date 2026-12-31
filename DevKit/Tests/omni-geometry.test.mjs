import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/omni-geometry.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const G = win.OmniGeometry;

const MIN_WINDOW_WIDTH = 160;
const MIN_WINDOW_HEIGHT = 100;

/**
 * Verbatim reference implementations copied from WebUI/app.js prior to extraction,
 * with only DOM/window dependencies injected via `env`.
 */
function createReferenceImpl(env) {
  const EDGE_TRIGGER_PX = 24;
  const CORNER_TRIGGER_PX = 72;
  let floatCascadeIndex = 0;

  function getHostBounds() {
    return env.host;
  }

  function snapBoxToDevicePixels(box) {
    const dpr = env.dpr || 1;
    const hostRect = env.hostRect;
    const rawLeft = Number.isFinite(box.left) ? box.left : Number.isFinite(box.x) ? box.x : 24;
    const rawTop = Number.isFinite(box.top) ? box.top : Number.isFinite(box.y) ? box.y : 20;
    const rawW = Number.isFinite(box.width) ? box.width : 760;
    const rawH = Number.isFinite(box.height) ? box.height : 540;

    const absLeft = Math.round((hostRect.left + rawLeft) * dpr) / dpr;
    const absTop = Math.round((hostRect.top + rawTop) * dpr) / dpr;
    return {
      left: absLeft - hostRect.left,
      top: absTop - hostRect.top,
      width: Math.max(MIN_WINDOW_WIDTH, Math.round(rawW * dpr) / dpr),
      height: Math.max(MIN_WINDOW_HEIGHT, Math.round(rawH * dpr) / dpr)
    };
  }

  function computeDefaultFloatingBox(stepOverride) {
    const host = getHostBounds();
    const maxFitW = Math.max(MIN_WINDOW_WIDTH, host.width - 16);
    const maxFitH = Math.max(MIN_WINDOW_HEIGHT, host.height - 16);
    const width = Math.min(maxFitW, Math.round(Math.max(280, Math.min(960, host.width * 0.74))));
    const height = Math.min(maxFitH, Math.round(Math.max(220, Math.min(680, host.height * 0.76))));
    const step = typeof stepOverride === 'number' ? stepOverride : floatCascadeIndex++;
    const offset = (step % 6) * 26;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 24);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.46) - 20);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return snapBoxToDevicePixels({ left: left, top: top, width: width, height: height });
  }

  function computeZoneRectByName(zoneName) {
    const host = getHostBounds();
    const W = host.width;
    const H = host.height;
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

  function resolveBigScreenSnapZone(clientX, clientY) {
    const host = getHostBounds();
    const relX = clientX - host.left;
    const relY = clientY - host.top;
    const W = host.width;
    const H = host.height;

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
      return computeZoneRectByName('top-left');
    }
    if ((nearRight && inTopCornerBand) || (nearTop && inRightCornerBand)) {
      return computeZoneRectByName('top-right');
    }
    if ((nearLeft && inBottomCornerBand) || (nearBottom && inLeftCornerBand)) {
      return computeZoneRectByName('bottom-left');
    }
    if ((nearRight && inBottomCornerBand) || (nearBottom && inRightCornerBand)) {
      return computeZoneRectByName('bottom-right');
    }

    if (nearLeft) return computeZoneRectByName('left');
    if (nearRight) return computeZoneRectByName('right');
    if (nearTop) return computeZoneRectByName('top');
    if (nearBottom) return computeZoneRectByName('bottom');

    return null;
  }

  function computeCompositeFloatingBox(direction) {
    const host = getHostBounds();
    const maxFitW = Math.max(MIN_WINDOW_WIDTH, host.width - 16);
    const maxFitH = Math.max(MIN_WINDOW_HEIGHT, host.height - 16);
    const isVert = direction === 'vertical';
    const width = Math.min(
      maxFitW,
      Math.round(Math.max(420, Math.min(isVert ? 920 : 1120, host.width * (isVert ? 0.72 : 0.86))))
    );
    const height = Math.min(
      maxFitH,
      Math.round(Math.max(300, Math.min(isVert ? 740 : 680, host.height * (isVert ? 0.84 : 0.80))))
    );
    const step = floatCascadeIndex++;
    const offset = (step % 5) * 24;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 12);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.45) - 12);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return snapBoxToDevicePixels({ left: left, top: top, width: width, height: height });
  }

  return {
    snapBoxToDevicePixels,
    computeDefaultFloatingBox,
    computeZoneRectByName,
    resolveBigScreenSnapZone,
    computeCompositeFloatingBox
  };
}

/**
 * Wrapper matching how WebUI/app.js delegates to window.OmniGeometry.
 */
function createWrappedImpl(env) {
  let floatCascadeIndex = 0;

  function snapBoxToDevicePixels(box) {
    return G.snapBoxToDevicePixels(box, env.hostRect, env.dpr || 1, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT);
  }

  function computeDefaultFloatingBox(stepOverride) {
    const step = typeof stepOverride === 'number' ? stepOverride : floatCascadeIndex++;
    return snapBoxToDevicePixels(
      G.defaultFloatingBoxRaw(env.host, step, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
    );
  }

  function computeZoneRectByName(zoneName) {
    return G.zoneRect(zoneName, env.host.width, env.host.height);
  }

  function resolveBigScreenSnapZone(clientX, clientY) {
    const host = env.host;
    const zoneName = G.resolveSnapZoneName(
      clientX - host.left,
      clientY - host.top,
      host.width,
      host.height
    );
    return zoneName ? computeZoneRectByName(zoneName) : null;
  }

  function computeCompositeFloatingBox(direction) {
    const step = floatCascadeIndex++;
    return snapBoxToDevicePixels(
      G.compositeFloatingBoxRaw(env.host, direction, step, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
    );
  }

  return {
    snapBoxToDevicePixels,
    computeDefaultFloatingBox,
    computeZoneRectByName,
    resolveBigScreenSnapZone,
    computeCompositeFloatingBox
  };
}

const HOST_SIZES = [
  { left: 0, top: 40, width: 800, height: 600 },
  { left: 0, top: 40, width: 1920, height: 1040 },
  { left: 0, top: 40, width: 3840, height: 2100 },
  { left: 0, top: 40, width: 180, height: 140 },
  { left: 13.5, top: 41.25, width: 1365, height: 767 }
];

const DPRS = [1, 1.25, 1.5, 1.75, 2];

const ZONE_NAMES = [
  'maximized',
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'unknown',
  null
];

describe('OmniGeometry differential tests against original app.js logic', () => {
  it('exposes EDGE_TRIGGER_PX and CORNER_TRIGGER_PX constants', () => {
    assert.equal(G.EDGE_TRIGGER_PX, 24);
    assert.equal(G.CORNER_TRIGGER_PX, 72);
  });

  it('zoneRect matches computeZoneRectByName across all host sizes and zone names', () => {
    for (const host of HOST_SIZES) {
      const env = { host, hostRect: host, dpr: 1 };
      const ref = createReferenceImpl(env);
      const wrapped = createWrappedImpl(env);
      for (const name of ZONE_NAMES) {
        assert.deepStrictEqual(
          wrapped.computeZoneRectByName(name),
          ref.computeZoneRectByName(name),
          `zone ${name} on ${host.width}x${host.height}`
        );
      }
    }
  });

  it('snapBoxToDevicePixels matches reference across all host sizes, dprs, and edge boxes', () => {
    const sampleBoxes = [
      { left: 0, top: 0, width: 500, height: 400 },
      { left: 12.3, top: 45.7, width: 333.33, height: 222.22 },
      { x: 18.4, y: 27.6, width: 80, height: 40 },
      { left: NaN, top: undefined, width: NaN, height: Infinity },
      {}
    ];
    for (const host of HOST_SIZES) {
      for (const dpr of DPRS) {
        const env = { host, hostRect: host, dpr };
        const ref = createReferenceImpl(env);
        const wrapped = createWrappedImpl(env);
        for (const box of sampleBoxes) {
          assert.deepStrictEqual(
            wrapped.snapBoxToDevicePixels(box),
            ref.snapBoxToDevicePixels(box),
            `dpr=${dpr} host=${host.width}x${host.height}`
          );
        }
      }
    }
  });

  it('resolveSnapZoneName + zoneRect matches resolveBigScreenSnapZone on full boundary grid', () => {
    for (const host of HOST_SIZES) {
      const env = { host, hostRect: host, dpr: 1 };
      const ref = createReferenceImpl(env);
      const wrapped = createWrappedImpl(env);
      const W = host.width;
      const H = host.height;

      const xs = [
        -33, -32, -1, 0,
        23, 24, 25,
        71, 72, 73,
        Math.floor(W / 2),
        W - 73, W - 72, W - 71,
        W - 25, W - 24, W - 23,
        W, W + 1, W + 32, W + 33
      ];
      const ys = [
        -41, -40, -1, 0,
        23, 24, 25,
        71, 72, 73,
        Math.floor(H / 2),
        H - 73, H - 72, H - 71,
        H - 25, H - 24, H - 23,
        H, H + 1, H + 32, H + 33
      ];

      for (const relX of xs) {
        for (const relY of ys) {
          const cx = host.left + relX;
          const cy = host.top + relY;
          assert.deepStrictEqual(
            wrapped.resolveBigScreenSnapZone(cx, cy),
            ref.resolveBigScreenSnapZone(cx, cy),
            `point (${relX}, ${relY}) on ${W}x${H}`
          );
        }
      }
    }
  });

  it('defaultFloatingBoxRaw matches computeDefaultFloatingBox for steps 0..12 across sizes and dprs', () => {
    for (const host of HOST_SIZES) {
      for (const dpr of DPRS) {
        const env = { host, hostRect: host, dpr };
        const ref = createReferenceImpl(env);
        const wrapped = createWrappedImpl(env);

        for (let step = 0; step <= 12; step++) {
          assert.deepStrictEqual(
            wrapped.computeDefaultFloatingBox(step),
            ref.computeDefaultFloatingBox(step),
            `explicit step=${step} host=${host.width}x${host.height} dpr=${dpr}`
          );
          assert.deepStrictEqual(
            wrapped.computeDefaultFloatingBox(),
            ref.computeDefaultFloatingBox(),
            `cascade step=${step} host=${host.width}x${host.height} dpr=${dpr}`
          );
        }
      }
    }
  });

  it('compositeFloatingBoxRaw matches computeCompositeFloatingBox for steps 0..12 and both directions', () => {
    for (const host of HOST_SIZES) {
      for (const dpr of DPRS) {
        const env = { host, hostRect: host, dpr };
        const ref = createReferenceImpl(env);
        const wrapped = createWrappedImpl(env);

        for (let step = 0; step <= 12; step++) {
          const dir = step % 2 === 0 ? 'horizontal' : 'vertical';
          assert.deepStrictEqual(
            wrapped.computeCompositeFloatingBox(dir),
            ref.computeCompositeFloatingBox(dir),
            `dir=${dir} step=${step} host=${host.width}x${host.height} dpr=${dpr}`
          );
        }
      }
    }
  });
});
