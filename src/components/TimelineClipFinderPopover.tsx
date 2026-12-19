import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { formatTimecode } from '../schema/projectSchema';
import {
  collectUnlockedMatchIds,
  type TimelineSearchKindFilter,
  type TimelineSearchMatch,
} from '../utils/timelineFilter';
import { computeAnchoredPopoverBounds, type AnchoredPopoverBounds } from '../utils/popoverBounds';

interface TimelineClipFinderPopoverProps {
  anchorRef?: React.RefObject<HTMLDivElement | null>;
  query: string;
  kindFilter: TimelineSearchKindFilter;
  onKindFilterChange: (next: TimelineSearchKindFilter) => void;
  matches: TimelineSearchMatch[];
  activeMatchIdx: number;
  fps: number;
  onJumpToIndex: (idx: number) => void;
  onSelectAllUnlocked: () => void;
  onClose: () => void;
}

const KIND_TABS: Array<{ id: TimelineSearchKindFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'visual', label: 'Visual' },
  { id: 'captions', label: 'Captions' },
  { id: 'audio', label: 'Audio' },
  { id: 'scene3d', label: '3D' },
];

export const TimelineClipFinderPopover: React.FC<TimelineClipFinderPopoverProps> = ({
  anchorRef,
  query,
  kindFilter,
  onKindFilterChange,
  matches,
  activeMatchIdx,
  fps,
  onJumpToIndex,
  onSelectAllUnlocked,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);
  const [bounds, setBounds] = useState<AnchoredPopoverBounds>(() =>
    computeAnchoredPopoverBounds({
      anchorRect: null,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
      preferredWidth: 420,
      preferredMaxHeight: 390,
      preferPlacement: 'above',
    }),
  );

  const hasActiveSearch = query.trim().length > 0 || kindFilter !== 'all';
  const safeActiveIdx = matches.length > 0 ? ((activeMatchIdx % matches.length) + matches.length) % matches.length : 0;
  const unlockedIds = useMemo(() => collectUnlockedMatchIds(matches), [matches]);

  useEffect(() => {
    const updatePosition = () => {
      const rect = anchorRef?.current?.getBoundingClientRect() ?? null;
      setBounds(
        computeAnchoredPopoverBounds({
          anchorRect: rect,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredWidth: 420,
          preferredMaxHeight: 390,
          preferPlacement: 'above',
        }),
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };

    let disposed = false;
    let rafId: number | null = null;
    window.addEventListener('keydown', onKeyDown);
    rafId = window.requestAnimationFrame(() => {
      if (!disposed) window.addEventListener('pointerdown', onPointerDown, true);
    });
    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [anchorRef, onClose]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [safeActiveIdx, matches.length]);

  const popoverNode = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Timeline Clip Finder"
      data-testid="timeline-finder-popover"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${bounds.left}px`,
        maxWidth: `${bounds.maxWidth}px`,
        maxHeight: `${bounds.maxHeight}px`,
        ...(bounds.top !== undefined ? { top: `${bounds.top}px` } : { bottom: `${bounds.bottom}px` }),
      }}
      className="z-[95] w-[420px] flex flex-col rounded-xl glass-capsule border studio-border shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="h-9 px-3 border-b studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Search className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span className="text-[11.5px] font-semibold studio-text truncate">Clip Finder</span>
          {hasActiveSearch && (
            <span
              data-testid="finder-popover-count"
              className="text-[10px] font-mono tabular-nums studio-text-muted shrink-0"
            >
              · {matches.length > 0 ? `${safeActiveIdx + 1}/${matches.length}` : '0 matches'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="finder-prev-btn"
            disabled={matches.length === 0}
            onClick={() => onJumpToIndex(safeActiveIdx - 1)}
            aria-label="Previous matching clip"
            title="Previous match (Shift+Enter)"
            className="h-6 w-6 rounded-md studio-btn flex items-center justify-center disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="finder-next-btn"
            disabled={matches.length === 0}
            onClick={() => onJumpToIndex(safeActiveIdx + 1)}
            aria-label="Next matching clip"
            title="Next match (Enter)"
            className="h-6 w-6 rounded-md studio-btn flex items-center justify-center disabled:opacity-40"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="finder-select-all-btn"
            disabled={unlockedIds.length === 0}
            onClick={onSelectAllUnlocked}
            title={
              unlockedIds.length > 0
                ? `Select all ${unlockedIds.length} unlocked matches for batch Inspector editing`
                : 'No unlocked matching clips to select'
            }
            className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
          >
            <CheckSquare className="w-3 h-3 studio-accent-text" />
            <span>{unlockedIds.length > 0 ? `Select ${unlockedIds.length}` : 'Select All'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Clip Finder"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="px-3 py-1.5 border-b studio-border flex items-center justify-between gap-2 shrink-0">
        <div
          role="group"
          aria-label="Filter matching clips by type"
          className="flex items-center gap-0.5 glass-well p-0.5 rounded-md border studio-border"
        >
          {KIND_TABS.map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`finder-kind-${tab.id}`}
                aria-pressed={active}
                onClick={() => onKindFilterChange(tab.id)}
                className={`h-5 px-2 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                  active ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="text-[10px] font-mono tabular-nums studio-text-muted shrink-0">
          {hasActiveSearch ? `${unlockedIds.length} editable` : 'All tracks'}
        </span>
      </div>

      {/* Results List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
        {!hasActiveSearch ? (
          <div className="px-3 py-6 text-center text-[11px] leading-relaxed studio-text-muted">
            Type a clip name, dialogue line, preset, or pick a category tab above to jump and batch-select clips.
          </div>
        ) : matches.length === 0 ? (
          <div
            data-testid="finder-empty-state"
            className="px-3 py-6 text-center text-[11px] leading-relaxed studio-text-muted"
          >
            No timeline clips match the current query and category filter.
          </div>
        ) : (
          matches.map((match, idx) => {
            const isActive = idx === safeActiveIdx;
            return (
              <button
                key={`${match.trackId}:${match.clipId}`}
                ref={isActive ? activeRowRef : undefined}
                type="button"
                data-testid={`finder-match-row-${idx}`}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => onJumpToIndex(idx)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors flex flex-col gap-0.5 ${
                  isActive
                    ? 'studio-accent-active border-transparent'
                    : 'studio-surface studio-border hover:border-[var(--studio-border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[9.5px] font-mono tabular-nums opacity-70 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[11px] font-semibold truncate">{match.label}</span>
                    {!match.unlocked && (
                      <Lock
                        className="w-2.5 h-2.5 opacity-75 shrink-0"
                        aria-label="Locked track"
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-mono tabular-nums opacity-80 shrink-0">
                    {formatTimecode(match.startSec, fps)}
                  </span>
                </div>
                <div className="text-[10px] opacity-80 truncate">
                  {match.trackName} · {match.kind}
                  {match.detail && match.detail !== match.label && match.detail !== match.kind
                    ? ` · ${match.detail}`
                    : ''}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return popoverNode;
  return createPortal(popoverNode, document.body);
};
