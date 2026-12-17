import React, { useEffect, useState } from 'react';
import { ExternalLink, GripHorizontal, Minus, PanelBottomClose, Square } from 'lucide-react';
import {
  buildStudioUrl,
  clampWindowGeometry,
  type DockablePanelId,
  PANEL_META,
  useWindowStore,
} from '../store/windowStore';

interface FloatingPanelWindowProps {
  panelId: DockablePanelId;
  children: React.ReactNode;
}

export const FloatingPanelWindow: React.FC<FloatingPanelWindowProps> = ({
  panelId,
  children,
}) => {
  const win = useWindowStore((s) => s.windows[panelId]);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);
  const bringToFront = useWindowStore((s) => s.bringToFront);
  const moveWindow = useWindowStore((s) => s.moveWindow);
  const resizeWindow = useWindowStore((s) => s.resizeWindow);
  const dockPanel = useWindowStore((s) => s.dockPanel);
  const toggleMinimizeWindow = useWindowStore((s) => s.toggleMinimizeWindow);

  const meta = PANEL_META[panelId];
  const popoutUrl = buildStudioUrl(activeProjectId, panelId);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1440, h: 900 },
  );

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const safeRect = clampWindowGeometry(panelId, win, viewport.w, viewport.h);
  const clampedMinLeft = Math.max(8, Math.min(Math.max(8, viewport.w - 218), safeRect.x));

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('a')) return;
    e.preventDefault();
    bringToFront(panelId);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = win.x;
    const origY = win.y;

    const onMove = (ev: PointerEvent) => {
      moveWindow(panelId, origX + (ev.clientX - startX), origY + (ev.clientY - startY));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizeStart = (
    e: React.PointerEvent<HTMLDivElement>,
    axes: 'se' | 'e' | 's',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    bringToFront(panelId);

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = win.width;
    const origH = win.height;

    const onMove = (ev: PointerEvent) => {
      const nextW = axes === 's' ? origW : origW + (ev.clientX - startX);
      const nextH = axes === 'e' ? origH : origH + (ev.clientY - startY);
      resizeWindow(panelId, nextW, nextH);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      data-testid={`floating-window-${panelId}`}
      aria-label={`Floating ${meta.title} Window`}
      onPointerDown={() => bringToFront(panelId)}
      style={{
        left: `${win.minimized ? clampedMinLeft : safeRect.x}px`,
        top: `${safeRect.y}px`,
        width: win.minimized ? `${Math.min(210, Math.max(180, viewport.w - 16))}px` : `${safeRect.width}px`,
        height: win.minimized ? '40px' : `${safeRect.height}px`,
        zIndex: win.zIndex,
      }}
      className={`fixed max-w-[calc(100vw-16px)] max-h-[calc(100vh-64px)] glass-capsule flex flex-col overflow-hidden transition-[border-radius,width,height] duration-200 ${
        win.minimized ? 'rounded-full' : 'rounded-2xl'
      }`}
    >
      {/* Draggable Floating Window Titlebar (double-click to contract into single-cell capsule) */}
      <div
        onPointerDown={handleDragStart}
        onDoubleClick={() => toggleMinimizeWindow(panelId)}
        title="Drag to move · Double-click to contract or expand"
        className={`px-3 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0 select-none ${
          win.minimized ? 'h-10' : 'h-9 border-b studio-border'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span className="font-display text-xs font-semibold studio-text truncate">
            {meta.title}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <a
            href={popoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open ${meta.title} in its own live-synced browser window`}
            aria-label={`Pop out ${meta.title} in new browser window`}
            className="h-6 px-2 rounded-md text-[10px] font-medium studio-ghost flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            {win.width >= 390 && <span>Pop Out</span>}
          </a>

          <button
            type="button"
            onClick={() => toggleMinimizeWindow(panelId)}
            aria-label={win.minimized ? `Restore ${meta.title}` : `Minimize ${meta.title}`}
            title={win.minimized ? 'Restore window' : 'Collapse to titlebar'}
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center transition-colors"
          >
            {win.minimized ? <Square className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => dockPanel(panelId)}
            aria-label={`Dock ${meta.title}`}
            title="Dock panel back into workspace"
            className="h-6 px-2 rounded-md studio-accent-active border text-[10px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <PanelBottomClose className="w-3 h-3" />
            <span>Dock</span>
          </button>
        </div>
      </div>

      {/* Ejected Panel Content */}
      {!win.minimized && (
        <div className="flex-1 min-h-0 flex overflow-hidden p-1.5 relative">
          {children}

          {/* Right Edge Resize Handle */}
          <div
            onPointerDown={(e) => handleResizeStart(e, 'e')}
            aria-hidden="true"
            className="absolute top-0 right-0 bottom-3 w-1.5 cursor-ew-resize"
          />
          {/* Bottom Edge Resize Handle */}
          <div
            onPointerDown={(e) => handleResizeStart(e, 's')}
            aria-hidden="true"
            className="absolute left-0 right-3 bottom-0 h-1.5 cursor-ns-resize"
          />
          {/* Bottom-Right Corner Resize Grip */}
          <div
            onPointerDown={(e) => handleResizeStart(e, 'se')}
            aria-label={`Resize ${meta.title} window`}
            title="Drag to resize window"
            className="absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 group"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" className="text-zinc-500 group-hover:text-white transition-colors">
              <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};
