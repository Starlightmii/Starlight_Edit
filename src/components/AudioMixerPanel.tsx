import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  AUDIO_MASTER_PRESETS,
  computeMixHeadroomAudit,
  detectActiveAudioMasterPreset,
} from '../utils/audioMastering';
import {
  computeAudioBusStates,
  computeStereoMeterLevels,
} from '../utils/audioMeters';
import { ParametricEqEditor } from './ParametricEqEditor';

/**
 * Multi-bus Audio Mixer & EBU R128 Loudness Mastering panel.
 * Displays real-time solo-aware per-bus meters, stereo master L/R VU bars,
 * True Peak headroom diagnostics, 4-band Parametric EQ, and sidechain ducking.
 */
export const AudioMixerPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const masterMuted = useEditorStore((s) => s.masterMuted);
  const lastRenderMetrics = useEditorStore((s) => s.lastRenderMetrics);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useEditorStore((s) => s.toggleTrackSolo);
  const updateTrackGain = useEditorStore((s) => s.updateTrackGain);
  const updateAudioMaster = useEditorStore((s) => s.updateAudioMaster);
  const commitProject = useEditorStore((s) => s.commitProject);

  const master = project.audioMaster;
  const sidechain = master.sidechainDuckBgmFromDialogue;
  const beatPulse = lastRenderMetrics?.beatPulse ?? 0.25;

  const stereo = useMemo(
    () => computeStereoMeterLevels(project, currentTimeSec, isPlaying, masterMuted),
    [project, currentTimeSec, isPlaying, masterMuted],
  );

  const busSnapshot = useMemo(
    () => computeAudioBusStates(project, currentTimeSec, isPlaying, masterMuted),
    [project, currentTimeSec, isPlaying, masterMuted],
  );

  const audit = useMemo(
    () =>
      computeMixHeadroomAudit(
        project,
        isPlaying && !masterMuted ? stereo.peakDb : null,
        isPlaying ? (beatPulse - 0.5) * 0.8 : 0,
      ),
    [project, isPlaying, masterMuted, stereo.peakDb, beatPulse],
  );

  const activePresetId = detectActiveAudioMasterPreset(master);

  const handleClearAllSolo = () => {
    const next = structuredClone(project);
    let changed = false;
    for (const t of next.tracks) {
      if (t.kind === 'audio' && t.solo) {
        t.solo = false;
        changed = true;
      }
    }
    if (changed) commitProject(next);
  };

  const handleUnmuteAll = () => {
    const next = structuredClone(project);
    let changed = false;
    for (const t of next.tracks) {
      if (t.kind === 'audio' && t.muted) {
        t.muted = false;
        changed = true;
      }
    }
    if (changed) commitProject(next);
  };

  const handleResetAllBusGains = () => {
    const next = structuredClone(project);
    let changed = false;
    for (const t of next.tracks) {
      if (t.kind === 'audio' && t.gainDb !== 0) {
        t.gainDb = 0;
        changed = true;
      }
    }
    if (changed) commitProject(next);
  };

  const complianceTone =
    audit.compliance === 'overload'
      ? 'text-rose-600 dark:text-rose-400'
      : audit.compliance === 'tight'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';

  const ComplianceIcon =
    audit.compliance === 'overload'
      ? ShieldAlert
      : audit.compliance === 'tight'
        ? AlertTriangle
        : CheckCircle2;

  const masterLeftPct = masterMuted
    ? 2
    : isPlaying
      ? Math.max(4, Math.round(stereo.leftNorm * 100))
      : Math.max(2, Math.round((busSnapshot.buses.some((b) => b.audible && b.activeAtPlayhead) ? 18 : 2)));
  const masterRightPct = masterMuted
    ? 2
    : isPlaying
      ? Math.max(4, Math.round(stereo.rightNorm * 100))
      : Math.max(2, Math.round((busSnapshot.buses.some((b) => b.audible && b.activeAtPlayhead) ? 16 : 2)));

  return (
    <div className="space-y-4" data-testid="audio-mixer-panel">
      {/* One-Click Broadcast Audio Mastering Presets */}
      <section className="space-y-2" data-testid="audio-master-presets">
        <div className="flex items-center justify-between">
          <span className="font-display text-xs font-semibold studio-text">Mastering Presets</span>
          <span className="text-[9.5px] font-mono studio-text-muted">EBU R128</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {AUDIO_MASTER_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`audio-preset-${preset.id}`}
                aria-pressed={isActive}
                onClick={() => updateAudioMaster(preset.patch)}
                className={`px-2 py-1.5 rounded-md border text-left transition-all ${
                  isActive
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 shadow-sm'
                    : 'studio-btn studio-border hover:border-[var(--studio-accent)]/60'
                }`}
              >
                <div className="text-[10.5px] font-semibold studio-text truncate">{preset.name}</div>
                <div className="text-[9px] font-mono studio-text-muted truncate mt-0.5">
                  {preset.spec}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Broadcast Loudness & True Peak Headroom Readout */}
      <section className="p-2.5 rounded-lg glass-well space-y-2.5 border studio-border">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-semibold studio-text whitespace-nowrap">
            EBU R128 Master
          </span>
          <span
            data-testid="mix-compliance-badge"
            className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold whitespace-nowrap ${complianceTone}`}
          >
            <ComplianceIcon className="w-3 h-3 shrink-0" />
            <span>{audit.statusLabel}</span>
          </span>
        </div>

        {/* Live Master L/R Stereo Bars */}
        <div className="space-y-1" data-testid="mixer-master-lr-bars">
          <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums studio-text-muted">
            <span className="flex items-center gap-1.5">
              <span>Master Out</span>
              {busSnapshot.duckingActive && (
                <span
                  className="text-amber-700 dark:text-amber-400 font-semibold"
                  data-testid="mixer-ducking-status"
                >
                  · Duck {busSnapshot.duckDb}dB
                </span>
              )}
            </span>
            <span className="studio-text font-semibold">
              {masterMuted
                ? 'MUTED'
                : isPlaying && stereo.leftNorm > 0
                  ? `${stereo.peakDb.toFixed(1)} dBFS`
                  : `${audit.projectedPeakDb.toFixed(1)} dBFS`}
            </span>
          </div>

          {[
            { ch: 'L', pct: masterLeftPct },
            { ch: 'R', pct: masterRightPct },
          ].map((row) => (
            <div key={row.ch} className="flex items-center gap-1.5">
              <span className="w-2.5 text-[8.5px] font-mono studio-text-muted">{row.ch}</span>
              <div className="flex-1 h-1.5 rounded-full bg-black/25 dark:bg-black/55 overflow-hidden">
                <div
                  style={{ width: `${row.pct}%` }}
                  className={`h-full transition-all duration-100 rounded-full ${
                    row.pct > 88
                      ? 'bg-rose-500'
                      : row.pct > 70
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                  }`}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 divide-x studio-border border-t pt-2 text-[10px] font-mono tabular-nums">
          <div className="pr-2 flex flex-col gap-0.5">
            <span className="studio-text-muted text-[9px] uppercase">Est. Mix</span>
            <span className="studio-text font-semibold whitespace-nowrap">
              {audit.estimatedLufs.toFixed(1)} LUFS
            </span>
          </div>
          <div className="pl-2.5 flex flex-col gap-0.5">
            <span className="studio-text-muted text-[9px] uppercase">Headroom</span>
            <span
              className={`font-semibold whitespace-nowrap ${
                audit.headroomMarginDb < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : audit.headroomMarginDb < 1.5
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'studio-text'
              }`}
            >
              {audit.headroomMarginDb >= 0
                ? `+${audit.headroomMarginDb.toFixed(1)}`
                : audit.headroomMarginDb.toFixed(1)}{' '}
              dB
            </span>
          </div>
        </div>

        <div className="space-y-2 pt-0.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="studio-text-muted">Target Loudness</span>
              <span className="font-mono tabular-nums studio-text">
                {master.targetLufs.toFixed(1)} LUFS
              </span>
            </div>
            <input
              aria-label="Target LUFS"
              type="range"
              min={-24}
              max={-9}
              step={0.5}
              value={master.targetLufs}
              onChange={(e) => updateAudioMaster({ targetLufs: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="studio-text-muted">True Peak Ceiling</span>
              <span className="font-mono tabular-nums studio-text">
                {master.truePeakDb.toFixed(1)} dBTP
              </span>
            </div>
            <input
              aria-label="True Peak Ceiling dBTP"
              data-testid="true-peak-ceiling-slider"
              type="range"
              min={-3.0}
              max={-0.1}
              step={0.1}
              value={master.truePeakDb}
              onChange={(e) => updateAudioMaster({ truePeakDb: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>
      </section>

      {/* Interactive 4-Band Master Parametric EQ */}
      <ParametricEqEditor />

      {/* Per-Bus Audio Track Channels */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
          <span className="font-display text-xs font-semibold studio-text whitespace-nowrap">
            Audio Buses
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1 ml-auto">
            {busSnapshot.soloCount > 0 && (
              <button
                type="button"
                data-testid="clear-all-solo-btn"
                onClick={handleClearAllSolo}
                title="Clear all Solo tracks"
                className="h-5 px-1.5 rounded bg-amber-500/15 border border-amber-600/40 dark:border-amber-500/40 text-amber-700 dark:text-amber-400 text-[9px] font-mono font-semibold whitespace-nowrap hover:bg-amber-500/25 transition-colors"
              >
                Clear Solo ({busSnapshot.soloCount})
              </button>
            )}
            {busSnapshot.mutedCount > 0 && (
              <button
                type="button"
                data-testid="unmute-all-buses-btn"
                onClick={handleUnmuteAll}
                title="Unmute all audio tracks"
                className="h-5 px-1.5 rounded studio-btn text-[9px] font-mono whitespace-nowrap"
              >
                Unmute
              </button>
            )}
            <button
              type="button"
              data-testid="reset-bus-gains-btn"
              onClick={handleResetAllBusGains}
              title="Reset all audio bus faders to 0.0 dB"
              className="h-5 studio-ghost px-1.5 rounded text-[9.5px] flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-2.5 h-2.5 shrink-0" />
              <span>0 dB</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {busSnapshot.buses.map((bus) => {
            const isDimmed = bus.muted || bus.suppressedBySolo;
            const statusText =
              bus.status === 'muted'
                ? 'MUTED'
                : bus.status === 'solo-dim'
                  ? 'DIM (SOLO)'
                  : bus.status === 'soloed'
                    ? 'SOLO'
                    : bus.isDucked
                      ? `ducked ${bus.duckDb}dB`
                      : null;

            return (
              <div
                key={bus.trackId}
                data-testid={`audio-bus-card-${bus.trackId}`}
                className={`p-2.5 rounded-lg glass-well border space-y-2 transition-opacity ${
                  bus.solo
                    ? 'border-amber-500/45'
                    : isDimmed
                      ? 'studio-border opacity-70'
                      : 'studio-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium studio-text truncate">{bus.name}</div>
                    <div className="text-[10px] font-mono studio-text-muted flex items-center gap-1.5 truncate">
                      <span className="uppercase">{bus.bus}</span>
                      {statusText && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              bus.muted
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : bus.solo || bus.isDucked
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : 'studio-text-muted'
                            }
                          >
                            {statusText}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid={`bus-mute-${bus.trackId}`}
                      aria-label={`Mute ${bus.name}`}
                      aria-pressed={bus.muted}
                      onClick={() => toggleTrackMute(bus.trackId)}
                      className={`w-6 h-6 rounded text-[10px] font-mono flex items-center justify-center border ${
                        bus.muted
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/40'
                          : 'studio-ghost border-transparent'
                      }`}
                      title={`Mute ${bus.name}`}
                    >
                      {bus.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      data-testid={`bus-solo-${bus.trackId}`}
                      aria-label={`Solo ${bus.name}`}
                      aria-pressed={bus.solo}
                      onClick={() => toggleTrackSolo(bus.trackId)}
                      className={`w-6 h-6 rounded text-[10px] font-mono font-semibold flex items-center justify-center border ${
                        bus.solo
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-600/45 dark:border-amber-500/40'
                          : 'studio-ghost border-transparent'
                      }`}
                      title={`Solo ${bus.name}`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Real-time Solo-Aware Bus Meter Bar + Peak Readout */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-black/25 dark:bg-black/50 overflow-hidden">
                    <div
                      data-testid={`bus-meter-fill-${bus.trackId}`}
                      style={{ width: `${bus.meterPct}%` }}
                      className={`h-full transition-all duration-100 rounded-full ${
                        isDimmed
                          ? 'bg-zinc-500/40'
                          : bus.meterPct > 86
                            ? 'bg-rose-500'
                            : bus.meterPct > 68
                              ? 'bg-amber-400'
                              : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                  <span
                    data-testid={`bus-meter-db-${bus.trackId}`}
                    className="w-10 text-right text-[9.5px] font-mono tabular-nums studio-text-muted"
                  >
                    {bus.levelDb <= -47.5 ? '-∞' : `${bus.levelDb.toFixed(0)}dB`}
                  </span>
                </div>

                {/* Bus Fader */}
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`${bus.name} gain`}
                    type="range"
                    min={-36}
                    max={12}
                    step={0.5}
                    value={bus.gainDb}
                    onChange={(e) => updateTrackGain(bus.trackId, Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="w-12 text-right text-[10px] font-mono tabular-nums studio-text">
                    {bus.gainDb > 0 ? `+${bus.gainDb.toFixed(1)}` : bus.gainDb.toFixed(1)} dB
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Auto Sidechain Ducking (BGM from Dialogue) */}
      <section className="pt-3 border-t studio-border space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-xs font-semibold studio-text">
            Sidechain Ducking
          </span>
          <label className="flex items-center gap-1.5 text-[11px] studio-text-secondary cursor-pointer">
            <input
              type="checkbox"
              data-testid="sidechain-enable-checkbox"
              aria-label="Enable Sidechain Ducking"
              checked={sidechain.enabled}
              onChange={(e) =>
                updateAudioMaster({
                  sidechainDuckBgmFromDialogue: { ...sidechain, enabled: e.target.checked },
                })
              }
            />
            <span>Active</span>
          </label>
        </div>

        <p className="text-[11px] studio-text-muted leading-snug">
          Automatically attenuates the BGM bus whenever dialogue is active on the voiceover track.
        </p>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="studio-text-muted">Duck Attenuation</span>
            <span className="font-mono tabular-nums studio-text">{sidechain.duckDb} dB</span>
          </div>
          <input
            aria-label="Sidechain duck dB"
            type="range"
            min={-20}
            max={0}
            step={1}
            value={sidechain.duckDb}
            onChange={(e) =>
              updateAudioMaster({
                sidechainDuckBgmFromDialogue: { ...sidechain, duckDb: Number(e.target.value) },
              })
            }
            className="w-full"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="text-[10px] studio-text-muted block">
              Attack ({sidechain.attackMs}ms)
            </span>
            <input
              aria-label="Sidechain attack ms"
              type="range"
              min={5}
              max={200}
              step={5}
              value={sidechain.attackMs}
              onChange={(e) =>
                updateAudioMaster({
                  sidechainDuckBgmFromDialogue: { ...sidechain, attackMs: Number(e.target.value) },
                })
              }
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <span className="text-[10px] studio-text-muted block">
              Release ({sidechain.releaseMs}ms)
            </span>
            <input
              aria-label="Sidechain release ms"
              type="range"
              min={40}
              max={1000}
              step={20}
              value={sidechain.releaseMs}
              onChange={(e) =>
                updateAudioMaster({
                  sidechainDuckBgmFromDialogue: {
                    ...sidechain,
                    releaseMs: Number(e.target.value),
                  },
                })
              }
              className="w-full"
            />
          </div>
        </div>
      </section>
    </div>
  );
};

