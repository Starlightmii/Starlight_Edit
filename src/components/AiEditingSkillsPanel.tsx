import React, { useMemo, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Crop,
  FileText,
  Loader2,
  Palette,
  Pencil,
  Play,
  Scissors,
  Settings,
  Sliders,
  Sparkles,
  Subtitles,
  Trash2,
  Wand2,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  inferAspectRatio,
  type AspectRatioKey,
  type StarEditProject,
} from '../schema/projectSchema';
import {
  applyAutoSidechainMaster,
  applyBeatAnalysisToProject,
  applyBeatSyncedTransitions,
  applyCaptionStylePreset,
  applyCinemaGradePreset,
  applySmartAutoReframe,
  applyViralShortsPreset,
  CAPTION_STYLE_PRESETS,
  CINEMA_GRADE_PRESETS,
  detectAudioBeatsFromSamples,
  extractTranscriptLines,
  healTimelineGapsSkill,
  removeTranscriptLineAndRipple,
  tightenDialoguePacingSkill,
  updateTranscriptLineText,
  type AudioMasterProfileId,
  type CaptionVisualStyleId,
  type CinemaGradePresetId,
} from '../engine/aiEditingSkills';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import { getAiProviderPayload, useSettingsStore } from '../store/settingsStore';

type SkillsSubTab = 'skills' | 'transcript' | 'director';

const ASPECT_OPTIONS: Array<{ id: AspectRatioKey; label: string; sub: string }> = [
  { id: '16:9', label: '16:9', sub: 'YouTube' },
  { id: '9:16', label: '9:16', sub: 'Reels' },
  { id: '1:1', label: '1:1', sub: 'Square' },
  { id: '21:9', label: '21:9', sub: 'Cinema' },
];

const AUDIO_PROFILES: Array<{ id: AudioMasterProfileId; label: string; lufs: string }> = [
  { id: 'streaming_broadcast', label: 'Broadcast', lufs: '-14 LUFS' },
  { id: 'podcast_voice', label: 'Dialogue', lufs: '-16 LUFS' },
  { id: 'social_punch', label: 'Shorts', lufs: '-11 LUFS' },
];

const DIRECTOR_PRESETS = [
  'Reframe to 9:16 Reels, apply Teal & Amber cinema look, and punch audio to -11 LUFS.',
  'Apply Obsidian Noir monochrome look, sync transitions to the beat, and heal gaps.',
  'Switch to Daylight Clean commercial grade with Voice Clarity -16 LUFS ducking.',
];

