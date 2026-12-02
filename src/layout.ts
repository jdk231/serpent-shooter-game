/** Screen regions in game units, computed once at boot from the device shape. */
export interface Layout {
  width: number;
  height: number;
  safeTop: number;
  safeBottom: number;
  hudY: number;
  pathTop: number;
  pathBottom: number;
  defenseY: number;
  zoneTop: number;
  zoneBottom: number;
}

export const GAME_W = 1080;

/** Fixed width, height matched to the screen's aspect ratio (portrait). */
export function computeGameSize(viewW = window.innerWidth, viewH = window.innerHeight) {
  const aspect = viewH / Math.max(1, viewW);
  const height = Math.round(Math.min(Math.max(GAME_W * aspect, 1800), 2400));
  return { width: GAME_W, height };
}

/** Notch / home-indicator insets in CSS pixels. */
export function readSafeAreaInsets(): { top: number; bottom: number } {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const insets = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  probe.remove();
  return insets;
}

export function computeLayout(width: number, height: number, insetTop: number, insetBottom: number): Layout {
  const safeTop = Math.max(insetTop, 30);
  const safeBottom = Math.max(insetBottom, 24);
  const defenseY = Math.round(height * 0.7);
  return {
    width,
    height,
    safeTop,
    safeBottom,
    hudY: safeTop + 50,
    pathTop: safeTop + 190,
    pathBottom: defenseY - 250,
    defenseY,
    zoneTop: defenseY + 90,
    zoneBottom: height - safeBottom - 90,
  };
}

let current: Layout | null = null;

export function setLayout(layout: Layout): void {
  current = layout;
}

export function getLayout(): Layout {
  if (!current) throw new Error('Layout not initialised');
  return current;
}
