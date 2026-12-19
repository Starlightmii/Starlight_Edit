import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clipboard,
  Copy,
  Eye,
  EyeOff,
  RotateCcw,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Clip, TransitionType } from '../schema/projectSchema';
import { clampContextMenuCoords } from '../utils/contextMenuUtils';

export interface TimelineContextMenuState {
  x: number;
  y: number;
  trackId: string;
  clip: Clip;
}

interface TimelineContextMenuProps {
  menu: TimelineContextMenuState;
  clipboardClip: Clip | null;
  selectedCount: number;
  onClose: () => void;
  onSplit: () => void;
  onSplitAll: () => void;
  onRippleTrimHead: () => void;
  onRippleTrimTail: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onFreeze: () => void;
  onToggleDisable: () => void;
  onSetSpeed: (speed: number) => void;
  onToggleReverse: () => void;
  onResetTransform: () => void;
  onSetLabelColor: (color: Clip['labelColor']) => void;
  onSetTransition: (type: TransitionType | null) => void;
  onRippleDelete: () => void;
  onDelete: () => void;
}

const COLOR_SWATCHES: Array<{ id: Clip['labelColor']; label: string; dot: string }> = [
  { id: undefined, label: 'Default', dot: 'bg-zinc-400' },
  { id: 'cyan', label: 'Cyan', dot: 'bg-sky-400' },
  { id: 'indigo', label: 'Indigo', dot: 'bg-indigo-400' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-400' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-400' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-400' },
  { id: 'rose', label: 'Rose', dot: 'bg-rose-400' },
];

const QUICK_TRANSITIONS: Array<{ id: TransitionType | null; label: string }> = [
  { id: null, label: 'None' },
  { id: 'liquid_prism_sweep', label: 'Prism' },
  { id: 'aurora_eclipse_bloom', label: 'Aurora' },
  { id: 'starlight_supernova_iris', label: 'Iris' },
  { id: 'neural_warp_tunnel', label: 'Warp' },
  { id: 'whip_pan_blur', label: 'Whip' },
];

export const TimelineContextMenu: React.FC<TimelineContextMenuProps> = ({
  menu,
  clipboardClip,
  selectedCount,
  onClose,
  onSplit,
  onSplitAll,
  onRippleTrimHead,
  onRippleTrimTail,
  onDuplicate,
  onCopy,
  onPaste,
  onFreeze,
  onToggleDisable,
  onSetSpeed,
  onToggleReverse,
  onResetTransform,
  onSetLabelColor,
  onSetTransition,
  onRippleDelete,
  onDelete,
}) => {
  const { clip } = menu;
  const activeTrans = clip.transitionOut?.type ?? null;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>(() => {
    if (typeof window === 'undefined') return { left: menu.x, top: menu.y };
    return clampContextMenuCoords({
      x: menu.x,
      y: menu.y,
      menuWidth: 236,
      menuHeight: 360,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
  });

  useLayoutEffect(() => {
    const updatePosition = () => {
      const el = menuRef.current;
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      setCoords(
        clampContextMenuCoords({
          x: menu.x,
          y: menu.y,
          menuWidth: rect.width,
          menuHeight: rect.height,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [menu.x, menu.y, clip.id, clip.kind]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const menuNode = (
    <div
      ref={menuRef}
      data-testid="clip-context-menu"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ position: 'fixed', left: `${coords.left}px`, top: `${coords.top}px` }}
      className="z-[9999] w-[236px] max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain glass-island shadow-2xl border studio-border py-1 text-[11px] select-none"
    >
      <div className="px-2.5 py-1 border-b studio-border flex items-center justify-between gap-2 text-[10px] font-mono studio-text-muted">
        <span className="truncate">
          {selectedCount > 1 ? `${selectedCount} Clips Selected` : clip.name ?? clip.id}
        </span>
        <span className="shrink-0 tabular-nums">{clip.durationSec.toFixed(1)}s</span>
      </div>

      <button
        type="button"
        onClick={() => {
          onSplit();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          <Scissors className="w-3.5 h-3.5" />
          <span>Split at Playhead</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">S</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onSplitAll();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          <Scissors className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          <span>Cut All Unlocked Tracks</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⇧S</span>
      </button>

      <div className="grid grid-cols-2 gap-1 px-2 py-1">
        <button
          type="button"
          onClick={() => {
            onRippleTrimHead();
            onClose();
          }}
          className="h-6 px-1.5 rounded border studio-border studio-ghost text-[10px] font-mono flex items-center justify-between"
        >
          <span>Trim Head</span>
          <span className="opacity-70">Q</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onRippleTrimTail();
            onClose();
          }}
          className="h-6 px-1.5 rounded border studio-border studio-ghost text-[10px] font-mono flex items-center justify-between"
        >
          <span>Trim Tail</span>
          <span className="opacity-70">W</span>
        </button>
      </div>

      <div className="my-1 border-t studio-border" />

      <button
        type="button"
        onClick={() => {
          onToggleDisable();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          {clip.disabled ? <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{clip.disabled ? 'Enable Clip' : 'Disable (Bypass) Clip'}</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">D</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onDuplicate();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          <Copy className="w-3.5 h-3.5" />
          <span>Duplicate Clip</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⌘D</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onCopy();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          <Copy className="w-3.5 h-3.5" />
          <span>Copy</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⌘C</span>
      </button>

      <button
        type="button"
        disabled={!clipboardClip}
        onClick={() => {
          onPaste();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost disabled:opacity-35 text-left"
      >
        <span className="flex items-center gap-2">
          <Clipboard className="w-3.5 h-3.5" />
          <span>Paste at Playhead</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⌘V</span>
      </button>

      {clip.kind !== 'audio' && (
        <button
          type="button"
          onClick={() => {
            onFreeze();
            onClose();
          }}
          className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
        >
          <span className="flex items-center gap-2">
            <Snowflake className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Freeze Frame (2s)</span>
          </span>
        </button>
      )}

      <div className="my-1 border-t studio-border" />

      {/* Pro Clip Label Color Picker */}
      <div className="px-2.5 py-1 space-y-1">
        <div className="text-[10px] studio-text-muted">Clip Color Label</div>
        <div className="flex items-center justify-between gap-1">
          {COLOR_SWATCHES.map((sw) => {
            const active = clip.labelColor === sw.id;
            return (
              <button
                key={sw.label}
                type="button"
                title={sw.label}
                aria-label={`Set clip label ${sw.label}`}
                onClick={() => {
                  onSetLabelColor(sw.id);
                  onClose();
                }}
                className={`w-6 h-5 rounded flex items-center justify-center border transition-all ${
                  active ? 'studio-accent-active' : 'border-transparent hover:bg-black/10 dark:hover:bg-white/10'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${sw.dot}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Outgoing Transition Quick Selector (Visual Clips) */}
      {clip.kind !== 'audio' && (
        <div className="px-2.5 py-1 space-y-1">
          <div className="text-[10px] studio-text-muted flex items-center gap-1">
            <Sparkles className="w-2.5 h-2.5" />
            <span>Transition Out</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {QUICK_TRANSITIONS.map((tr) => {
              const active = activeTrans === tr.id;
              return (
                <button
                  key={tr.label}
                  type="button"
                  onClick={() => {
                    onSetTransition(tr.id);
                    onClose();
                  }}
                  className={`h-5 rounded text-[9.5px] font-mono border ${
                    active ? 'studio-accent-active' : 'studio-ghost border-transparent'
                  }`}
                >
                  {tr.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="my-1 border-t studio-border" />

      {/* Quick Speed Selector */}
      <div className="px-2.5 py-1 space-y-1">
        <div className="text-[10px] studio-text-muted">Clip Speed</div>
        <div className="grid grid-cols-4 gap-1">
          {[0.5, 1, 1.5, 2].map((spd) => {
            const active = Math.abs((clip.speed ?? 1) - spd) < 0.05;
            return (
              <button
                key={spd}
                type="button"
                onClick={() => {
                  onSetSpeed(spd);
                  onClose();
                }}
                className={`h-5 rounded text-[10px] font-mono border ${
                  active ? 'studio-accent-active' : 'studio-ghost border-transparent'
                }`}
              >
                {spd}×
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          onToggleReverse();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
      >
        <span className="flex items-center gap-2">
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{clip.reversed ? 'Unreverse Clip' : 'Reverse Clip'}</span>
        </span>
      </button>

      {clip.kind !== 'audio' && (
        <button
          type="button"
          onClick={() => {
            onResetTransform();
            onClose();
          }}
          className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost text-left"
        >
          <span className="flex items-center gap-2">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Transform</span>
          </span>
        </button>
      )}

      <div className="my-1 border-t studio-border" />

      <button
        type="button"
        onClick={() => {
          onRippleDelete();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost hover:text-rose-500 text-left"
      >
        <span className="flex items-center gap-2">
          <Trash2 className="w-3.5 h-3.5" />
          <span>Ripple Delete{selectedCount > 1 ? ` (${selectedCount})` : ''}</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⇧⌫</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onDelete();
          onClose();
        }}
        className="w-full px-2.5 py-1.5 flex items-center justify-between studio-ghost hover:text-rose-500 text-left"
      >
        <span className="flex items-center gap-2">
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete{selectedCount > 1 ? ` (${selectedCount})` : ' Clip'}</span>
        </span>
        <span className="font-mono text-[10px] studio-text-muted">⌫</span>
      </button>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(menuNode, document.body) : menuNode;
};
