import React, { useState } from 'react';
import {
  ArrowRightToLine,
  CornerDownRight,
  Loader2,
  Play,
  Settings,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { AI_VOICE_PRESETS, useSettingsStore } from '../store/settingsStore';
import {
  SFX_CATALOG,
  SFX_DURATION_OPTIONS,
  buildSfxClipPlacement,
  spotSfxToTimelineCuts,
  type SfxCatalogEntry,
  type SfxPlacementMode,
} from '../utils/sfxStudioOps';

export const SfxAudioStudioPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const previewSfx = useEditorStore((s) => s.previewSfx);
  const previewVoiceover = useEditorStore((s) => s.previewVoiceover);
  const addVocalDialogClip = useEditorStore((s) => s.addVocalDialogClip);
  const synthesizeAiSpeechLine = useEditorStore((s) => s.synthesizeAiSpeechLine);
  const synthesizeAllDemoDialogs = useEditorStore((s) => s.synthesizeAllDemoDialogs);

  const openSettingsSection = useSettingsStore((s) => s.openSettingsSection);
  const aiApiKey = useSettingsStore((s) => s.aiApiKey);
  const aiBaseUrl = useSettingsStore((s) => s.prefs.aiBaseUrl);
  const aiTtsEndpoint = useSettingsStore((s) => s.prefs.aiTtsEndpoint);
  const ttsConfigured = Boolean(aiApiKey.trim() && (aiTtsEndpoint.trim() || aiBaseUrl.trim()));

  // AI TTS state
  const [vocalSpeaker, setVocalSpeaker] = useState<'ALEX · HOST' | 'NOVA · DESIGN'>('ALEX · HOST');
  const [aiVoice, setAiVoice] = useState<string>('alloy');
  const [vocalDraft, setVocalDraft] = useState(
    'Drop animated WebGL shaders, cut with Razor C, and export at 60 FPS.',
  );
  const [speechBusy, setSpeechBusy] = useState<'line' | 'batch' | null>(null);
  const [speechStatus, setSpeechStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // SFX Synth & Cut-Spotter state
  const [sfxDurationSec, setSfxDurationSec] = useState<number>(0.9);
  const [sfxGainDb, setSfxGainDb] = useState<number>(-2.0);
  const [sfxFadeOutSec, setSfxFadeOutSec] = useState<number>(0.25);
  const [sfxMode, setSfxMode] = useState<SfxPlacementMode>('playhead');
  const [sfxStatus, setSfxStatus] = useState<string | null>(null);

  const handleDropSfx = (entry: SfxCatalogEntry) => {
    previewSfx(entry.id);
    const res = buildSfxClipPlacement(project, entry, {
      mode: sfxMode,
      atTimeSec: currentTimeSec,
      durationSec: sfxDurationSec,
      gainDb: sfxGainDb,
      fadeOutSec: sfxFadeOutSec,
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setSfxStatus(`Dropped ${entry.name} (${res.durationSec}s @ ${res.startSec.toFixed(2)}s)`);
  };

  const handleSpotCuts = (entry: SfxCatalogEntry) => {
    previewSfx(entry.id);
    const res = spotSfxToTimelineCuts(project, entry, {
      durationSec: sfxDurationSec,
      gainDb: sfxGainDb,
      fadeOutSec: sfxFadeOutSec,
    });
    if (!res) return;
    if (res.addedCount === 0) {
      setSfxStatus(`All scene cuts already sweetened near ${entry.name}.`);
      return;
    }
    commitProject(res.project);
    if (res.firstClipId) {
      selectClip(res.trackId, res.firstClipId);
    }
    if (res.firstStartSec !== null) {
      setCurrentTimeSec(Number(res.firstStartSec.toFixed(2)));
    }
    setSfxStatus(`Spotted ${res.addedCount} ${entry.name} hits at scene cuts`);
  };

  return (
    <div data-testid="sfx-audio-studio-panel" className="flex-1 overflow-y-auto p-2 space-y-2">
      {/* Custom Vocal Dialog + AI TTS Studio */}
      <div className="p-2 rounded-lg glass-well border studio-border space-y-1.5" data-testid="ai-tts-panel">
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold studio-text flex items-center gap-1.5 whitespace-nowrap truncate">
            <Sparkles className="w-3.5 h-3.5 studio-accent-text shrink-0" />
            <span>AI TTS</span>
          </span>
          <button
            type="button"
            data-testid="ai-tts-settings-btn"
            onClick={() => openSettingsSection('ai')}
            title="Configure AI TTS provider URL & API key"
            className="h-5 px-2 rounded studio-btn text-[9.5px] font-mono studio-text-secondary flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Settings className="w-2.5 h-2.5 shrink-0" />
            <span>{ttsConfigured ? 'API Ready' : 'Set Key'}</span>
          </button>
        </div>

        <div className="grid grid-cols-[minmax(0,0.88fr)_minmax(0,1.35fr)] gap-1.5">
          <select
            aria-label="Vocal speaker cast"
            value={vocalSpeaker}
            onChange={(e) => {
              const nextSpeaker = e.target.value as 'ALEX · HOST' | 'NOVA · DESIGN';
              setVocalSpeaker(nextSpeaker);
              setAiVoice(nextSpeaker === 'NOVA · DESIGN' ? 'nova' : 'alloy');
            }}
            className="w-full min-w-0 h-6 px-1.5 rounded-md glass-well border studio-border studio-text text-[10px] font-mono outline-none"
          >
            <option value="ALEX · HOST">Alex · Host</option>
            <option value="NOVA · DESIGN">Nova · Design</option>
          </select>
          <select
            aria-label="AI TTS voice"
            data-testid="ai-tts-drawer-voice"
            value={aiVoice}
            onChange={(e) => setAiVoice(e.target.value)}
            className="w-full min-w-0 h-6 px-1.5 rounded-md glass-well border studio-border studio-text text-[10px] font-mono outline-none"
          >
            {AI_VOICE_PRESETS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <textarea
          rows={2}
          aria-label="Custom vocal dialog text"
          value={vocalDraft}
          onChange={(e) => setVocalDraft(e.target.value)}
          placeholder="Write a vocal dialog line..."
          className="w-full px-2 py-1 rounded-md glass-well border studio-border studio-text text-[10.5px] leading-snug outline-none resize-none"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              previewVoiceover(
                vocalDraft,
                vocalSpeaker,
                vocalSpeaker === 'NOVA · DESIGN' ? 1.06 : 1.03,
                vocalSpeaker === 'NOVA · DESIGN' ? 1.08 : 0.96,
              )
            }
            title="Audition line via browser speech"
            className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium studio-text flex items-center gap-1 shrink-0"
          >
            <Play className="w-2.5 h-2.5 fill-current" />
            <span>Test</span>
          </button>
          <button
            type="button"
            data-testid="run-ai-tts-btn"
            disabled={speechBusy !== null || !vocalDraft.trim()}
            onClick={async () => {
              setSpeechBusy('line');
              setSpeechStatus(null);
              const res = await synthesizeAiSpeechLine({
                text: vocalDraft,
                speaker: vocalSpeaker,
                voiceName: aiVoice,
              });
              setSpeechBusy(null);
              if (res.ok) {
                setSpeechStatus({
                  ok: true,
                  text: `AI TTS generated (${res.voiceName}) + added synced subtitle!`,
                });
              } else {
                setSpeechStatus({
                  ok: false,
                  text: res.error ?? 'AI TTS failed.',
                });
              }
            }}
            className="flex-1 h-6 px-2 rounded-md btn-luminous text-[10.5px] font-semibold flex items-center justify-center gap-1 disabled:opacity-60"
          >
            {speechBusy === 'line' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3" />
            )}
            <span>AI TTS + Add</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="run-ai-tts-batch-btn"
            disabled={speechBusy !== null}
            onClick={async () => {
              setSpeechBusy('batch');
              setSpeechStatus(null);
              const res = await synthesizeAllDemoDialogs(false);
              setSpeechBusy(null);
              if (res.ok) {
                setSpeechStatus({
                  ok: true,
                  text: `AI TTS synthesized ${res.generatedCount ?? 0} vocal tracks!`,
                });
              } else {
                setSpeechStatus({
                  ok: false,
                  text: res.error ?? 'Batch AI TTS failed.',
                });
              }
            }}
            className="flex-1 h-6 px-2 rounded-md studio-accent-active border text-[10px] font-semibold flex items-center justify-center gap-1 disabled:opacity-60"
          >
            {speechBusy === 'batch' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Volume2 className="w-3 h-3" />
            )}
            <span>Batch AI TTS</span>
          </button>
          <button
            type="button"
            onClick={() =>
              addVocalDialogClip(
                vocalSpeaker,
                vocalDraft,
                vocalSpeaker === 'NOVA · DESIGN' ? 1.06 : 1.03,
                vocalSpeaker === 'NOVA · DESIGN' ? 1.08 : 0.96,
              )
            }
            title="Add quick caption + browser speech clip without API call"
            className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium studio-text shrink-0"
          >
            + Quick
          </button>
        </div>

        {speechStatus && (
          <div
            role="status"
            data-testid="ai-tts-status"
            className={`px-2 py-1 rounded-md border text-[10px] leading-snug space-y-1 ${
              speechStatus.ok
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div>{speechStatus.text}</div>
            {!speechStatus.ok && (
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
      </div>

      {/* SFX Synth & Cut-Spotter Controls */}
      <div className="p-2 rounded-lg glass-well border studio-border space-y-1.5" data-testid="sfx-tuner-box">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10.5px] font-semibold studio-text">SFX Synth &amp; Spotter</span>
          <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="SFX duration">
            {SFX_DURATION_OPTIONS.map((sec) => {
              const active = sfxDurationSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`sfx-dur-${sec}`}
                  aria-pressed={active}
                  onClick={() => setSfxDurationSec(sec)}
                  className={`h-5 px-1 rounded text-[8.5px] font-mono tabular-nums transition-colors ${
                    active ? 'studio-accent-active' : 'studio-ghost'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
          <label className="space-y-0.5">
            <div className="flex items-center justify-between studio-text-muted">
              <span>Gain</span>
              <span className="font-mono tabular-nums">
                {sfxGainDb >= 0 ? `+${sfxGainDb.toFixed(1)}` : sfxGainDb.toFixed(1)}dB
              </span>
            </div>
            <input
              type="range"
              data-testid="sfx-gain-slider"
              aria-label="SFX drop gain dB"
              min={-12}
              max={6}
              step={0.5}
              value={sfxGainDb}
              onChange={(e) => setSfxGainDb(Number(e.target.value))}
              className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex items-center justify-between studio-text-muted">
              <span>Fade Out</span>
              <span className="font-mono tabular-nums">{sfxFadeOutSec.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              data-testid="sfx-fade-slider"
              aria-label="SFX fade out seconds"
              min={0}
              max={0.8}
              step={0.05}
              value={sfxFadeOutSec}
              onChange={(e) => setSfxFadeOutSec(Number(e.target.value))}
              className="w-full h-1 accent-[var(--studio-accent)] cursor-pointer block"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1" role="group" aria-label="SFX placement mode">
          <button
            type="button"
            data-testid="sfx-mode-playhead"
            aria-pressed={sfxMode === 'playhead'}
            onClick={() => setSfxMode('playhead')}
            className={`h-5 px-1 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
              sfxMode === 'playhead'
                ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                : 'glass-well studio-border studio-text-muted'
            }`}
          >
            <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
            <span>@ Play</span>
          </button>
          <button
            type="button"
            data-testid="sfx-mode-preroll"
            aria-pressed={sfxMode === 'preroll'}
            title="Offset -0.25s before playhead for anticipation swooshes"
            onClick={() => setSfxMode('preroll')}
            className={`h-5 px-1 rounded text-[9px] font-medium flex items-center justify-center border transition-colors ${
              sfxMode === 'preroll'
                ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                : 'glass-well studio-border studio-text-muted'
            }`}
          >
            <span>Pre -0.25s</span>
          </button>
          <button
            type="button"
            data-testid="sfx-mode-append"
            aria-pressed={sfxMode === 'append'}
            onClick={() => setSfxMode('append')}
            className={`h-5 px-1 rounded text-[9px] font-medium flex items-center justify-center gap-0.5 border transition-colors ${
              sfxMode === 'append'
                ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                : 'glass-well studio-border studio-text-muted'
            }`}
          >
            <ArrowRightToLine className="w-2.5 h-2.5 shrink-0" />
            <span>End</span>
          </button>
        </div>

        {sfxStatus && (
          <div
            data-testid="sfx-status-msg"
            className="text-[10px] font-mono px-2 py-0.5 rounded glass-well border studio-border studio-accent-text truncate"
          >
            {sfxStatus}
          </div>
        )}
      </div>

      {/* Synth SFX Cards */}
      {SFX_CATALOG.map((sfx) => (
        <div
          key={sfx.id}
          data-testid={`sfx-card-${sfx.id}`}
          className="p-2 rounded-lg studio-btn space-y-1.5 transition-all"
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold studio-text truncate">{sfx.name}</div>
              <div className="text-[10px] studio-text-muted truncate">{sfx.detail}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid={`sfx-preview-${sfx.id}`}
                onClick={() => previewSfx(sfx.id)}
                aria-label={`Preview ${sfx.name}`}
                className="h-6 w-6 rounded-md studio-btn flex items-center justify-center"
              >
                <Play className="w-3 h-3 fill-current" />
              </button>
              <button
                type="button"
                data-testid={`sfx-drop-${sfx.id}`}
                onClick={() => handleDropSfx(sfx)}
                aria-label={`Drop ${sfx.name} SFX`}
                className="h-6 px-2 rounded-md btn-luminous text-[10.5px] font-semibold"
              >
                Drop
              </button>
            </div>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="h-4 flex-1 flex items-end gap-0.5 px-0.5 opacity-85">
              {sfx.bars.map((h, i) => (
                <div
                  key={i}
                  style={{ height: `${h}%` }}
                  className="flex-1 rounded-sm bg-emerald-500/80 dark:bg-emerald-400/80"
                />
              ))}
            </div>
            <button
              type="button"
              data-testid={`sfx-spot-${sfx.id}`}
              onClick={() => handleSpotCuts(sfx)}
              title={`Automatically place ${sfx.name} on uncovered visual cuts & markers`}
              className="h-5 px-1.5 rounded glass-well border studio-border hover:border-[var(--studio-accent)]/70 text-[9px] font-medium studio-text flex items-center gap-0.5 shrink-0 transition-colors"
            >
              <Zap className="w-2.5 h-2.5 studio-accent-text" />
              <span>Spot Cuts</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
