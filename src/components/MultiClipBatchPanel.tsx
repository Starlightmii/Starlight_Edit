import React, { useMemo, useState } from 'react';
import {
  AlignEndHorizontal,
  AlignStartHorizontal,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  formatTimecode,
  type Clip,
  type TransitionType,
} from '../schema/projectSchema';
import { TRANSITION_PRESETS } from '../engine/transitions';
import {
  alignSelectedClips,
  batchPatchSelectedClips,
  matchSelectedClipsDuration,
  sequenceSelectedClipsBackToBack,
  summarizeClipSelection,
} from '../utils/batchClipOps';

const LABEL_SWATCHES: Array<{
  id: NonNullable<Clip['labelColor']>;
  label: string;
  swatchClass: string;
}> = [
  { id: 'cyan', label: 'Cyan', swatchClass: 'bg-cyan-400' },
  { id: 'violet', label: 'Violet', swatchClass: 'bg-violet-400' },
  { id: 'amber', label: 'Amber', swatchClass: 'bg-amber-400' },
  { id: 'emerald', label: 'Emerald', swatchClass: 'bg-emerald-400' },
  { id: 'rose', label: 'Rose', swatchClass: 'bg-rose-400' },
  { id: 'indigo', label: 'Indigo', swatchClass: 'bg-indigo-400' },
];

const DURATION_PRESETS = [2, 4, 6, 8];
const SPEED_PRESETS = [0.5, 1, 1.5, 2];
const GAIN_PRESETS = [-12, -6, 0, 3, 6];

