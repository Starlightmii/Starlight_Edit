import React, { useState } from 'react';
import {
  Camera,
  Check,
  Columns2,
  Contrast,
  Download,
  Rows2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { summarizeGradeDelta, type StillWipeMode } from '../utils/referenceStills';

const WIPE_MODES: Array<{
  id: StillWipeMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'vertical', label: 'V-Wipe', icon: Columns2 },
  { id: 'horizontal', label: 'H-Wipe', icon: Rows2 },
  { id: 'difference', label: 'Diff', icon: Contrast },
];

/**
 * DaVinci-style Reference Stills Gallery & Cross-Scene Shot-Match Panel.
 * Lets colorists grab live WebGL2 frames with full MasterGrade snapshots,
 * compare any still side-by-side against the live Program Monitor via draggable
 * vertical/horizontal/difference wipe, and apply a still's grade in one click.
 */
export const ReferenceStillsPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const referenceStills = useEditorStore((s) => s.referenceStills);
  const activeStillId = useEditorStore((s) => s.activeStillId);
  const stillWipeMode = useEditorStore((s) => s.stillWipeMode);
  const grabReferenceStill = useEditorStore((s) => s.grabReferenceStill);
  const setActiveStillId = useEditorStore((s) => s.setActiveStillId);
  const setStillWipeMode = useEditorStore((s) => s.setStillWipeMode);
  const applyReferenceStillGrade = useEditorStore((s) => s.applyReferenceStillGrade);
  const removeReferenceStillById = useEditorStore((s) => s.removeReferenceStillById);
  const clearReferenceStills = useEditorStore((s) => s.clearReferenceStills);

  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const handleGrabStill = () => {
    const activeMarker = [...(project.project.markers ?? [])]
      .sort((a, b) => a.timeSec - b.timeSec)
      .filter((m) => m.timeSec <= useEditorStore.getState().currentTimeSec + 0.05)
      .pop();
    const still = grabReferenceStill(
      activeMarker ? activeMarker.label.trim() : undefined,
    );
    if (still) {
      flashNotice(`Grabbed ${still.label} (${still.timecode})`);
    } else {
      flashNotice('Monitor frame not ready yet');
    }
  };

  const handleDownloadStill = (label: string, dataUrl: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'reference-still'}.jpg`;
    a.click();
    flashNotice(`Saved ${label}`);
  };

  return (
    <div className="space-y-2 pt-2 border-t studio-border" data-testid="reference-stills-panel">
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-xs font-semibold studio-text whitespace-nowrap">
            Reference Stills
          </span>
          {referenceStills.length > 0 && (
            <span className="text-[9.5px] font-mono tabular-nums studio-text-muted">
              ({referenceStills.length})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="grab-still-btn"
            onClick={handleGrabStill}
            title="Grab current Cinema Monitor frame & grade snapshot for shot matching"
            className="h-6 px-2 rounded btn-luminous text-[10.5px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Camera className="w-3 h-3 shrink-0" />
            <span>Grab Still</span>
          </button>
          {referenceStills.length > 0 && (
            <button
              type="button"
              data-testid="clear-stills-btn"
              onClick={() => {
                clearReferenceStills();
                flashNotice('Cleared reference gallery');
              }}
              title="Clear all grabbed stills"
              className="h-6 px-1.5 rounded studio-ghost text-[10px] whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Active Wipe Mode Controls */}
      {activeStillId && (
        <div
          data-testid="still-wipe-controls"
          className="p-1.5 rounded-lg glass-well border border-[var(--studio-accent)]/50 flex items-center justify-between gap-1"
        >
          <div className="flex items-center gap-0.5">
            {WIPE_MODES.map((m) => {
              const Icon = m.icon;
              const selected = stillWipeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`still-wipe-mode-${m.id}`}
                  aria-pressed={selected}
                  onClick={() => setStillWipeMode(m.id)}
                  className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
                    selected ? 'studio-accent-active' : 'studio-ghost'
                  }`}
                >
                  <Icon className="w-2.5 h-2.5 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            data-testid="still-wipe-exit-btn"
            onClick={() => setActiveStillId(null)}
            aria-label="Exit reference still wipe"
            title="Exit Reference Wipe"
            className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {notice && (
        <div
          data-testid="reference-stills-notice"
          className="text-[9.5px] font-mono studio-accent-text leading-tight"
        >
          {notice}
        </div>
      )}

      {/* Gallery Grid or Compact Empty Prompt */}
      {referenceStills.length === 0 ? (
        <div className="px-2.5 py-2 rounded-lg glass-well border studio-border text-[10px] studio-text-muted leading-snug">
          Grab any frame to compare color &amp; exposure side-by-side across scenes or copy its grade in one click.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5" data-testid="reference-stills-grid">
          {referenceStills.map((still, idx) => {
            const isWiping = activeStillId === still.id;
            const delta = summarizeGradeDelta(still.gradeSnapshot, project.masterGrade);

            return (
              <div
                key={still.id}
                data-testid={`reference-still-card-${idx}`}
                className={`rounded-lg overflow-hidden border transition-all ${
                  isWiping
                    ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-[var(--studio-accent)]/10'
                    : 'glass-well studio-border hover:border-[var(--studio-accent)]/50'
                }`}
              >
                {/* Clickable 16:9 Still Preview -> toggles live Cinema Monitor Wipe */}
                <button
                  type="button"
                  data-testid={`reference-still-wipe-btn-${idx}`}
                  aria-pressed={isWiping}
                  onClick={() => setActiveStillId(isWiping ? null : still.id)}
                  title={isWiping ? 'Stop Monitor Wipe Compare' : 'Compare against live monitor (Wipe)'}
                  className="relative block w-full aspect-video bg-black overflow-hidden text-left group"
                >
                  <img
                    src={still.dataUrl}
                    alt={`${still.label} reference frame`}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8.5px] font-mono tabular-nums text-zinc-100">
                    {still.timecode}
                  </span>
                  {isWiping && (
                    <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-[var(--studio-accent)] text-[var(--studio-cta-text)] text-[8px] font-mono font-bold uppercase shadow">
                      Wipe
                    </span>
                  )}
                </button>

                {/* Still Metadata + Quick Shot-Match Actions */}
                <div className="p-1.5 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold studio-text truncate">
                      {still.label}
                    </span>
                  </div>
                  <div
                    data-testid={`reference-still-delta-${idx}`}
                    className={`text-[8.5px] font-mono truncate flex items-center gap-0.5 ${
                      delta.isMatch ? 'text-emerald-500' : 'studio-text-muted'
                    }`}
                  >
                    {delta.isMatch && <Check className="w-2.5 h-2.5 shrink-0" />}
                    <span className="truncate">{delta.label}</span>
                  </div>
                  <div className="flex items-center justify-between gap-0.5 pt-0.5">
                    <button
                      type="button"
                      data-testid={`reference-still-apply-btn-${idx}`}
                      onClick={() => {
                        applyReferenceStillGrade(still.id);
                        flashNotice(`Matched grade from ${still.label}`);
                      }}
                      title="Apply this still's Master Color Grade to current project"
                      className="h-5 px-1.5 rounded studio-btn text-[9px] font-medium flex items-center gap-0.5 whitespace-nowrap"
                    >
                      <Sparkles className="w-2.5 h-2.5 studio-accent-text shrink-0" />
                      <span>Match</span>
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadStill(still.label, still.dataUrl)}
                        aria-label={`Download ${still.label}`}
                        title="Download reference JPEG"
                        className="h-5 w-5 rounded studio-ghost flex items-center justify-center"
                      >
                        <Download className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        data-testid={`reference-still-delete-btn-${idx}`}
                        onClick={() => removeReferenceStillById(still.id)}
                        aria-label={`Delete ${still.label}`}
                        title="Delete still"
                        className="h-5 w-5 rounded studio-ghost hover:text-rose-500 flex items-center justify-center"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
