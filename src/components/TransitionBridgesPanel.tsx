import React, { useMemo, useState } from 'react';
import { Eye, Layers, Sparkles, Trash2 } from 'lucide-react';
import { TRANSITION_PRESETS } from '../engine/transitions';
import type { TransitionType } from '../schema/projectSchema';
import { useEditorStore } from '../store/editorStore';
import {
  TRANSITION_DURATION_PRESETS,
  applyTransitionToClipSafe,
  applyTransitionToTrackCuts,
  clearTransitionFromClip,
  clearTransitionsOnTrack,
  computeTransitionPreviewSeekSec,
  findTrackCutSeams,
  resolveActiveBridgeTrack,
} from '../utils/transitionOps';
import { TransitionBridgeArtwork } from './StudioIcons';

const BRIDGE_GRADIENTS: Record<string, string> = {
  liquid_prism_sweep: 'linear-gradient(90deg, #1e293b 0%, #38bdf8 45%, #a855f7 55%, #1e293b 100%)',
  neural_warp_tunnel: 'linear-gradient(90deg, #0f172a 0%, #6366f1 50%, #0f172a 100%)',
  aurora_eclipse_bloom: 'linear-gradient(90deg, #064e3b 0%, #34d399 50%, #0284c7 100%)',
  crt_glitch_degauss: 'linear-gradient(90deg, #18181b 0%, #f59e0b 48%, #ef4444 54%, #18181b 100%)',
  crt_beam_to_prism: 'linear-gradient(90deg, #451a03 0%, #fde68a 50%, #ec4899 100%)',
  starlight_supernova_iris: 'radial-gradient(circle at 50% 50%, #ffffff 0%, #818cf8 40%, #09090b 85%)',
  whip_pan_blur: 'linear-gradient(90deg, #27272a 0%, #e4e4e7 50%, #27272a 100%)',
};

function formatShortTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return mins > 0 ? `${mins}:${rem.toFixed(1).padStart(4, '0')}` : `${rem.toFixed(1)}s`;
}