export const MultiClipBatchPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedTrackId = useEditorStore((s) => s.selectedTrackId);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const selectClip = useEditorStore((s) => s.selectClip);
  const applyBatchClipTransform = useEditorStore((s) => s.applyBatchClipTransform);
  const deleteSelectedClips = useEditorStore((s) => s.deleteSelectedClips);

  const summary = useMemo(
    () => summarizeClipSelection(project, selectedClipIds),
    [project, selectedClipIds],
  );

  const [batchOpacity, setBatchOpacity] = useState(1);
  const [batchScale, setBatchScale] = useState(1);
  const [batchGainDb, setBatchGainDb] = useState(0);
  const [batchBlend, setBatchBlend] = useState<NonNullable<Clip['blendMode']>>('normal');
  const [batchTransition, setBatchTransition] = useState<TransitionType | 'none'>('none');
  const [feedback, setFeedback] = useState<string | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 1600);
  };

  const allDisabled = summary.count > 0 && summary.disabledCount === summary.count;
  const fps = project.project.fps;

  const focusPrimaryClip = () => {
    const primary = summary.items.find((item) => item.clip.id === selectedClipId) ?? summary.items[0];
    if (primary) {
      selectClip(primary.track.id, primary.clip.id);
    } else {
      selectClip(selectedTrackId, selectedClipId);
    }
  };

  return (
    <div className="space-y-4" data-testid="multi-clip-batch-panel">
      {/* Selection Summary Header */}
      <section className="glass-well rounded-lg p-2.5 border studio-border space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Layers className="w-3.5 h-3.5 studio-accent-text shrink-0" />
            <span className="font-display text-xs font-semibold studio-text truncate">
              {summary.count} Clips Selected
            </span>
          </div>
          <button
            type="button"
            data-testid="batch-focus-primary-btn"
            onClick={focusPrimaryClip}
            className="h-6 px-2 rounded studio-btn text-[10px] font-medium whitespace-nowrap shrink-0"
          >
            Focus Primary
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          <div className="rounded px-2 py-1 border studio-border">
            <div className="studio-text-muted text-[9px] uppercase tracking-wider">Tracks</div>
            <div className="font-mono tabular-nums studio-text font-semibold">
              {summary.trackIds.length}
            </div>
          </div>
          <div className="rounded px-2 py-1 border studio-border">
            <div className="studio-text-muted text-[9px] uppercase tracking-wider">Span</div>
            <div className="font-mono tabular-nums studio-text font-semibold">
              {summary.spanSec.toFixed(1)}s
            </div>
          </div>
          <div className="rounded px-2 py-1 border studio-border">
            <div className="studio-text-muted text-[9px] uppercase tracking-wider">Avg Dur</div>
            <div className="font-mono tabular-nums studio-text font-semibold">
              {summary.avgDurationSec.toFixed(1)}s
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums studio-text-muted">
          <span>
            {formatTimecode(summary.minStartSec, fps)} → {formatTimecode(summary.maxEndSec, fps)}
          </span>
          {feedback && (
            <span className="studio-accent-text font-sans font-medium truncate">{feedback}</span>
          )}
        </div>
      </section>

      {/* Timeline Alignment & Pacing */}
      <section className="space-y-2 pt-1 border-t studio-border">
        <div className="flex items-center justify-between">
          <span className="font-display text-xs font-semibold studio-text">
            Alignment &amp; Pacing
          </span>
          <span className="text-[10px] studio-text-muted font-mono">1-Step Undo</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="batch-align-left"
            onClick={() => {
              applyBatchClipTransform((proj, ids) => alignSelectedClips(proj, ids, 'left'));
              flash('Aligned starts');
            }}
            className="h-7 px-1.5 rounded-md studio-btn text-[10px] font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <AlignStartHorizontal className="w-3 h-3 shrink-0" />
            <span>Start</span>
          </button>
          <button
            type="button"
            data-testid="batch-align-right"
            onClick={() => {
              applyBatchClipTransform((proj, ids) => alignSelectedClips(proj, ids, 'right'));
              flash('Aligned ends');
            }}
            className="h-7 px-1.5 rounded-md studio-btn text-[10px] font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <AlignEndHorizontal className="w-3 h-3 shrink-0" />
            <span>End</span>
          </button>
          <button
            type="button"
            data-testid="batch-align-playhead"
            onClick={() => {
              applyBatchClipTransform((proj, ids) =>
                alignSelectedClips(proj, ids, 'playhead', currentTimeSec),
              );
              flash('Moved to playhead');
            }}
            className="h-7 px-1.5 rounded-md studio-btn text-[10px] font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Crosshair className="w-3 h-3 shrink-0" />
            <span>Playhead</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="batch-sequence-btn"
          onClick={() => {
            applyBatchClipTransform((proj, ids) => sequenceSelectedClipsBackToBack(proj, ids, 0));
            flash('Sequenced back-to-back');
          }}
          className="w-full h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium flex items-center justify-center gap-1.5"
        >
          <Link2 className="w-3.5 h-3.5 studio-accent-text" />
          <span>Sequence Back-to-Back (Close Gaps)</span>
        </button>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] studio-text-muted">
            <span>Uniform Duration</span>
            <span className="font-mono">Match All</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {DURATION_PRESETS.map((dur) => (
              <button
                key={dur}
                type="button"
                data-testid={`batch-dur-${dur}`}
                onClick={() => {
                  applyBatchClipTransform((proj, ids) => matchSelectedClipsDuration(proj, ids, dur));
                  flash(`Matched ${dur}s`);
                }}
                className="h-6 rounded studio-btn text-[10px] font-mono tabular-nums"
              >
                {dur}s
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Color Label Tagging */}
      <section className="space-y-2 pt-3 border-t studio-border">
        <div className="flex items-center justify-between">
          <span className="font-display text-xs font-semibold studio-text">Clip Color Labels</span>
          <button
            type="button"
            data-testid="batch-label-clear"
            onClick={() => {
              applyBatchClipTransform((proj, ids) =>
                batchPatchSelectedClips(proj, ids, { labelColor: null }),
              );
              flash('Cleared labels');
            }}
            className="text-[10px] studio-text-muted hover:studio-text flex items-center gap-0.5"
          >
            <X className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {LABEL_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              data-testid={`batch-label-${sw.id}`}
              aria-label={`Tag selected clips ${sw.label}`}
              title={`Tag ${summary.count} clips ${sw.label}`}
              onClick={() => {
                applyBatchClipTransform((proj, ids) =>
                  batchPatchSelectedClips(proj, ids, { labelColor: sw.id }),
                );
                flash(`Tagged ${sw.label}`);
              }}
              className="h-7 rounded-md studio-btn flex items-center justify-center"
            >
              <span className={`w-3.5 h-3.5 rounded-full ${sw.swatchClass} ring-1 ring-black/20`} />
            </button>
          ))}
        </div>
      </section>

      {/* Visual Batch Properties */}
      {summary.hasVisual && (
        <section className="space-y-3 pt-3 border-t studio-border">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-semibold studio-text">Visual Batch</span>
            <button
              type="button"
              data-testid="batch-clear-fx-btn"
              onClick={() => {
                applyBatchClipTransform((proj, ids) =>
                  batchPatchSelectedClips(proj, ids, { clearEffects: true }),
                );
                flash('Cleared VFX');
              }}
              className="h-5 px-2 rounded studio-btn text-[10px] flex items-center gap-1"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>Clear FX</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="batch-opacity-slider" className="studio-text-muted">
                Batch Opacity
              </label>
              <span className="font-mono tabular-nums studio-text">
                {Math.round(batchOpacity * 100)}%
              </span>
            </div>
            <input
              id="batch-opacity-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={batchOpacity}
              onChange={(e) => {
                const v = Number(e.target.value);
                setBatchOpacity(v);
                applyBatchClipTransform((proj, ids) =>
                  batchPatchSelectedClips(proj, ids, { opacity: v }),
                );
              }}
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="batch-scale-slider" className="studio-text-muted">
                Batch Scale
              </label>
              <span className="font-mono tabular-nums studio-text">{batchScale.toFixed(2)}×</span>
            </div>
            <input
              id="batch-scale-slider"
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={batchScale}
              onChange={(e) => {
                const v = Number(e.target.value);
                setBatchScale(v);
                applyBatchClipTransform((proj, ids) =>
                  batchPatchSelectedClips(proj, ids, { scale: v }),
                );
              }}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="text-[10px] studio-text-muted">Playback Speed</div>
            <div className="grid grid-cols-4 gap-1">
              {SPEED_PRESETS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  data-testid={`batch-speed-${spd}`}
                  onClick={() => {
                    applyBatchClipTransform((proj, ids) =>
                      batchPatchSelectedClips(proj, ids, { speed: spd }),
                    );
                    flash(`Speed ${spd}×`);
                  }}
                  className="h-6 rounded studio-btn text-[10px] font-mono tabular-nums"
                >
                  {spd}×
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1 min-w-0">
              <label htmlFor="batch-blend-select" className="block text-[10px] studio-text-muted">
                Blend Mode
              </label>
              <select
                id="batch-blend-select"
                value={batchBlend}
                onChange={(e) => {
                  const mode = e.target.value as NonNullable<Clip['blendMode']>;
                  setBatchBlend(mode);
                  applyBatchClipTransform((proj, ids) =>
                    batchPatchSelectedClips(proj, ids, { blendMode: mode }),
                  );
                  flash(`Blend ${mode}`);
                }}
                className="w-full h-7 px-2 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              >
                <option value="normal">Normal</option>
                <option value="screen">Screen</option>
                <option value="add">Additive</option>
                <option value="multiply">Multiply</option>
                <option value="overlay">Overlay</option>
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label htmlFor="batch-trans-select" className="block text-[10px] studio-text-muted">
                Out Transition
              </label>
              <select
                id="batch-trans-select"
                value={batchTransition}
                onChange={(e) => {
                  const val = e.target.value as TransitionType | 'none';
                  setBatchTransition(val);
                  applyBatchClipTransform((proj, ids) =>
                    batchPatchSelectedClips(proj, ids, {
                      transitionOut: val === 'none' ? null : { type: val, durationSec: 0.65 },
                    }),
                  );
                  flash(val === 'none' ? 'Cleared transitions' : `Transition: ${val}`);
                }}
                className="w-full h-7 px-2 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              >
                <option value="none">None</option>
                {TRANSITION_PRESETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      )}

      {/* Audio Batch Properties */}
      {summary.hasAudio && (
        <section className="space-y-2.5 pt-3 border-t studio-border">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-semibold studio-text">Audio Batch Gain</span>
            <span className="font-mono tabular-nums text-[11px] studio-text">
              {batchGainDb > 0 ? `+${batchGainDb}` : batchGainDb} dB
            </span>
          </div>
          <input
            aria-label="Batch audio gain"
            type="range"
            min={-24}
            max={12}
            step={0.5}
            value={batchGainDb}
            onChange={(e) => {
              const v = Number(e.target.value);
              setBatchGainDb(v);
              applyBatchClipTransform((proj, ids) =>
                batchPatchSelectedClips(proj, ids, { gainDb: v }),
              );
            }}
            className="w-full"
          />
          <div className="grid grid-cols-5 gap-1">
            {GAIN_PRESETS.map((db) => (
              <button
                key={db}
                type="button"
                onClick={() => {
                  setBatchGainDb(db);
                  applyBatchClipTransform((proj, ids) =>
                    batchPatchSelectedClips(proj, ids, { gainDb: db }),
                  );
                  flash(`Audio ${db > 0 ? `+${db}` : db} dB`);
                }}
                className="h-6 rounded studio-btn text-[10px] font-mono tabular-nums"
              >
                {db > 0 ? `+${db}` : db}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Enable / Disable & Ripple Delete */}
      <section className="grid grid-cols-2 gap-1.5 pt-3 border-t studio-border">
        <button
          type="button"
          data-testid="batch-toggle-disable-btn"
          onClick={() => {
            applyBatchClipTransform((proj, ids) =>
              batchPatchSelectedClips(proj, ids, { disabled: !allDisabled }),
            );
            flash(allDisabled ? 'Enabled all' : 'Disabled all');
          }}
          className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          {allDisabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{allDisabled ? 'Enable All' : 'Disable All'}</span>
        </button>

        <button
          type="button"
          data-testid="batch-ripple-delete-btn"
          onClick={() => deleteSelectedClips(true)}
          className="h-7 px-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[10.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete ({summary.count})</span>
        </button>
      </section>
    </div>
  );
};
