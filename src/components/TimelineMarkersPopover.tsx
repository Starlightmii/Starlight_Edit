import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, Check, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  MARKER_COLOR_PALETTE,
  buildMarkerIndex,
  formatMarkerTimecode,
  normalizeMarkerLabel,
} from '../utils/markerManager';
import { buildYoutubeChapters } from '../utils/deliveryExport';
import { computeAnchoredPopoverBounds, type AnchoredPopoverBounds } from '../utils/popoverBounds';

interface TimelineMarkersPopoverProps {
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export const TimelineMarkersPopover: React.FC<TimelineMarkersPopoverProps> = ({
  anchorRef,
  onClose,
}) => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const addMarker = useEditorStore((s) => s.addMarker);
  const updateMarker = useEditorStore((s) => s.updateMarker);
  const removeMarker = useEditorStore((s) => s.removeMarker);

  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState(MARKER_COLOR_PALETTE[0].hex);
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editColor, setEditColor] = useState(MARKER_COLOR_PALETTE[0].hex);
  const [copiedYt, setCopiedYt] = useState(false);

  const markers = project.project.markers ?? [];
  const indexed = useMemo(
    () =>
      buildMarkerIndex(
        markers,
        project.project.durationSec,
        project.project.fps,
        currentTimeSec,
        '',
        colorFilter,
      ),
    [markers, project.project.durationSec, project.project.fps, currentTimeSec, colorFilter],
  );

  const handleAddMarker = (e: React.FormEvent) => {
    e.preventDefault();
    const label = normalizeMarkerLabel(newLabel, markers.length + 1);
    addMarker(label, currentTimeSec, newColor);
    setNewLabel('');
  };

  const handleStartEdit = (id: string, label: string, color: string) => {
    setEditingId(id);
    setEditLabel(label);
    setEditColor(color || MARKER_COLOR_PALETTE[0].hex);
  };

  const handleSaveEdit = (id: string) => {
    updateMarker(id, {
      label: normalizeMarkerLabel(editLabel, 1),
      color: editColor,
    });
    setEditingId(null);
  };

  const handleCopyYoutubeChapters = async () => {
    const { text } = buildYoutubeChapters(project);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedYt(true);
      window.setTimeout(() => setCopiedYt(false), 1800);
    } catch {
      setCopiedYt(true);
      window.setTimeout(() => setCopiedYt(false), 1800);
    }
  };

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [bounds, setBounds] = useState<AnchoredPopoverBounds>(() =>
    computeAnchoredPopoverBounds({
      anchorRect: null,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
      preferredWidth: 390,
      preferredMaxHeight: 420,
      preferPlacement: 'above',
    }),
  );

  useEffect(() => {
    const updatePosition = () => {
      const rect = anchorRef?.current?.getBoundingClientRect() ?? null;
      setBounds(
        computeAnchoredPopoverBounds({
          anchorRect: rect,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredWidth: 390,
          preferredMaxHeight: 420,
          preferPlacement: 'above',
        }),
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingId) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, editingId, onClose]);

  const popoverNode = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Chapter Markers Manager"
      data-testid="markers-manager-panel"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${bounds.left}px`,
        maxWidth: `${bounds.maxWidth}px`,
        maxHeight: `${bounds.maxHeight}px`,
        ...(bounds.top !== undefined ? { top: `${bounds.top}px` } : { bottom: `${bounds.bottom}px` }),
      }}
      className="z-[95] w-[390px] flex flex-col rounded-xl glass-capsule border studio-border shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="h-9 px-3 border-b studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bookmark className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span className="text-[11.5px] font-semibold studio-text truncate">Chapter Markers</span>
          <span
            data-testid="markers-manager-count"
            className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded glass-well border studio-border studio-text-muted"
          >
            {markers.length}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="copy-yt-chapters-btn"
            onClick={() => void handleCopyYoutubeChapters()}
            className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium flex items-center gap-1"
            title="Copy YouTube chapter timestamps to clipboard"
          >
            {copiedYt ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy YT</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Chapter Markers"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Add Marker Bar */}
      <form
        onSubmit={handleAddMarker}
        className="px-2.5 py-2 border-b studio-border space-y-1.5 shrink-0"
      >
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            data-testid="new-marker-label-input"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={`Add marker @ ${formatMarkerTimecode(currentTimeSec, project.project.fps)}…`}
            maxLength={60}
            aria-label="New chapter marker label"
            className="flex-1 min-w-0 h-7 px-2 rounded-md glass-well border studio-border text-[11px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none focus:border-[var(--studio-accent)]"
          />
          <button
            type="submit"
            data-testid="add-custom-marker-btn"
            className="h-7 px-2.5 rounded-md studio-btn text-[10.5px] font-semibold flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3 h-3 studio-accent-text" />
            <span>Add</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="New marker color">
            {MARKER_COLOR_PALETTE.map((swatch) => {
              const selected = newColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => setNewColor(swatch.hex)}
                  aria-label={`New marker color ${swatch.label}`}
                  title={swatch.label}
                  className={`w-4 h-4 rounded-full flex items-center justify-center transition-transform ${
                    selected ? 'ring-2 ring-[var(--studio-accent)] scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: swatch.hex }}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Filter markers by color">
            <button
              type="button"
              data-testid="marker-filter-all"
              onClick={() => setColorFilter(null)}
              className={`h-5 px-1.5 rounded text-[9.5px] font-medium border transition-colors ${
                colorFilter === null
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text'
                  : 'glass-well studio-border studio-text-muted hover:studio-text'
              }`}
            >
              All
            </button>
            {MARKER_COLOR_PALETTE.map((swatch) => {
              const active = colorFilter?.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={`filter-${swatch.id}`}
                  type="button"
                  data-testid={`marker-filter-${swatch.id}`}
                  onClick={() => setColorFilter(active ? null : swatch.hex)}
                  aria-label={`Filter by ${swatch.label}`}
                  title={`Filter: ${swatch.label}`}
                  className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                    active
                      ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70'
                      : 'border-transparent hover:border-[var(--studio-border)]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: swatch.hex }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </form>

      {/* Scrollable Chronological List */}
      <div
        data-testid="markers-manager-list"
        className="flex-1 overflow-y-auto p-2 space-y-1"
      >
        {indexed.length === 0 ? (
          <div className="py-6 text-center text-[11px] studio-text-muted">
            No markers match this filter.
          </div>
        ) : (
          indexed.map(({ marker, index, timecode, durationSec, isActive }) => {
            const isEditing = editingId === marker.id;
            const markerColor = marker.color || MARKER_COLOR_PALETTE[0].hex;

            if (isEditing) {
              return (
                <div
                  key={marker.id}
                  data-testid={`marker-row-${marker.id}`}
                  className="p-2 rounded-lg glass-well border border-[var(--studio-accent)]/60 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      data-testid={`edit-marker-input-${marker.id}`}
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveEdit(marker.id);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      autoFocus
                      maxLength={60}
                      aria-label="Edit marker label"
                      className="flex-1 min-w-0 h-6 px-2 rounded glass-well border studio-border text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
                    />
                    <button
                      type="button"
                      data-testid={`save-marker-${marker.id}`}
                      onClick={() => handleSaveEdit(marker.id)}
                      className="h-6 px-2 rounded studio-btn text-[10px] font-semibold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel edit"
                      className="h-6 w-6 rounded studio-ghost flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9.5px] studio-text-muted">Tag:</span>
                    {MARKER_COLOR_PALETTE.map((swatch) => {
                      const activeSwatch = editColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={`edit-${swatch.id}`}
                          type="button"
                          data-testid={`edit-color-${swatch.id}`}
                          onClick={() => setEditColor(swatch.hex)}
                          aria-label={`Set color to ${swatch.label}`}
                          title={swatch.label}
                          className={`w-4 h-4 rounded-full flex items-center justify-center ${
                            activeSwatch ? 'ring-2 ring-[var(--studio-accent)]' : 'opacity-75 hover:opacity-100'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: swatch.hex }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={marker.id}
                data-testid={`marker-row-${marker.id}`}
                data-active={isActive ? 'true' : 'false'}
                className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70'
                    : 'glass-well studio-border hover:border-[var(--studio-accent)]/40'
                }`}
              >
                <button
                  type="button"
                  data-testid={`seek-marker-${marker.id}`}
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentTimeSec(marker.timeSec);
                  }}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  title={`Seek to ${marker.label} (${timecode})`}
                >
                  <span
                    className="w-2.5 h-2.5 rotate-45 rounded-[2px] shrink-0"
                    style={{ backgroundColor: markerColor }}
                  />
                  <span className="text-[9.5px] font-mono tabular-nums studio-text-muted shrink-0">
                    {String(index).padStart(2, '0')}
                  </span>
                  <span className="text-[11px] font-medium studio-text truncate flex-1">
                    {marker.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums studio-accent-text shrink-0">
                    {timecode}
                  </span>
                  <span className="text-[9.5px] font-mono tabular-nums studio-text-muted shrink-0 w-9 text-right">
                    {durationSec.toFixed(1)}s
                  </span>
                </button>

                <button
                  type="button"
                  data-testid={`edit-marker-${marker.id}`}
                  onClick={() => handleStartEdit(marker.id, marker.label, markerColor)}
                  aria-label={`Edit marker ${marker.label}`}
                  title="Rename or recolor marker"
                  className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0 opacity-75 group-hover:opacity-100"
                >
                  <Pencil className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  data-testid={`delete-marker-${marker.id}`}
                  onClick={() => removeMarker(marker.id)}
                  aria-label={`Delete marker ${marker.label}`}
                  title="Delete marker"
                  className="h-5 w-5 rounded studio-ghost hover:text-rose-500 flex items-center justify-center shrink-0 opacity-75 group-hover:opacity-100"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(popoverNode, document.body);
  }
  return popoverNode;
};
