import React, { useMemo, useState } from 'react';
import {
  ArrowRightToLine,
  CornerDownRight,
  Layers,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { SCENE3D_PRESETS, type Scene3DPresetMeta } from '../engine/scene3d';
import { useEditorStore } from '../store/editorStore';
import {
  CAMERA_RIG_PRESETS,
  SCENE3D_DURATION_OPTIONS,
  buildScene3DClipPlacement,
  findActiveScene3DClipAtTime,
  swapActiveScene3DClipPreset,
  type CameraRigId,
} from '../utils/scene3dPresetOps';
import { resolveBrowserAssetUrl } from '../utils/runtimeEnv';

const SCENE3D_IMAGES: Record<string, string> = {
  orbital_torus: '/src/assets/images/stage_3d_torus_1796923513715.jpg',
  particle_nebula: '/src/assets/images/stage_3d_particles_1796924936465.jpg',
  crystalline_monolith: '/src/assets/images/stage_3d_monolith_1796924937309.jpg',
};

const BLEND_MODES: Array<{ id: 'screen' | 'normal' | 'add'; label: string }> = [
  { id: 'screen', label: 'Screen' },
  { id: 'normal', label: 'Normal' },
  { id: 'add', label: 'Add' },
];

export const Scene3DStudioPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const [rigId, setRigId] = useState<CameraRigId>('hero');
  const [distance, setDistance] = useState<number>(5.4);
  const [orbitSpeed, setOrbitSpeed] = useState<number>(0.45);
  const [elevation, setElevation] = useState<number>(0.35);
  const [fovDeg, setFovDeg] = useState<number>(50);
  const [durationSec, setDurationSec] = useState<number>(6);
  const [blendMode, setBlendMode] = useState<'screen' | 'normal' | 'add'>('screen');
  const [insertMode, setInsertMode] = useState<'playhead' | 'append'>('playhead');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const activeSceneClip = useMemo(
    () => findActiveScene3DClipAtTime(project, selectedClipId, currentTimeSec),
    [project, selectedClipId, currentTimeSec],
  );

  const handleSelectRig = (rig: (typeof CAMERA_RIG_PRESETS)[number]) => {
    setRigId(rig.id);
    setDistance(rig.distance);
    setOrbitSpeed(rig.orbitSpeed);
    setElevation(rig.elevation);
    setFovDeg(rig.fovDeg);
  };

  const cycleBlendMode = () => {
    const idx = BLEND_MODES.findIndex((b) => b.id === blendMode);
    setBlendMode(BLEND_MODES[(idx + 1) % BLEND_MODES.length].id);
  };

  const handleInsert3D = (preset: Scene3DPresetMeta) => {
    const res = buildScene3DClipPlacement(project, preset, {
      durationSec,
      mode: insertMode,
      atTimeSec: currentTimeSec,
      blendMode,
      camera: { distance, orbitSpeed, elevation, fovDeg },
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setCurrentTimeSec(Number((res.startSec + 0.1).toFixed(2)));
    setStatusMsg(`Inserted ${preset.name} (${res.durationSec}s @ ${res.startSec.toFixed(1)}s)`);
  };

  const handleSwapActive3D = (preset: Scene3DPresetMeta) => {
    if (!activeSceneClip) return;
    const res = swapActiveScene3DClipPreset(project, activeSceneClip.clip.id, preset, {
      blendMode,
      camera: { distance, orbitSpeed, elevation, fovDeg },
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setStatusMsg(`Swapped 3D stage to ${preset.name}`);
  };

  const activeBlendLabel = BLEND_MODES.find((b) => b.id === blendMode)?.label ?? 'Screen';

  return (
    <div data-testid="scene3d-studio-panel" className="flex-1 flex flex-col min-h-0">
      {/* Camera Rig & Placement Tuner */}
      <div className="p-2 border-b studio-border space-y-1.5 shrink-0">
        {/* Camera Rig Presets */}
        <div className="grid grid-cols-4 gap-1" role="group" aria-label="3D camera rig presets">
          {CAMERA_RIG_PRESETS.map((rig) => {
            const active = rigId === rig.id;
            return (
              <button
                key={rig.id}
                type="button"
                data-testid={`scene3d-rig-${rig.id}`}
                aria-pressed={active}
                onClick={() => handleSelectRig(rig)}
                className={`h-5 rounded text-[9.5px] font-medium border transition-colors ${
                  active
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                {rig.label}
              </button>
            );
          })}
        </div>

        {/* Camera Coordinates + Timing Box */}
        <div className="p-1.5 rounded-lg glass-well border studio-border space-y-1.5">
          {/* Distance & Orbit Speed */}
          <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>Dist</span>
                <span className="font-mono tabular-nums">{distance.toFixed(1)}</span>
              </div>
              <input
                type="range"
                data-testid="scene3d-dist-slider"
                aria-label="3D camera distance"
                min={2}
                max={12}
                step={0.2}
                value={distance}
                onChange={(e) => setDistance(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>Orbit</span>
                <span className="font-mono tabular-nums">{orbitSpeed.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-testid="scene3d-orbit-slider"
                aria-label="3D camera orbit speed"
                min={-2}
                max={2}
                step={0.05}
                value={orbitSpeed}
                onChange={(e) => setOrbitSpeed(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
          </div>

          {/* Elevation & FOV */}
          <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>Elev</span>
                <span className="font-mono tabular-nums">{elevation.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-testid="scene3d-elev-slider"
                aria-label="3D camera elevation"
                min={-1.0}
                max={1.0}
                step={0.05}
                value={elevation}
                onChange={(e) => setElevation(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
            <label className="space-y-0.5">
              <div className="flex items-center justify-between studio-text-muted">
                <span>FOV</span>
                <span className="font-mono tabular-nums">{fovDeg}°</span>
              </div>
              <input
                type="range"
                data-testid="scene3d-fov-slider"
                aria-label="3D camera field of view"
                min={24}
                max={95}
                step={1}
                value={fovDeg}
                onChange={(e) => setFovDeg(Number(e.target.value))}
                className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
              />
            </label>
          </div>

          {/* Duration Pills + Blend Toggle */}
          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="3D clip duration">
              {SCENE3D_DURATION_OPTIONS.map((sec) => {
                const active = durationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`scene3d-dur-${sec}`}
                    aria-pressed={active}
                    onClick={() => setDurationSec(sec)}
                    className={`h-5 px-1 rounded text-[8.5px] font-mono tabular-nums transition-colors ${
                      active ? 'studio-accent-active' : 'studio-ghost'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="scene3d-blend-cycle"
              aria-label={`Blend mode: ${activeBlendLabel}`}
              onClick={cycleBlendMode}
              className="h-5 px-1.5 rounded text-[9px] font-mono glass-well border studio-border studio-text flex items-center gap-1 shrink-0 hover:border-[var(--studio-accent)]/70"
            >
              <Layers className="w-2.5 h-2.5 studio-accent-text shrink-0" />
              <span>{activeBlendLabel}</span>
            </button>
          </div>

          {/* Placement Row */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="scene3d-mode-playhead"
              aria-pressed={insertMode === 'playhead'}
              onClick={() => setInsertMode('playhead')}
              className={`h-5 px-1.5 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
                insertMode === 'playhead'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
              <span>@ Play</span>
            </button>
            <button
              type="button"
              data-testid="scene3d-mode-append"
              aria-pressed={insertMode === 'append'}
              onClick={() => setInsertMode('append')}
              className={`h-5 px-1.5 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
                insertMode === 'append'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <ArrowRightToLine className="w-2.5 h-2.5 shrink-0" />
              <span>End</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            data-testid="scene3d-status-msg"
            className="text-[10px] font-mono px-2 py-0.5 rounded glass-well border studio-border studio-accent-text truncate"
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* 3D Optical Stage Cards */}
      <div
        data-testid="scene3d-library-list"
        className="flex-1 overflow-y-auto p-2 space-y-2"
      >
        {SCENE3D_PRESETS.map((obj) => {
          const imgSrc = SCENE3D_IMAGES[obj.id];
          const isCurrent3D = activeSceneClip?.clip.scene3dPreset === obj.id;
          return (
            <div
              key={obj.id}
              data-testid={`scene3d-card-${obj.id}`}
              className={`group rounded-lg overflow-hidden studio-btn transition-all ${
                isCurrent3D ? 'ring-1 ring-[var(--studio-accent)]/70' : ''
              }`}
            >
              <div
                className="h-[72px] w-full relative overflow-hidden bg-zinc-950 flex items-center justify-center"
                style={
                  !resolveBrowserAssetUrl(imgSrc)
                    ? {
                        background:
                          'radial-gradient(circle at 50% 50%, rgba(56,189,248,0.28) 0%, rgba(30,58,138,0.22) 42%, #070a12 85%)',
                      }
                    : undefined
                }
              >
                {resolveBrowserAssetUrl(imgSrc) ? (
                  <img
                    src={resolveBrowserAssetUrl(imgSrc)!}
                    alt={`${obj.name} 3D render preview`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <svg
                    viewBox="0 0 160 72"
                    className="w-28 h-16 opacity-90 transition-transform duration-300 group-hover:scale-110"
                    aria-hidden="true"
                  >
                    <ellipse
                      cx="80"
                      cy="36"
                      rx="46"
                      ry="18"
                      fill="none"
                      stroke="#38BDF8"
                      strokeOpacity="0.65"
                      strokeWidth="1.4"
                      transform="rotate(-18 80 36)"
                    />
                    <ellipse
                      cx="80"
                      cy="36"
                      rx="36"
                      ry="14"
                      fill="none"
                      stroke="#94A3B8"
                      strokeOpacity="0.7"
                      strokeWidth="1.2"
                      transform="rotate(24 80 36)"
                    />
                    <circle cx="80" cy="36" r="10" fill="none" stroke="#BAE6FD" strokeWidth="1.5" />
                    <circle cx="116" cy="24" r="2.8" fill="#F8FAFC" />
                  </svg>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                />
                <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[8.5px] font-mono text-white/90 uppercase">
                  {isCurrent3D ? 'Active' : '3D Stage'}
                </div>
                <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                  {activeSceneClip && (
                    <button
                      type="button"
                      data-testid={`scene3d-swap-${obj.id}`}
                      onClick={() => handleSwapActive3D(obj)}
                      aria-label={`Swap active 3D stage to ${obj.name}`}
                      title="Swap active 3D stage clip in place"
                      className="h-5 px-1.5 rounded bg-black/75 hover:bg-black/95 border border-white/25 text-white text-[9.5px] font-semibold flex items-center gap-0.5 transition-colors"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      <span>Swap</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`scene3d-add-${obj.id}`}
                    onClick={() => handleInsert3D(obj)}
                    aria-label={`Insert ${obj.name} 3D stage`}
                    className="h-5 px-1.5 rounded bg-black/80 hover:bg-[var(--studio-accent)] border border-white/20 hover:border-transparent text-white hover:text-[var(--studio-cta-text)] text-[9.5px] font-semibold flex items-center gap-0.5 transition-colors"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>{insertMode === 'playhead' ? 'Insert' : 'Append'}</span>
                  </button>
                </div>
              </div>
              <div className="px-2.5 py-1.5">
                <div className="text-xs font-semibold studio-text truncate">{obj.name}</div>
                <p className="text-[10px] studio-text-muted mt-0.5 line-clamp-2 leading-snug">
                  {obj.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
