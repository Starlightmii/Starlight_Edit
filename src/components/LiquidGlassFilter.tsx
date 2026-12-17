import React, { useEffect } from 'react';
import { resolveActiveThemeRuntime, useSettingsStore } from '../store/settingsStore';

/**
 * Optical lens refraction SVG filter + ColorOS 17 Luminous Effect live pointer contour tracker.
 * Active whenever Liquid Glass (or any Custom Theme using the Glass finish) is enabled.
 *
 * Updates `--lg-mx` / `--lg-my` / `--lg-glow-o` on the hovered `.glass-island` or `.glass-capsule`
 * via rAF-throttled passive pointer tracking so glass contours illuminate smoothly under the cursor.
 */
export const LiquidGlassFilter: React.FC = () => {
  const prefs = useSettingsStore((s) => s.prefs);
  const runtime = resolveActiveThemeRuntime(prefs);
  const active = runtime.surfaceFinish === 'glass';

  useEffect(() => {
    if (!active) return;

    let activePanel: HTMLElement | null = null;
    let rafId = 0;
    let pendingEvent: { el: HTMLElement; x: number; y: number } | null = null;

    const flush = () => {
      rafId = 0;
      if (!pendingEvent) return;
      const { el, x, y } = pendingEvent;
      pendingEvent = null;

      if (activePanel && activePanel !== el) {
        activePanel.style.setProperty('--lg-glow-o', '0');
      }
      activePanel = el;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--lg-mx', `${Math.round(x - rect.left)}px`);
      el.style.setProperty('--lg-my', `${Math.round(y - rect.top)}px`);
      el.style.setProperty('--lg-glow-o', '1');
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const panel = target?.closest('.glass-island, .glass-capsule') as HTMLElement | null;
      if (!panel) {
        if (activePanel) {
          activePanel.style.setProperty('--lg-glow-o', '0');
          activePanel = null;
        }
        return;
      }
      pendingEvent = { el: panel, x: e.clientX, y: e.clientY };
      if (!rafId) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const onPointerLeave = () => {
      if (activePanel) {
        activePanel.style.setProperty('--lg-glow-o', '0');
        activePanel = null;
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (activePanel) {
        activePanel.style.setProperty('--lg-glow-o', '0');
      }
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [active]);

  return null;
};