export const AiEditingSkillsPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setWorkAreaIn = useEditorStore((s) => s.setWorkAreaIn);
  const setWorkAreaOut = useEditorStore((s) => s.setWorkAreaOut);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);
  const openSettingsSection = useSettingsStore((s) => s.openSettingsSection);
  const aiApiKey = useSettingsStore((s) => s.aiApiKey);
  const aiBaseUrl = useSettingsStore((s) => s.prefs.aiBaseUrl);
  const aiDirectorEndpoint = useSettingsStore((s) => s.prefs.aiDirectorEndpoint);
  const directorConfigured = Boolean(
    aiApiKey.trim() && (aiDirectorEndpoint.trim() || aiBaseUrl.trim()),
  );

  const [tab, setTab] = useState<SkillsSubTab>('skills');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [scanningBeats, setScanningBeats] = useState(false);

  // Transcript inline editor state
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [rippleDeleteMode, setRippleDeleteMode] = useState(true);

  // AI Director state
  const [directorPrompt, setDirectorPrompt] = useState(
    'Apply Teal & Amber cinema color grade, sync scene transitions to the beat, and verify zero gaps.',
  );
  const [directorBusy, setDirectorBusy] = useState(false);
  const [directorSteps, setDirectorSteps] = useState<string[]>([]);

  const currentAspect = useMemo(
    () => inferAspectRatio(project.project.width, project.project.height),
    [project.project.width, project.project.height],
  );

  const currentCaptionStyle = useMemo<CaptionVisualStyleId>(() => {
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (clip.kind === 'template' && clip.templateId === 'voice_dialog_subtitle') {
          const val = clip.props?.captionStyle;
          if (
            val === 'apple_glass' ||
            val === 'kinetic_bold' ||
            val === 'minimal_cinema' ||
            val === 'neon_broadcast'
          ) {
            return val;
          }
        }
      }
    }
    return 'apple_glass';
  }, [project.tracks]);

  const transcriptLines = useMemo(() => extractTranscriptLines(project), [project]);

  const showNotice = (ok: boolean, text: string) => {
    setNotice({ ok, text });
  };

  const handleRealAudioBeatScan = async () => {
    if (scanningBeats) return;
    setScanningBeats(true);
    setNotice(null);
    try {
      const bgmTrack = project.tracks.find((t) => t.kind === 'audio' && t.bus === 'bgm');
      const bgmAssetId = bgmTrack?.clips[0]?.assetId;
      const audioAsset =
        project.assets.find((a) => a.id === bgmAssetId) ??
        project.assets.find((a) => a.type === 'audio');

      if (!audioAsset?.path) {
        showNotice(false, 'No audio track asset found to analyze.');
        return;
      }

      const resp = await fetch(audioAsset.path);
      if (!resp.ok) {
        throw new Error(`Could not fetch audio file (${resp.status}).`);
      }
      const arrayBuffer = await resp.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const ch0 = decoded.getChannelData(0);
        // Analyze up to 60s for snappy DSP response
        const maxSamples = Math.min(ch0.length, Math.floor(decoded.sampleRate * 68));
        const slice = ch0.subarray(0, maxSamples);
        const analysis = detectAudioBeatsFromSamples(slice, decoded.sampleRate, {
          fallbackBpm: project.project.bpm,
        });
        const applied = applyBeatAnalysisToProject(project, analysis, true);
        commitProject(applied.project);
        showNotice(true, applied.summary);
      } finally {
        void ctx.close();
      }
    } catch (err) {
      showNotice(
        false,
        err instanceof Error ? `Beat scan error: ${err.message}` : 'Unable to decode audio track.',
      );
    } finally {
      setScanningBeats(false);
    }
  };

  const handleReframe = (aspect: AspectRatioKey) => {
    const res = applySmartAutoReframe(project, aspect);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleGradePreset = (presetId: CinemaGradePresetId) => {
    const res = applyCinemaGradePreset(project, presetId);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleAudioMaster = (profile: AudioMasterProfileId) => {
    const res = applyAutoSidechainMaster(project, profile);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleBeatSyncTransitions = () => {
    const res = applyBeatSyncedTransitions(project);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleHealGaps = () => {
    const res = healTimelineGapsSkill(project);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleCaptionStyle = (styleId: CaptionVisualStyleId) => {
    const res = applyCaptionStylePreset(project, styleId);
    commitProject(res.project);
    showNotice(true, res.summary);
  };

  const handleViralShortsProducer = () => {
    const res = applyViralShortsPreset(project);
    commitProject(res.project);
    setWorkAreaIn(res.workArea.inSec);
    setWorkAreaOut(res.workArea.outSec);
    setCurrentTimeSec(res.workArea.inSec + 0.15);
    showNotice(true, res.summary);
  };

  const handleTightenPauses = () => {
    const res = tightenDialoguePacingSkill(project, 0.22);
    if (res.tightenedCount > 0) {
      commitProject(res.project);
    }
    showNotice(true, res.summary);
  };

  const handleSaveTranscriptEdit = (clipId: string) => {
    const res = updateTranscriptLineText(project, clipId, editDraft);
    if (res.updated) {
      commitProject(res.project);
      setEditingClipId(null);
      showNotice(true, res.summary);
    } else {
      showNotice(false, res.summary);
    }
  };

  const handleDeleteTranscriptLine = (clipId: string) => {
    const res = removeTranscriptLineAndRipple(project, clipId, rippleDeleteMode);
    if (res.removed) {
      commitProject(res.project);
      if (editingClipId === clipId) setEditingClipId(null);
      showNotice(true, res.summary);
    }
  };

  const handleRunDirector = async () => {
    const trimmed = directorPrompt.trim();
    if (!trimmed || directorBusy) return;
    setDirectorBusy(true);
    setNotice(null);
    setDirectorSteps([]);
    try {
      const provider = getAiProviderPayload('director');
      const resp = await fetch(`/api/ai/director?project=${encodeURIComponent(activeProjectId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          instruction: trimmed,
          provider,
        }),
      });
      const json = (await resp.json()) as {
        ok: boolean;
        summary?: string;
        appliedSteps?: string[];
        project?: StarEditProject;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.project) {
        showNotice(false, json.error ?? 'AI Director could not complete this request.');
        return;
      }
      commitProject(json.project, false);
      setDirectorSteps(json.appliedSteps ?? []);
      showNotice(true, json.summary ?? 'Applied AI Director edits to timeline.');
    } catch (err) {
      showNotice(
        false,
        err instanceof Error ? err.message : 'Unable to reach AI Director server.',
      );
    } finally {
      setDirectorBusy(false);
    }
  };

  return (
    <div
      className="p-2.5 space-y-2.5 flex-1 min-h-0 overflow-y-auto"
      data-testid="ai-editing-skills-panel"
    >
      {/* Clean 3-Mode Sub-Tabs: Pro Skills / Transcript / Director */}
      <div className="grid grid-cols-3 gap-1 glass-well p-0.5 rounded-md">
        {(
          [
            { id: 'skills', label: 'Skills', icon: Wrench },
            { id: 'transcript', label: 'Script', icon: FileText },
            { id: 'director', label: 'Director', icon: Sparkles },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`skills-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`py-1.5 rounded text-[11px] font-medium flex items-center justify-center gap-1 border transition-all ${
                active ? 'studio-accent-active' : 'border-transparent studio-ghost'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          role="status"
          data-testid="skills-status-banner"
          className={`px-2.5 py-1.5 rounded-md border text-[10.5px] leading-snug space-y-1 ${
            notice.ok
              ? 'studio-accent-active'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div>{notice.text}</div>
          {!notice.ok && tab === 'director' && (
            <button
              type="button"
              onClick={() => openSettingsSection('ai')}
              className="underline font-semibold"
            >
              Open Settings → AI Providers
            </button>
          )}
        </div>
      )}

      {/* TAB 1: INSTANT TYPESCRIPT PRO EDITING SKILLS */}
      {tab === 'skills' && (
        <div className="space-y-3">
          {/* One-Click Viral Shorts / Reels Cut Producer */}
          <section className="p-2.5 rounded-lg glass-well space-y-2 border studio-border">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold studio-text flex items-center gap-1.5 truncate">
                <Zap className="w-3.5 h-3.5 studio-accent-text shrink-0" />
                <span className="truncate">Viral Shorts Producer</span>
              </span>
              <span className="font-mono text-[9.5px] studio-accent-text whitespace-nowrap shrink-0">
                9:16
              </span>
            </div>
            <p className="text-[10px] studio-text-muted leading-snug">
              Convert to 9:16 vertical, switch to Viral Kinetic captions, punch loudness, and lock the highlight reel Work Area.
            </p>
            <button
              type="button"
              data-testid="skill-viral-shorts-btn"
              onClick={handleViralShortsProducer}
              className="w-full h-7 px-2 rounded-md btn-luminous text-[11px] font-semibold flex items-center justify-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Create 9:16 Shorts Cut</span>
            </button>
          </section>

          {/* Smart Auto-Reframe */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium studio-text flex items-center gap-1.5">
                <Crop className="w-3.5 h-3.5 studio-accent-text" />
                <span>Smart Auto-Reframe</span>
              </span>
              <span className="font-mono text-[10px] studio-text-muted">{currentAspect}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {ASPECT_OPTIONS.map((opt) => {
                const active = currentAspect === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`skill-reframe-${opt.id.replace(':', 'x')}`}
                    onClick={() => handleReframe(opt.id)}
                    className={`px-2 py-1.5 rounded-md border text-left transition-all ${
                      active ? 'studio-accent-active' : 'studio-btn'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold font-mono">{opt.label}</span>
                      <span className="text-[9.5px] studio-text-muted">{opt.sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Broadcast Caption Visual Styles */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium studio-text flex items-center gap-1.5">
                <Subtitles className="w-3.5 h-3.5 studio-accent-text" />
                <span>Caption Visual Look</span>
              </span>
              <span className="font-mono text-[10px] studio-text-muted">4 Styles</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {CAPTION_STYLE_PRESETS.map((opt) => {
                const active = currentCaptionStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`skill-caption-${opt.id}`}
                    onClick={() => handleCaptionStyle(opt.id)}
                    className={`px-2 py-1.5 rounded-md border text-left transition-all ${
                      active ? 'studio-accent-active' : 'studio-btn'
                    }`}
                  >
                    <div className="text-[10.5px] font-semibold studio-text truncate">
                      {opt.name}
                    </div>
                    <div className="text-[9px] studio-text-muted truncate mt-0.5">
                      {opt.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Real Audio Beat & Drop Detection */}
          <section className="p-2.5 rounded-lg glass-well space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium studio-text flex items-center gap-1.5">
                <AudioWaveform className="w-3.5 h-3.5 studio-accent-text" />
                <span>Audio Beat &amp; Drop DSP</span>
              </span>
              <span className="font-mono text-[10px] studio-accent-text">
                {project.project.bpm} BPM
              </span>
            </div>
            <p className="text-[10px] studio-text-muted leading-snug">
              Analyze the soundtrack PCM waveform to lock beat markers and locate peak musical drops.
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                data-testid="skill-scan-beats-btn"
                disabled={scanningBeats}
                onClick={() => void handleRealAudioBeatScan()}
                className="w-full h-7 px-2 rounded-md btn-luminous text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {scanningBeats ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <AudioWaveform className="w-3.5 h-3.5" />
                )}
                <span>{scanningBeats ? 'Scanning Audio PCM...' : 'Scan Soundtrack Beats'}</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="skill-beat-sync-bridges"
                  onClick={handleBeatSyncTransitions}
                  className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium studio-text whitespace-nowrap"
                >
                  Sync to Beat
                </button>
                <button
                  type="button"
                  data-testid="skill-heal-gaps"
                  onClick={handleHealGaps}
                  className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium studio-text whitespace-nowrap"
                >
                  Heal Gaps
                </button>
              </div>
            </div>
          </section>

          {/* 1-Click Cinema Color Grade Presets */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium studio-text flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 studio-accent-text" />
                <span>Cinema Color Looks</span>
              </span>
              <span className="font-mono text-[10px] studio-text-muted">3-Way Wheels</span>
            </div>
            <div className="space-y-1">
              {CINEMA_GRADE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`skill-grade-${preset.id}`}
                  onClick={() => handleGradePreset(preset.id)}
                  className="w-full px-2.5 py-1.5 rounded-md studio-btn text-left transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold studio-text truncate">
                      {preset.name}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {preset.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/25"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </div>
                  <div className="text-[10px] studio-text-muted truncate mt-0.5">
                    {preset.detail}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Broadcast Audio Mastering */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium studio-text flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 studio-accent-text" />
                <span>Sidechain Audio Master</span>
              </span>
              <span className="font-mono text-[10px] studio-text-muted">
                {project.audioMaster.targetLufs} LUFS
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {AUDIO_PROFILES.map((prof) => (
                <button
                  key={prof.id}
                  type="button"
                  data-testid={`skill-audio-${prof.id}`}
                  onClick={() => handleAudioMaster(prof.id)}
                  className="py-1.5 px-1.5 rounded-md studio-btn text-center transition-all"
                >
                  <div className="text-[10.5px] font-semibold studio-text truncate">
                    {prof.label}
                  </div>
                  <div className="text-[9.5px] font-mono studio-accent-text mt-0.5">
                    {prof.lufs}
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DESCRIPT-STYLE TEXT-BASED TRANSCRIPT EDITOR */}
      {tab === 'transcript' && (
        <div className="space-y-2.5" data-testid="transcript-editor-tab">
          <div className="flex items-center justify-between gap-1.5 px-1 text-[10.5px]">
            <span className="studio-text-muted truncate">
              {transcriptLines.length} synced lines
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="skill-tighten-pauses-btn"
                onClick={handleTightenPauses}
                className="h-6 px-2 rounded studio-btn text-[10px] font-medium studio-text flex items-center gap-1"
                title="Trim long silent gaps between voice lines while keeping captions locked"
              >
                <Scissors className="w-2.5 h-2.5 studio-accent-text" />
                <span>Tighten Pauses</span>
              </button>
              <label className="flex items-center gap-1 cursor-pointer studio-text-secondary">
                <input
                  type="checkbox"
                  checked={rippleDeleteMode}
                  onChange={(e) => setRippleDeleteMode(e.target.checked)}
                  style={{ accentColor: 'var(--studio-accent)' }}
                />
                <span>Ripple</span>
              </label>
            </div>
          </div>

          {transcriptLines.length === 0 ? (
            <div className="p-3 rounded-lg glass-well text-[11px] studio-text-muted leading-relaxed">
              No spoken vocal or caption lines found. Add vocal dialog clips in the Audio tab to edit by text.
            </div>
          ) : (
            <div className="space-y-1.5">
              {transcriptLines.map((line, idx) => {
                const isActive =
                  currentTimeSec >= line.startSec - 0.05 && currentTimeSec <= line.endSec + 0.05;
                const isEditing = editingClipId === line.clipId;

                return (
                  <div
                    key={line.clipId}
                    data-testid={`transcript-line-${line.clipId}`}
                    className={`p-2 rounded-lg border transition-all ${
                      isActive ? 'studio-accent-active' : 'glass-well studio-border'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTimeSec(line.startSec + 0.05);
                          selectClip('track_voice', line.clipId);
                        }}
                        className="flex items-center gap-1.5 min-w-0 text-left"
                      >
                        <Play className="w-2.5 h-2.5 shrink-0 fill-current studio-accent-text" />
                        <span className="text-[10px] font-mono font-semibold studio-text truncate">
                          {String(idx + 1).padStart(2, '0')} · {line.speaker}
                        </span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[9.5px] font-mono studio-text-muted">
                          {line.startSec.toFixed(1)}s
                        </span>
                        <button
                          type="button"
                          aria-label={`Edit line ${idx + 1}`}
                          onClick={() => {
                            if (isEditing) {
                              setEditingClipId(null);
                            } else {
                              setEditingClipId(line.clipId);
                              setEditDraft(line.text);
                            }
                          }}
                          className="h-5 w-5 rounded studio-ghost flex items-center justify-center"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete line ${idx + 1}`}
                          onClick={() => handleDeleteTranscriptLine(line.clipId)}
                          className="h-5 w-5 rounded studio-ghost hover:text-rose-400 flex items-center justify-center"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-1.5 mt-1">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full p-1.5 rounded bg-black/20 border studio-border text-[11px] studio-text leading-snug focus:outline-none resize-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingClipId(null)}
                            className="h-6 px-2 rounded studio-btn text-[10px] studio-text"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveTranscriptEdit(line.clipId)}
                            className="h-6 px-2 rounded btn-luminous text-[10px] font-semibold flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Sync Caption</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTimeSec(line.startSec + 0.05);
                          selectClip('track_voice', line.clipId);
                        }}
                        className="w-full text-left text-[11px] studio-text-secondary leading-snug hover:opacity-100"
                      >
                        {line.text}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI DIRECTOR (USER-CONFIGURED PROVIDER STRUCTURED EDIT PLANS) */}
      {tab === 'director' && (
        <div className="space-y-2.5" data-testid="ai-director-tab">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ai-director-input" className="text-[11px] font-medium studio-text block">
              AI Director Prompt
            </label>
            <button
              type="button"
              data-testid="ai-director-settings-btn"
              onClick={() => openSettingsSection('ai')}
              className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-mono studio-text-secondary flex items-center gap-1"
            >
              <Settings className="w-2.5 h-2.5" />
              <span>{directorConfigured ? 'API Ready' : 'Configure API'}</span>
            </button>
          </div>
          <div className="space-y-1">
            <textarea
              id="ai-director-input"
              rows={3}
              value={directorPrompt}
              onChange={(e) => setDirectorPrompt(e.target.value)}
              placeholder="Describe look, framing, pacing, or title rewrites..."
              className="w-full p-2 rounded-md glass-well text-[11px] studio-text leading-snug focus:outline-none resize-none"
            />
          </div>

          <button
            type="button"
            data-testid="ai-director-run-btn"
            disabled={directorBusy || !directorPrompt.trim()}
            onClick={() => void handleRunDirector()}
            className="w-full h-8 px-2.5 rounded-md btn-luminous text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {directorBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>{directorBusy ? 'Directing Timeline...' : 'Run AI Director'}</span>
          </button>

          {directorSteps.length > 0 && (
            <div className="p-2 rounded-lg glass-well space-y-1">
              <div className="text-[10px] font-mono studio-accent-text uppercase">
                Applied Plan
              </div>
              {directorSteps.map((step, i) => (
                <div key={i} className="text-[10.5px] studio-text-secondary leading-snug">
                  • {step}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1 pt-1">
            <div className="text-[10px] studio-text-muted">Quick Directions</div>
            {DIRECTOR_PRESETS.map((preset, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setDirectorPrompt(preset)}
                className="w-full px-2 py-1.5 rounded-md studio-btn text-left text-[10.5px] studio-text-secondary leading-snug"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
