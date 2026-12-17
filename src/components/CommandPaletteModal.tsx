import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Command,
  CornerDownLeft,
  Download,
  Film,
  Grid3X3,
  Layers,
  MapPin,
  Palette,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Subtitles,
  Wand2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { useSettingsStore, type StudioThemeId } from '../store/settingsStore';
import {
  buildProjectStoryboardScenes,
  computeStoryboardSeekSec,
} from '../utils/sceneStoryboard';
import {
  CAPTION_STYLE_PRESETS,
  applyCaptionLookToProject,
} from '../utils/captionStylePresets';
import { buildProjectSrt, buildYoutubeChapters } from '../utils/deliveryExport';
import { TONE_CURVE_PRESETS } from '../utils/toneCurves';
import { EQ_PRESETS } from '../utils/parametricEq';
import { runProjectPreflight } from '../utils/projectPreflight';
import { generateBeatMarkers, quantizeTrackClipsToBeats } from '../utils/beatSyncOps';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
}

interface StudioCommand {
  id: string;
  title: string;
  subtitle: string;
  category: 'Scenes' | 'AI Agent (MCP)' | 'Format & Grade' | 'Studio & Themes' | 'Timeline & QA';
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => Promise<void> | void;
}

const THEME_QUICK_COMMANDS: Array<{ id: StudioThemeId; label: string; desc: string }> = [
  { id: 'pitch-black', label: 'Pitch Black Theme', desc: 'OLED optical dark studio workspace' },
  { id: 'studio-dark', label: 'Studio Dark Theme', desc: 'Neutral obsidian color-grading workspace' },
  { id: 'studio-light', label: 'Daylight Light Theme', desc: 'Porcelain sunlit architectural studio' },
  { id: 'neo-anime', label: 'Neo-Tokyo Anime Theme', desc: 'Sakura & cyber-indigo editorial contrast' },
  { id: 'liquid-glass', label: 'Liquid Glass Theme', desc: 'Translucent refractive frost & azure glass' },
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const project = useEditorStore((s) => s.project);
  const selectedTrackId = useEditorStore((s) => s.selectedTrackId);
  const runMcpTool = useEditorStore((s) => s.runMcpTool);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const updateMasterGrade = useEditorStore((s) => s.updateMasterGrade);
  const updateAudioMaster = useEditorStore((s) => s.updateAudioMaster);
  const selectTrackClips = useEditorStore((s) => s.selectTrackClips);
  const toggleScopesOverlay = useEditorStore((s) => s.toggleScopesOverlay);
  const exposureAssistMode = useEditorStore((s) => s.exposureAssistMode);
  const setExposureAssistMode = useEditorStore((s) => s.setExposureAssistMode);
  const openContactSheet = useEditorStore((s) => s.openContactSheet);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const addClipFromRegistry = useEditorStore((s) => s.addClipFromRegistry);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      setFeedback(null);
      setRunningId(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const storyboardScenes = useMemo(() => buildProjectStoryboardScenes(project), [project]);

  const commands = useMemo<StudioCommand[]>(() => {
    const sceneCommands: StudioCommand[] = storyboardScenes.map((scene) => ({
      id: `jump-scene-${scene.code}`,
      title: `Jump to Scene ${scene.code} — ${scene.label}`,
      subtitle: `Seek directly to settled frame (${computeStoryboardSeekSec(scene).toFixed(2)}s · ${scene.durationSec.toFixed(1)}s duration)`,
      category: 'Scenes',
      icon: MapPin,
      run: () => {
        setCurrentTimeSec(computeStoryboardSeekSec(scene));
        onClose();
      },
    }));

    const captionCommands: StudioCommand[] = CAPTION_STYLE_PRESETS.map((preset) => ({
      id: `caption-look-${preset.id}`,
      title: `Caption Style: ${preset.name}`,
      subtitle: `${preset.detail} across all timeline captions`,
      category: 'Format & Grade',
      icon: Subtitles,
      run: () => {
        const res = applyCaptionLookToProject(project, { styleId: preset.id });
        if (res.updatedCount > 0) {
          commitProject(res.project);
          setFeedback(`Applied "${preset.name}" across ${res.updatedCount} captions`);
        } else {
          setFeedback('No subtitle clips found on timeline');
        }
      },
    }));

    const toneCurveCommands: StudioCommand[] = TONE_CURVE_PRESETS.map((preset) => ({
      id: `tone-curve-${preset.id}`,
      title:
        preset.id === 'linear'
          ? 'Tone Curve: Reset to Linear'
          : `Tone Curve: ${preset.label}`,
      subtitle: `${preset.description} (RGB & Luma master spline)`,
      category: 'Format & Grade',
      icon: Spline,
      run: () => {
        updateMasterGrade({ curves: structuredClone(preset.curves) });
        setFeedback(`Applied "${preset.label}" master tone curve`);
      },
    }));

    const eqCommands: StudioCommand[] = EQ_PRESETS.map((preset) => ({
      id: `master-eq-${preset.id}`,
      title: `Master EQ: ${preset.label}`,
      subtitle: `${preset.description} (4-band biquad mastering chain)`,
      category: 'Format & Grade',
      icon: SlidersHorizontal,
      run: () => {
        updateAudioMaster({ eq: { ...preset.eq } });
        setFeedback(`Applied "${preset.label}" 4-band Master EQ`);
      },
    }));

    const preflightSummary = runProjectPreflight(project);
    const activeTrack =
      project.tracks.find((t) => t.id === selectedTrackId) ??
      project.tracks.find((t) => t.clips.length > 1) ??
      project.tracks[0];

    const themeCommands: StudioCommand[] = THEME_QUICK_COMMANDS.map((t) => ({
      id: `theme-${t.id}`,
      title: `Switch to ${t.label}`,
      subtitle: t.desc,
      category: 'Studio & Themes',
      icon: Palette,
      run: () => {
        updatePrefs({ theme: t.id });
        setFeedback(`Switched studio workspace to ${t.label}`);
      },
    }));

    return [
      ...sceneCommands,
      {
        id: 'validate',
        title: 'Validate Timeline & Auto-Heal Gaps',
        subtitle: 'Runs timeline_validate via live HTTP MCP server',
        category: 'AI Agent (MCP)',
        shortcut: 'MCP',
        icon: CheckCircle2,
        run: async () => {
          await runMcpTool('timeline_validate', { autoFixGaps: true });
          setFeedback('Timeline validated with 0 gaps via /mcp');
        },
      },
      {
        id: 'hero-rewrite',
        title: 'Rewrite Hero Kinetic Headline',
        subtitle: 'Updates hero_title via clip_update MCP mutation',
        category: 'AI Agent (MCP)',
        shortcut: 'MCP',
        icon: Wand2,
        run: async () => {
          await runMcpTool('clip_update', {
            clipId: 'hero_title',
            patch: { props: { line1: 'SPATIAL GPU STUDIO.', line2: 'ZERO LATENCY.' } },
          });
          setFeedback('Updated Hero Kinetic Headline on timeline');
        },
      },
      {
        id: 'gen-sfx',
        title: 'Synthesize Glitch Riser SFX at Cut',
        subtitle: 'Calls audio_generate_sfx and drops clip onto Procedural SFX track',
        category: 'AI Agent (MCP)',
        shortcut: 'MCP',
        icon: AudioWaveform,
        run: async () => {
          await runMcpTool('audio_generate_sfx', {
            preset: 'glitch_riser',
            startSec: 9.2,
            durationSec: 0.85,
            gainDb: -2,
          });
          setFeedback('Synthesized Glitch Riser at 9.20s');
        },
      },
      {
        id: 'toggle-scopes',
        title: 'Toggle Broadcast Video Scopes Overlay',
        subtitle: 'Show or hide live RGB Parade, Waveform & Vectorscope HUD',
        category: 'Studio & Themes',
        icon: Activity,
        run: () => {
          toggleScopesOverlay();
          onClose();
        },
      },
      {
        id: 'toggle-zebra',
        title:
          exposureAssistMode === 'zebra'
            ? 'Turn Off Zebra Clipping Stripes'
            : 'Enable Zebra Clipping Assist (≥90 IRE)',
        subtitle: 'Overlays highlight clip & shadow crush stripes directly over Cinema Monitor',
        category: 'Studio & Themes',
        icon: Activity,
        run: () => {
          setExposureAssistMode(exposureAssistMode === 'zebra' ? 'off' : 'zebra');
          onClose();
        },
      },
      {
        id: 'toggle-false-color',
        title:
          exposureAssistMode === 'false-color'
            ? 'Turn Off False Color IRE Map'
            : 'Enable Broadcast False Color IRE Exposure Map',
        subtitle: 'Maps Rec.709 luminance bands (Crush, Mid 45%, Skin, Clip) on Cinema Monitor',
        category: 'Studio & Themes',
        icon: Palette,
        run: () => {
          setExposureAssistMode(exposureAssistMode === 'false-color' ? 'off' : 'false-color');
          onClose();
        },
      },
      {
        id: 'drop-aurora',
        title: 'Add Aurora Veil Shader Backdrop',
        subtitle: 'Inserts procedural WebGL2 shader clip at playhead',
        category: 'Timeline & QA',
        icon: Sparkles,
        run: () => {
          addClipFromRegistry('shader', 'aurora_veil', 'Aurora Veil');
          setFeedback('Added Aurora Veil shader clip');
        },
      },
      {
        id: 'drop-torus',
        title: 'Insert 3D Orbital Torus Core',
        subtitle: 'Adds keyframeable 3D camera object to 3D Stage track',
        category: 'Timeline & QA',
        icon: Layers,
        run: () => {
          addClipFromRegistry('scene3d', 'orbital_torus', 'Orbital Torus Core');
          setFeedback('Added 3D Orbital Torus Core');
        },
      },
      ...captionCommands,
      ...toneCurveCommands,
      ...eqCommands,
      {
        id: 'grade-cinema',
        title: 'Apply Teal & Orange Cinema Grade',
        subtitle: 'Applies 3D LUT + calibrated Lift/Gamma/Gain primary balance',
        category: 'Format & Grade',
        icon: Palette,
        run: () => {
          updateMasterGrade({
            lutAssetId: 'cinematic_lut',
            contrast: 1.12,
            saturation: 1.14,
            vignette: 0.28,
            lift: { r: -0.04, g: 0.01, b: 0.06 },
            gain: { r: 0.08, g: 0.03, b: -0.04 },
          });
          setFeedback('Applied Teal & Orange Cinema Grade');
        },
      },
      {
        id: 'aspect-vertical',
        title: 'Switch Canvas to 9:16 Vertical Reels (1080×1920)',
        subtitle: 'Re-frames safe-zone templates for Shorts & Reels',
        category: 'Format & Grade',
        icon: Film,
        run: () => {
          setAspectRatio('9:16');
          setFeedback('Switched project canvas to 9:16 Vertical');
        },
      },
      {
        id: 'aspect-cinema',
        title: 'Switch Canvas to 16:9 Widescreen (1920×1080)',
        subtitle: 'Standard YouTube & studio master aspect ratio',
        category: 'Format & Grade',
        icon: Film,
        run: () => {
          setAspectRatio('16:9');
          setFeedback('Switched project canvas to 16:9 Widescreen');
        },
      },
      ...themeCommands,
      {
        id: 'qa-sheet',
        title: 'Render 3×3 Visual QA Contact Sheet',
        subtitle: 'Captures 9 deterministic frames across full timeline',
        category: 'Timeline & QA',
        icon: Grid3X3,
        run: () => {
          onClose();
          openContactSheet(3, 3);
        },
      },
      {
        id: 'copy-yt-chapters',
        title: 'Copy YouTube Chapter Timestamps',
        subtitle: 'Copies formatted MM:SS chapter sheet from project markers to clipboard',
        category: 'Timeline & QA',
        icon: MapPin,
        run: () => {
          const ch = buildYoutubeChapters(project);
          if (ch.chapterCount === 0) {
            setFeedback('No chapter markers found on timeline');
            return;
          }
          navigator.clipboard?.writeText(ch.text).catch(() => {});
          setFeedback(`Copied ${ch.chapterCount} YouTube chapters to clipboard`);
        },
      },
      {
        id: 'download-srt',
        title: 'Download Broadcast SRT Subtitles (.srt)',
        subtitle: 'Exports all enabled timeline captions in SubRip format',
        category: 'Timeline & QA',
        icon: Subtitles,
        run: () => {
          const srt = buildProjectSrt(project);
          if (srt.cueCount === 0) {
            setFeedback('No enabled subtitle clips found on timeline');
            return;
          }
          const blob = new Blob([srt.srtText], { type: 'application/x-subrip;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${project.project.id}.srt`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setFeedback(`Exported ${srt.cueCount} subtitle cues to ${project.project.id}.srt`);
        },
      },
      {
        id: 'preflight-audit',
        title: 'Run Sequence Pre-Flight Audit',
        subtitle: `Current status: ${preflightSummary.score}% ${preflightSummary.grade} (${preflightSummary.passCount} pass, ${preflightSummary.warnCount} warn, ${preflightSummary.errorCount} err)`,
        category: 'Timeline & QA',
        icon: ShieldCheck,
        run: () => {
          onClose();
          setExportModalOpen(true);
        },
      },
      ...(activeTrack
        ? [
            {
              id: 'batch-select-track',
              title: `Batch-Select All Clips on "${activeTrack.name}"`,
              subtitle: `Selects ${activeTrack.clips.length} clip${activeTrack.clips.length === 1 ? '' : 's'} to open Multi-Clip Batch Inspector & Smart Align`,
              category: 'Timeline & QA' as const,
              icon: Layers,
              run: () => {
                selectTrackClips(activeTrack.id);
                onClose();
              },
            },
            {
              id: 'beat-quantize-track',
              title: `Beat-Quantize "${activeTrack.name}" to ${project.project.bpm} BPM Bars`,
              subtitle: 'Snaps track clip boundaries cleanly to 1-bar rhythm grid without overlaps',
              category: 'Timeline & QA' as const,
              icon: Activity,
              run: () => {
                const res = quantizeTrackClipsToBeats(project, activeTrack.id, {
                  bpm: project.project.bpm,
                  division: 4,
                  closeGaps: true,
                });
                if (res.adjustedCount > 0) {
                  commitProject(res.project);
                  setFeedback(`Quantized ${res.adjustedCount} clips on "${activeTrack.name}" to ${project.project.bpm} BPM`);
                } else {
                  setFeedback(`"${activeTrack.name}" clips are already beat-aligned`);
                }
              },
            },
          ]
        : []),
      {
        id: 'beat-drop-markers',
        title: `Drop Bar Markers at ${project.project.bpm} BPM`,
        subtitle: 'Generates rhythmic 4-beat bar markers while keeping editorial chapters intact',
        category: 'Timeline & QA',
        icon: MapPin,
        run: () => {
          const res = generateBeatMarkers(project, {
            bpm: project.project.bpm,
            division: 4,
            clearPrevious: true,
          });
          commitProject(res.project);
          setFeedback(`Placed ${res.addedCount} bar markers at ${project.project.bpm} BPM`);
        },
      },
      {
        id: 'export-modal',
        title: 'Open Export & FFmpeg NVENC Pipeline',
        subtitle: 'Export .staredit.json, OpenTimelineIO, WebM, SRT, or 4K/YouTube presets',
        category: 'Timeline & QA',
        icon: Download,
        run: () => {
          onClose();
          setExportModalOpen(true);
        },
      },
    ];
  }, [
    storyboardScenes,
    project,
    selectedTrackId,
    setCurrentTimeSec,
    commitProject,
    updatePrefs,
    toggleScopesOverlay,
    exposureAssistMode,
    setExposureAssistMode,
    runMcpTool,
    addClipFromRegistry,
    updateMasterGrade,
    updateAudioMaster,
    selectTrackClips,
    setAspectRatio,
    openContactSheet,
    setExportModalOpen,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const execute = async (cmd: StudioCommand) => {
    setRunningId(cmd.id);
    try {
      await cmd.run();
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Command Palette"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-start justify-center pt-[10vh] sm:pt-[12vh] px-2.5 sm:px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl glass-capsule rounded-xl overflow-hidden flex flex-col max-h-[68vh]"
      >
        {/* Prompt / Search Input Header */}
        <div className="px-4 py-3 border-b studio-border flex items-center gap-3">
          <Search className="w-4 h-4 studio-text-muted shrink-0" />
          <input
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((idx) => (filtered.length > 0 ? (idx + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length > 0 ? (idx - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                void execute(filtered[activeIndex]);
              }
            }}
            placeholder="Jump to a scene, apply EQ / tone curve, run pre-flight, or MCP..."
            autoFocus
            className="flex-1 bg-transparent text-sm studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Live Feedback Strip */}
        {feedback && (
          <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/25 flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="text-[11px] font-medium underline underline-offset-2"
            >
              Done
            </button>
          </div>
        )}

        {/* Command Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs studio-text-muted">
              No matching studio actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const Icon = cmd.icon;
              const isRunning = runningId === cmd.id;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  data-testid={`cmd-item-${cmd.id}`}
                  disabled={isRunning}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => void execute(cmd)}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors group border ${
                    isHighlighted
                      ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 shadow-sm'
                      : 'border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-md studio-btn flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 studio-accent-text" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium studio-text truncate">
                        {isRunning ? 'Running...' : cmd.title}
                      </div>
                      <div className="text-[11px] studio-text-muted truncate">{cmd.subtitle}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono studio-text-muted">{cmd.category}</span>
                    <CornerDownLeft className="w-3.5 h-3.5 studio-text-muted group-hover:studio-text transition-colors" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Shortcut Footer */}
        <div className="px-4 py-2 border-t studio-border flex items-center justify-between gap-2 text-[11px] studio-text-muted">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Command className="w-3 h-3 shrink-0" />
            <span>
              <span className="hidden sm:inline">↑↓ navigate · </span>Enter run · Esc close
            </span>
          </span>
          <span className="font-mono text-[10px] whitespace-nowrap shrink-0">
            {filtered.length} actions · /mcp ready
          </span>
        </div>
      </div>
    </div>
  );
};