export const TransitionBridgesPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const selectedTrackId = useEditorStore((s) => s.selectedTrackId);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const [durationSec, setDurationSec] = useState<number>(0.8);
  const [seamsExpanded, setSeamsExpanded] = useState<boolean>(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const selectedContext = useMemo(() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) return { track, clip };
    }
    return null;
  }, [project.tracks, selectedClipId]);

  const targetVisualClip =
    selectedContext && selectedContext.track.kind === 'visual' ? selectedContext.clip : null;
  const targetVisualTrack =
    selectedContext && selectedContext.track.kind === 'visual' ? selectedContext.track : null;

  const activeTrack = useMemo(
    () => targetVisualTrack ?? resolveActiveBridgeTrack(project, selectedTrackId),
    [project, selectedTrackId, targetVisualTrack],
  );

  const seams = useMemo(
    () => (activeTrack ? findTrackCutSeams(project, activeTrack.id) : []),
    [project, activeTrack],
  );

  const bridgedCount = seams.filter((s) => s.activeTransition !== null).length;
  const fps = project.project.fps || 30;
  const durationFrames = Math.max(1, Math.round(durationSec * fps));

  const activeClipPresetName = targetVisualClip?.transitionOut
    ? TRANSITION_PRESETS.find((t) => t.id === targetVisualClip.transitionOut?.type)?.name ??
      targetVisualClip.transitionOut.type
    : null;

  const handleApplyToClip = (type: TransitionType, name: string) => {
    if (!targetVisualClip) return;
    const res = applyTransitionToClipSafe(project, targetVisualClip.id, type, durationSec);
    if (!res) return;
    commitProject(res.project);
    setStatusMsg(`Applied ${name} (${res.appliedDurationSec.toFixed(1)}s)`);
  };

  const handleApplyToTrack = (type: TransitionType, name: string) => {
    if (!activeTrack) return;
    const res = applyTransitionToTrackCuts(project, activeTrack.id, type, durationSec);
    if (res.appliedCount === 0) return;
    commitProject(res.project);
    setStatusMsg(`Bridged ${res.appliedCount} cuts with ${name}`);
  };

  const handleClearClip = () => {
    if (!targetVisualClip?.transitionOut) return;
    const next = clearTransitionFromClip(project, targetVisualClip.id);
    commitProject(next);
    setStatusMsg('Removed clip bridge');
  };

  const handleClearTrack = () => {
    if (!activeTrack) return;
    const res = clearTransitionsOnTrack(project, activeTrack.id);
    if (res.clearedCount === 0) return;
    commitProject(res.project);
    setStatusMsg(`Cleared ${res.clearedCount} bridges on track`);
  };

  const handlePreviewClipCut = () => {
    if (!targetVisualClip) return;
    const cutSec = targetVisualClip.startSec + targetVisualClip.durationSec;
    const dur = targetVisualClip.transitionOut?.durationSec ?? durationSec;
    setCurrentTimeSec(computeTransitionPreviewSeekSec(cutSec, dur));
  };

  return (
    <div
      data-testid="transition-bridges-panel"
      className="flex-1 flex flex-col min-h-0"
    >
      {/* Top Controls: Target Clip + Duration + Track Cut Seams */}
      <div className="p-2.5 border-b studio-border space-y-2 shrink-0">
        {/* Target Clip Summary */}
        <div className="p-2 rounded-lg glass-well border studio-border space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-mono uppercase studio-text-muted shrink-0">
              Target
            </span>
            <span
              data-testid="bridge-target-clip"
              className="text-[10.5px] font-medium studio-text truncate"
            >
              {targetVisualClip
                ? targetVisualClip.name || targetVisualClip.id
                : 'Click a visual clip or seam'}
            </span>
          </div>

          {targetVisualClip && (
            <div className="flex items-center justify-between gap-1 pt-0.5">
              {targetVisualClip.transitionOut ? (
                <span
                  data-testid="bridge-active-badge"
                  className="text-[9.5px] font-mono studio-accent-text font-semibold truncate"
                >
                  {activeClipPresetName} · {targetVisualClip.transitionOut.durationSec.toFixed(1)}s
                </span>
              ) : (
                <span
                  data-testid="bridge-active-badge"
                  className="text-[9.5px] font-mono studio-text-muted"
                >
                  Hard cut (no bridge)
                </span>
              )}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="bridge-preview-clip-btn"
                  onClick={handlePreviewClipCut}
                  title="Seek playhead to outgoing cut seam to preview transition"
                  className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-0.5"
                >
                  <Eye className="w-2.5 h-2.5" />
                  <span>Cut</span>
                </button>
                {targetVisualClip.transitionOut && (
                  <button
                    type="button"
                    data-testid="bridge-clear-clip-btn"
                    onClick={handleClearClip}
                    aria-label="Clear clip transition"
                    title="Remove transition from selected clip"
                    className="h-5 w-5 rounded studio-ghost hover:text-rose-400 flex items-center justify-center"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Duration Control: Presets + Fine Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span className="studio-text-muted uppercase">Bridge Span</span>
            <span
              data-testid="bridge-duration-readout"
              className="studio-accent-text font-semibold tabular-nums"
            >
              {durationSec.toFixed(1)}s · {durationFrames}f
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1" role="group" aria-label="Transition duration presets">
            {TRANSITION_DURATION_PRESETS.map((presetSec) => {
              const active = Math.abs(durationSec - presetSec) < 0.04;
              return (
                <button
                  key={presetSec}
                  type="button"
                  data-testid={`bridge-dur-${presetSec}`}
                  aria-pressed={active}
                  onClick={() => setDurationSec(presetSec)}
                  className={`h-5 rounded text-[9.5px] font-mono tabular-nums transition-colors ${
                    active ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  {presetSec}s
                </button>
              );
            })}
          </div>
          <input
            type="range"
            data-testid="bridge-dur-slider"
            aria-label="Bridge transition duration seconds"
            min={0.2}
            max={2.4}
            step={0.1}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {/* Active Track Seams Quick Navigator */}
        {activeTrack && seams.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => setSeamsExpanded((v) => !v)}
                className="flex items-center gap-1 min-w-0 text-[10px] font-mono studio-text-muted hover:studio-text"
              >
                <Layers className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">{activeTrack.name ?? activeTrack.id}</span>
                <span
                  data-testid="bridge-seams-count"
                  className="shrink-0 studio-accent-text font-semibold"
                >
                  {bridgedCount}/{seams.length}
                </span>
              </button>
              {bridgedCount > 0 && (
                <button
                  type="button"
                  data-testid="bridge-clear-track-btn"
                  onClick={handleClearTrack}
                  className="text-[9.5px] font-mono studio-text-muted hover:text-rose-400 shrink-0"
                >
                  Clear All
                </button>
              )}
            </div>

            {seamsExpanded && (
              <div
                data-testid="bridge-seams-list"
                className="max-h-[78px] overflow-y-auto space-y-1 pr-0.5"
              >
                {seams.map((seam) => {
                  const isSelected = targetVisualClip?.id === seam.clipId;
                  const shortBridge = seam.activeTransition
                    ? TRANSITION_PRESETS.find((t) => t.id === seam.activeTransition?.type)?.name.split(' ')[0] ??
                      'Bridge'
                    : null;
                  return (
                    <button
                      key={seam.clipId}
                      type="button"
                      data-testid={`bridge-seam-${seam.index}`}
                      onClick={() => {
                        selectClip(seam.trackId, seam.clipId);
                        const dur = seam.activeTransition?.durationSec ?? durationSec;
                        setCurrentTimeSec(computeTransitionPreviewSeekSec(seam.cutSec, dur));
                      }}
                      className={`w-full h-5 px-1.5 rounded text-[9.5px] font-mono flex items-center justify-between gap-1 border transition-colors ${
                        isSelected
                          ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text'
                          : 'glass-well studio-border studio-text-secondary hover:border-[var(--studio-accent)]/45'
                      }`}
                    >
                      <span className="truncate">
                        #{seam.index} @ {formatShortTime(seam.cutSec)}
                      </span>
                      <span
                        className={`shrink-0 ${
                          shortBridge ? 'studio-accent-text font-semibold' : 'opacity-65'
                        }`}
                      >
                        {shortBridge
                          ? `${shortBridge} ${seam.activeTransition?.durationSec.toFixed(1)}s`
                          : 'Cut'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {statusMsg && (
          <div
            data-testid="bridge-status-msg"
            className="text-[10px] font-mono px-2 py-1 rounded glass-well border studio-border studio-accent-text truncate"
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* Scrollable Bridge Transition Presets */}
      <div
        data-testid="bridge-presets-list"
        className="flex-1 overflow-y-auto p-2.5 space-y-2"
      >
        {TRANSITION_PRESETS.map((tr) => {
          const isActiveOnClip = targetVisualClip?.transitionOut?.type === tr.id;
          return (
            <div
              key={tr.id}
              data-testid={`bridge-card-${tr.id}`}
              className={`p-2 rounded-lg glass-well border space-y-1.5 transition-all ${
                isActiveOnClip
                  ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]/45'
                  : 'studio-border hover:border-[var(--studio-accent)]/50'
              }`}
            >
              <TransitionBridgeArtwork
                transitionId={tr.id}
                gradient={
                  BRIDGE_GRADIENTS[tr.id] ??
                  'linear-gradient(90deg, #18181b, #ff5526, #18181b)'
                }
              />
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11.5px] font-semibold studio-text truncate">
                    {tr.name}
                  </span>
                  {isActiveOnClip && (
                    <span className="px-1 py-0.5 rounded bg-[var(--studio-accent)] text-[var(--studio-cta-text)] text-[8px] font-mono font-bold uppercase shrink-0">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[10px] studio-text-muted leading-snug line-clamp-2">
                  {tr.description}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 pt-0.5">
                <button
                  type="button"
                  data-testid={`bridge-apply-${tr.id}`}
                  disabled={!targetVisualClip}
                  onClick={() => handleApplyToClip(tr.id, tr.name)}
                  className="h-6 px-2 rounded-md btn-luminous text-[10px] font-semibold disabled:opacity-35 flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  <span>Clip {durationSec.toFixed(1)}s</span>
                </button>
                <button
                  type="button"
                  data-testid={`bridge-apply-track-${tr.id}`}
                  disabled={!activeTrack || seams.length === 0}
                  onClick={() => handleApplyToTrack(tr.id, tr.name)}
                  title={`Apply ${tr.name} (${durationSec.toFixed(1)}s) to all ${seams.length} seams on track`}
                  className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium disabled:opacity-35 whitespace-nowrap"
                >
                  All ({seams.length})
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
