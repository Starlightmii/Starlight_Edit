export interface ContextMenuClampInput {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  pad?: number;
}

export function clampContextMenuCoords({
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  pad = 8,
}: ContextMenuClampInput): { left: number; top: number } {
  const safeW = Math.max(0, menuWidth);
  const safeH = Math.max(0, menuHeight);
  const maxLeft = Math.max(pad, viewportWidth - safeW - pad);
  const maxTop = Math.max(pad, viewportHeight - safeH - pad);
  return {
    left: Math.max(pad, Math.min(x, maxLeft)),
    top: Math.max(pad, Math.min(y, maxTop)),
  };
}

export interface ContextMenuDismissCheckInput {
  isInsideMenu: boolean;
  button: number;
  eventType: 'pointerdown' | 'mousedown' | 'click';
  elapsedSinceOpenMs: number;
  graceMs?: number;
}

/**
 * Guards against premature context-menu dismissal on Linux/Wayland/Chromium
 * where secondary-click `pointerdown`/`mousedown` events or focus transitions
 * can arrive right around `contextmenu` open time.
 */
export function shouldDismissClipContextMenu({
  isInsideMenu,
  button,
  eventType,
  elapsedSinceOpenMs,
  graceMs = 150,
}: ContextMenuDismissCheckInput): boolean {
  if (isInsideMenu) return false;
  if (elapsedSinceOpenMs < graceMs) {
    if (button === 2 || eventType === 'pointerdown' || eventType === 'mousedown') {
      return false;
    }
  }
  return true;
}
