import React, { useMemo, useState } from 'react';
import {
  Loader2,
  Mic,
  RefreshCw,
  Settings,
  Subtitles,
  Upload,
} from 'lucide-react';
import { generateDemoSrt } from '../engine/srtParser';
import { useEditorStore } from '../store/editorStore';
import { useSettingsStore } from '../store/settingsStore';
import {
  CAPTION_ACCENT_SWATCHES,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLE_PRESETS,
  applyCaptionLookToProject,
  detectActiveCaptionStyle,
  exportTimelineCaptionsToSrt,
  type CaptionVisualStyleId,
} from '../utils/captionStylePresets';
import { CaptionCueEditor } from './CaptionCueEditor';

const CAPTION_SCALE_OPTIONS = [0.85, 1.0, 1.15];

export const CaptionsStudioPanel: React.FC = () => {
  const [captionsSubTab, setCaptionsSubTab] = useState<'cues' | 'import'>('cues');
  const [srtDraft, setSrtDraft] = useState(() => generateDemoSrt(15));
  const [captionAccent, setCaptionAccent] = useState('#38bdf8');
  const [captionStatus, setCaptionStatus] = useState<string | null>(null);
  const [sttSelectedAssetId, setSttSelectedAssetId] = useState<string>('');
  const [sttBusy, setSttBusy] = useState(false);
  const [sttStatus, setSttStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const project = useEditorStore((s) => s.project);
  const importSrtCaptions = useEditorStore((s) => s.importSrtCaptions);
  const transcribeAudioWithAiStt = useEditorStore((s) => s.transcribeAudioWithAiStt);
  const commitProject = useEditorStore((s) => s.commitProject);
  const openSettingsSection = useSettingsStore((s) => s.openSettingsSection);
  const aiApiKey = useSettingsStore((s) => s.aiApiKey);
  const aiBaseUrl = useSettingsStore((s) => s.prefs.aiBaseUrl);
  const aiSttEndpoint = useSettingsStore((s) => s.prefs.aiSttEndpoint);

  const sttConfigured = Boolean(
    aiApiKey.trim() && (aiSttEndpoint.trim() || aiBaseUrl.trim()),
  );

  const projectAudioAssets = useMemo(
    () => project.assets.filter((a) => a.type === 'audio' || a.type === 'sfx'),
    [project.assets],
  );
  const activeSttAssetId =
    projectAudioAssets.some((a) => a.id === sttSelectedAssetId)
      ? sttSelectedAssetId
      : projectAudioAssets[0]?.id ?? '';

  const activeCaptionLook = useMemo(() => detectActiveCaptionStyle(project), [project]);

  const handleApplyCaptionLook = (opts: {
    styleId?: CaptionVisualStyleId;
    accentColor?: string;
    offsetY?: number;
    scale?: number;
  }) => {
    if (opts.accentColor) {
      setCaptionAccent(opts.accentColor);
    }
    const { project: next, updatedCount } = applyCaptionLookToProject(project, opts);
    if (updatedCount > 0) {
      commitProject(next);
      const label = opts.styleId
        ? CAPTION_STYLE_PRESETS.find((p) => p.id === opts.styleId)?.name ?? opts.styleId
        : opts.offsetY !== undefined
          ? CAPTION_POSITION_PRESETS.find((p) => p.y === opts.offsetY)?.label ?? `${opts.offsetY}px`
          : opts.scale !== undefined
            ? `${opts.scale}× size`
            : 'Highlight accent';
      setCaptionStatus(`Applied "${label}" across ${updatedCount} timeline caption(s).`);
    } else {
      setCaptionStatus('No caption clips on timeline yet — generate or import SRT below.');
    }
  };

  return (
    <div
      className="flex-1 overflow-y-auto p-2.5 space-y-2.5"
      data-testid="captions-studio-panel"
    >
      {/* Subtab Switch: Live Cues vs Styles / AI STT / SRT */}
      <div
        role="tablist"
        aria-label="Captions workspace mode"
        className="grid grid-cols-2 gap-1 p-0.5 rounded-lg glass-well border studio-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={captionsSubTab === 'cues'}
          data-testid="captions-subtab-cues"
          onClick={() => setCaptionsSubTab('cues')}
          className={`h-6 rounded-md text-[10.5px] font-semibold transition-all whitespace-nowrap ${
            captionsSubTab === 'cues' ? 'studio-accent-active' : 'studio-ghost'
          }`}
        >
          Live Cues ({activeCaptionLook.clipCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={captionsSubTab === 'import'}
          data-testid="captions-subtab-import"
          onClick={() => setCaptionsSubTab('import')}
          className={`h-6 rounded-md text-[10.5px] font-semibold transition-all whitespace-nowrap ${
            captionsSubTab === 'import' ? 'studio-accent-active' : 'studio-ghost'
          }`}
        >
          Styles &amp; SRT
        </button>
      </div>

      {captionsSubTab === 'cues' ? (
        <CaptionCueEditor onOpenImportTab={() => setCaptionsSubTab('import')} />
      ) : (
        <>
          <div
            className="p-2.5 rounded-lg glass-well border studio-border space-y-2"
            data-testid="caption-style-presets"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium studio-text">Caption Look Presets</span>
              <span className="text-[9.5px] font-mono tabular-nums studio-text-muted">
                {activeCaptionLook.clipCount} clips
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {CAPTION_STYLE_PRESETS.map((preset) => {
                const isActive = activeCaptionLook.styleId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`caption-style-${preset.id}`}
                    aria-pressed={isActive}
                    onClick={() => handleApplyCaptionLook({ styleId: preset.id })}
                    className={`p-2 rounded-md border text-left transition-all ${
                      isActive
                        ? 'studio-accent-active'
                        : 'studio-btn studio-border hover:border-[var(--studio-accent)]/60'
                    }`}
                  >
                    <div className="text-[10.5px] font-semibold studio-text truncate">
                      {preset.name}
                    </div>
                    <div className="text-[9px] studio-text-muted leading-tight mt-0.5 line-clamp-2">
                      {preset.detail}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-1 border-t studio-border">
              <span className="text-[9.5px] studio-text-muted">Word Accent</span>
              <div className="flex items-center gap-1.5">
                {CAPTION_ACCENT_SWATCHES.map((sw) => {
                  const activeSw =
                    activeCaptionLook.accentColor.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      data-testid={`caption-accent-${sw.id}`}
                      aria-label={`Apply ${sw.label} caption highlight`}
                      title={`${sw.label} (${sw.hex})`}
                      onClick={() => handleApplyCaptionLook({ accentColor: sw.hex })}
                      className={`w-4 h-4 rounded-full border transition-transform hover:scale-110 ${
                        activeSw
                          ? 'ring-2 ring-white/80 scale-110 border-black/40'
                          : 'border-white/25'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Placement & Scale Batch Controls */}
            <div className="space-y-1.5 pt-1 border-t studio-border">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] studio-text-muted shrink-0">Zone</span>
                <div className="flex items-center gap-1">
                  {CAPTION_POSITION_PRESETS.map((pos) => {
                    const activePos = Math.abs(activeCaptionLook.offsetY - pos.y) <= 15;
                    return (
                      <button
                        key={pos.id}
                        type="button"
                        data-testid={`caption-pos-${pos.id}`}
                        aria-pressed={activePos}
                        onClick={() => handleApplyCaptionLook({ offsetY: pos.y })}
                        className={`h-5 px-1.5 rounded border text-[9px] font-medium whitespace-nowrap transition-colors ${
                          activePos ? 'studio-accent-active' : 'studio-btn'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] studio-text-muted shrink-0">Size</span>
                <div className="flex items-center gap-1">
                  {CAPTION_SCALE_OPTIONS.map((sc) => {
                    const activeSc = Math.abs(activeCaptionLook.scale - sc) < 0.05;
                    return (
                      <button
                        key={sc}
                        type="button"
                        data-testid={`caption-scale-${sc}`}
                        aria-pressed={activeSc}
                        onClick={() => handleApplyCaptionLook({ scale: sc })}
                        className={`h-5 px-1.5 rounded border text-[9px] font-mono whitespace-nowrap transition-colors ${
                          activeSc ? 'studio-accent-active' : 'studio-btn'
                        }`}
                      >
                        {sc}×
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {captionStatus && (
            <div
              role="status"
              data-testid="caption-look-status"
              className="text-[10px] px-2.5 py-1.5 rounded-md glass-well border studio-border studio-accent-text"
            >
              {captionStatus}
            </div>
          )}

          {/* AI STT · Speech-to-Text Captions */}
          <div
            className="p-2.5 rounded-lg glass-well border studio-border space-y-2"
            data-testid="ai-stt-panel"
          >
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold studio-text flex items-center gap-1.5 whitespace-nowrap truncate">
                <Mic className="w-3.5 h-3.5 studio-accent-text shrink-0" />
                <span>AI STT</span>
              </span>
              <button
                type="button"
                data-testid="ai-stt-settings-btn"
                onClick={() => openSettingsSection('ai')}
                title="Configure AI STT provider URL & API key"
                className="h-6 px-2 rounded studio-btn text-[10px] font-mono studio-text-secondary flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Settings className="w-2.5 h-2.5 shrink-0" />
                <span>{sttConfigured ? 'API Ready' : 'Set Key'}</span>
              </button>
            </div>

            <p className="text-[10px] studio-text-muted leading-snug">
              Transcribe a project audio track or uploaded MP3/WAV into timed timeline captions using your AI STT provider.
            </p>

            {projectAudioAssets.length > 0 && (
              <select
                aria-label="Select project audio asset for AI STT"
                data-testid="ai-stt-asset-select"
                value={activeSttAssetId}
                onChange={(e) => setSttSelectedAssetId(e.target.value)}
                className="w-full h-7 px-2 rounded-md glass-well border studio-border text-[10.5px] font-mono studio-text outline-none"
              >
                {projectAudioAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="run-ai-stt-btn"
                disabled={sttBusy || !activeSttAssetId}
                onClick={async () => {
                  setSttBusy(true);
                  setSttStatus(null);
                  const res = await transcribeAudioWithAiStt({
                    assetId: activeSttAssetId,
                    accentColor: captionAccent,
                  });
                  setSttBusy(false);
                  if (res.ok) {
                    setSttStatus({
                      ok: true,
                      text: `AI STT added ${res.cueCount ?? 0} timed captions to timeline.`,
                    });
                  } else {
                    setSttStatus({
                      ok: false,
                      text: res.error ?? 'AI STT failed.',
                    });
                  }
                }}
                className="flex-1 h-7 px-2 rounded-md btn-luminous text-[11px] font-semibold whitespace-nowrap flex items-center justify-center gap-1.5 disabled:opacity-55"
              >
                {sttBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Mic className="w-3 h-3" />
                )}
                <span>{sttBusy ? 'Transcribing...' : 'AI STT'}</span>
              </button>

              <label className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium studio-text flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap">
                <Upload className="w-3 h-3 studio-text-muted" />
                <span>Upload Audio</span>
                <input
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/mp3,audio/mp4,audio/webm,audio/ogg,.wav,.mp3,.m4a,.ogg,.webm"
                  disabled={sttBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setSttBusy(true);
                    setSttStatus(null);
                    try {
                      const dataUrl = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result ?? ''));
                        reader.onerror = () => reject(new Error('Failed to read audio file.'));
                        reader.readAsDataURL(file);
                      });
                      const res = await transcribeAudioWithAiStt({
                        audioBase64: dataUrl,
                        filename: file.name,
                        mimeType: file.type || 'audio/wav',
                        accentColor: captionAccent,
                      });
                      if (res.ok) {
                        setSttStatus({
                          ok: true,
                          text: `AI STT transcribed "${file.name}" into ${res.cueCount ?? 0} captions.`,
                        });
                      } else {
                        setSttStatus({
                          ok: false,
                          text: res.error ?? 'AI STT failed.',
                        });
                      }
                    } catch (err) {
                      setSttStatus({
                        ok: false,
                        text: err instanceof Error ? err.message : 'Unable to read audio file.',
                      });
                    } finally {
                      setSttBusy(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {sttStatus && (
              <div
                role="status"
                data-testid="ai-stt-status"
                className={`px-2 py-1.5 rounded-md border text-[10px] leading-snug space-y-1 ${
                  sttStatus.ok
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
                }`}
              >
                <div>{sttStatus.text}</div>
                {!sttStatus.ok && (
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

          <div className="p-2.5 rounded-lg glass-well border studio-border space-y-2">
            <div className="text-[11px] font-medium studio-text">
              Word-Highlight Captions
            </div>
            <p className="text-[10px] studio-text-muted leading-snug">
              Insert demo timed captions across your sequence or import any standard .srt subtitle track.
            </p>
            <button
              type="button"
              onClick={() => {
                const generated = generateDemoSrt(project.project.durationSec);
                setSrtDraft(generated);
                const res = importSrtCaptions(generated, captionAccent);
                setCaptionStatus(
                  res.ok
                    ? `Inserted ${res.count} timed caption clips onto timeline.`
                    : res.error ?? 'Failed to insert captions.',
                );
              }}
              className="w-full h-7 px-2 rounded-md studio-btn text-[11px] font-medium studio-text whitespace-nowrap flex items-center justify-center gap-1.5"
            >
              <Subtitles className="w-3.5 h-3.5 shrink-0" />
              <span>Insert Sample Captions</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex-1 h-7 px-2 rounded-md studio-btn text-[11px] font-medium studio-text flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3 h-3 studio-text-muted" />
              <span>Import .srt File</span>
              <input
                type="file"
                accept=".srt,.vtt,.txt"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const txt = await f.text();
                  setSrtDraft(txt);
                  const res = importSrtCaptions(txt, captionAccent);
                  setCaptionStatus(
                    res.ok
                      ? `Imported ${res.count} captions from ${f.name}.`
                      : res.error ?? 'Invalid SRT file.',
                  );
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            <div className="flex items-center gap-1.5 px-2 h-7 rounded-md glass-well border studio-border shrink-0">
              <input
                aria-label="Caption highlight color"
                type="color"
                value={captionAccent}
                onChange={(e) => setCaptionAccent(e.target.value)}
                className="w-3.5 h-3.5 bg-transparent border-0 cursor-pointer"
              />
              <span className="text-[10px] font-mono studio-text-muted">Hi</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label htmlFor="srt-editor-textarea" className="text-[10px] studio-text-muted">
                SRT Subtitle Script
              </label>
              <button
                type="button"
                data-testid="sync-srt-from-timeline-btn"
                onClick={() => {
                  const synced = exportTimelineCaptionsToSrt(project);
                  if (!synced) {
                    setCaptionStatus('No timeline caption clips to sync into SRT.');
                    return;
                  }
                  setSrtDraft(synced);
                  setCaptionStatus('Synced live timeline captions into SRT script.');
                }}
                className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-mono flex items-center gap-1"
              >
                <RefreshCw className="w-2.5 h-2.5" />
                <span>Pull Timeline</span>
              </button>
            </div>
            <textarea
              id="srt-editor-textarea"
              data-testid="srt-editor-textarea"
              rows={8}
              value={srtDraft}
              onChange={(e) => setSrtDraft(e.target.value)}
              spellCheck={false}
              className="w-full p-2 rounded-md glass-well border studio-border text-[10px] font-mono studio-text leading-relaxed focus:outline-none resize-none"
            />
          </div>

          <button
            type="button"
            data-testid="apply-srt-timeline-btn"
            onClick={() => {
              const res = importSrtCaptions(srtDraft, captionAccent);
              setCaptionStatus(
                res.ok
                  ? `Applied ${res.count} SRT caption clips to track_captions.`
                  : res.error ?? 'Could not parse SRT text.',
              );
            }}
            className="w-full h-7 rounded-md studio-btn text-xs font-medium studio-text"
          >
            Apply SRT to Timeline
          </button>
        </>
      )}
    </div>
  );
};
