import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FileJson,
  Film,
  HardDriveDownload,
  Loader2,
  Package,
  RefreshCw,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import { isLocalServerOrigin } from '../utils/runtimeEnv';
import {
  buildAgentConnectConfigs,
  buildLaunchCommand,
  DEFAULT_STARTUP_OPTIONS,
  formatBytesHuman,
  getPortableBuildRecipe,
  type AgentClientId,
  type LaunchRunnerKind,
  type PortableStartMode,
  type PortableTargetOs,
  type StartupLaunchOptions,
} from '../engine/portablePackager';
import { generateTypeScriptCompositionCode } from '../engine/aiEditingSkills';
import {
  buildExportDeliveryPresets,
  computeExportEstimate,
  type ExportDeliveryPresetId,
} from '../utils/exportPresets';
import {
  buildRangeAwareFfmpegCommand,
  resolveEncoderSelection,
} from '../utils/deliveryExport';
import { PreflightAuditPanel } from './PreflightAuditPanel';
import { CreatorDeliverablesPanel } from './CreatorDeliverablesPanel';

function triggerDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface NativeCapsSummary {
  ffmpegAvailable: boolean;
  availableEncoders: string[];
  recommendedEncoder: string;
}

interface PortableStatus {
  runtime: string;
  singleFileHtmlReady: boolean;
  singleFileHtmlBytes: number;
  singleFileHtmlUpdatedAt?: string | null;
  rustCrateReady?: boolean;
  localMcpUrl?: string;
  mcpUrl?: string;
}

type ExportModalTab = 'export' | 'typescript' | 'portable';

const START_MODES: Array<{ id: PortableStartMode; label: string; desc: string }> = [
  { id: 'webui', label: 'WebUI Studio', desc: 'Full HTML editor + Rust/MCP backend' },
  { id: 'headless', label: 'Headless (No WebUI)', desc: 'Backend + MCP + disk watch, zero UI' },
  { id: 'mcp-stdio', label: 'MCP Stdio', desc: 'Zero-port stdin/stdout agent pipe' },
  { id: 'mcp-http', label: 'MCP HTTP Only', desc: 'Minimal /mcp + /api/state daemon' },
  { id: 'render', label: 'Headless Render', desc: 'One-shot CLI FFmpeg video export' },
  { id: 'check', label: 'System Check', desc: 'Print GPU/FFmpeg diagnostics JSON' },
];

export const ExportModal: React.FC = () => {
  const open = useEditorStore((s) => s.exportModalOpen);
  const project = useEditorStore((s) => s.project);
  const workArea = useEditorStore((s) => s.workArea);
  const engine = useEditorStore((s) => s.engine);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);

  const [tab, setTab] = useState<ExportModalTab>('export');
  const [deliveryPresetId, setDeliveryPresetId] =
    useState<ExportDeliveryPresetId>('project_native');
  const [exportRange, setExportRange] = useState<'full' | 'workarea'>('full');
  const [renderingWebm, setRenderingWebm] = useState(false);
  const [renderingNative, setRenderingNative] = useState(false);
  const [selectedEncoder, setSelectedEncoder] = useState<string>('auto');
  const [nativeCaps, setNativeCaps] = useState<NativeCapsSummary | null>(null);
  const [nativeDownloadUrl, setNativeDownloadUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Portable single-file launcher + Rust binary state
  const [portableStatus, setPortableStatus] = useState<PortableStatus | null>(null);
  const [buildingHtml, setBuildingHtml] = useState(false);
  const [portableError, setPortableError] = useState<string | null>(null);
  const [targetOs, setTargetOs] = useState<PortableTargetOs>('linux');
  const [launchRunner, setLaunchRunner] = useState<LaunchRunnerKind>('linux-script');
  const [launchOpts, setLaunchOpts] = useState<StartupLaunchOptions>(DEFAULT_STARTUP_OPTIONS);
  const [agentClient, setAgentClient] = useState<AgentClientId>('opencode');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setExportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setExportModalOpen]);

  useEffect(() => {
    if (!open || !isLocalServerOrigin()) return;
    let active = true;
    fetch('/api/native/capabilities')
      .then((r) => r.json())
      .then((json: { ok?: boolean; capabilities?: NativeCapsSummary }) => {
        if (active && json.ok && json.capabilities) {
          setNativeCaps(json.capabilities);
        }
      })
      .catch(() => {});

    fetch('/api/portable/status')
      .then((r) => r.json())
      .then((json: PortableStatus & { ok?: boolean }) => {
        if (active && json.ok) {
          setPortableStatus(json);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [open]);

  const deliveryPresets = useMemo(() => buildExportDeliveryPresets(project), [project]);
  const activePreset = useMemo(
    () => deliveryPresets.find((p) => p.id === deliveryPresetId) ?? deliveryPresets[0],
    [deliveryPresets, deliveryPresetId],
  );
  const activeRange = useMemo(
    () =>
      exportRange === 'workarea' && workArea && workArea.outSec > workArea.inSec
        ? { inSec: workArea.inSec, outSec: workArea.outSec }
        : null,
    [exportRange, workArea],
  );
  const activeDurationSec = activeRange
    ? Math.max(0.2, activeRange.outSec - activeRange.inSec)
    : project.project.durationSec;
  const exportEstimate = useMemo(
    () => computeExportEstimate(activePreset, activeDurationSec),
    [activePreset, activeDurationSec],
  );

  const resolvedEncoderLabel = resolveEncoderSelection(
    selectedEncoder,
    nativeCaps?.recommendedEncoder,
  );

  const ffmpegCommand = useMemo(
    () =>
      buildRangeAwareFfmpegCommand({
        projectId: project.project.id,
        width: activePreset.width,
        height: activePreset.height,
        fps: activePreset.fps,
        encoder: resolvedEncoderLabel,
        videoBitrateMbps: activePreset.videoBitrateMbps,
        targetLufs: activePreset.targetLufs,
        truePeakDb: project.audioMaster.truePeakDb,
        range: activeRange,
      }),
    [project.project.id, project.audioMaster.truePeakDb, activePreset, resolvedEncoderLabel, activeRange],
  );

  const portableRecipe = useMemo(() => getPortableBuildRecipe(targetOs), [targetOs]);
  const generatedLaunchCmd = useMemo(
    () => buildLaunchCommand(launchRunner, launchOpts),
    [launchRunner, launchOpts],
  );
  const activeModeMeta =
    START_MODES.find((m) => m.id === launchOpts.mode) ?? START_MODES[0];

  const agentConfigs = useMemo(
    () =>
      buildAgentConnectConfigs(
        `http://${launchOpts.host === '0.0.0.0' ? '127.0.0.1' : launchOpts.host}:${launchOpts.port || 3000}/mcp`,
        targetOs === 'windows' ? '.\\StarEdit-Windows.cmd' : './staredit-linux.sh',
      ),
    [launchOpts.host, launchOpts.port, targetOs],
  );
  const activeAgentConfig =
    agentConfigs.find((a) => a.id === agentClient) ?? agentConfigs[0];

  const tsCompositionCode = useMemo(
    () => generateTypeScriptCompositionCode(project),
    [project],
  );

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const handleExportJson = async () => {
    const res = await engine.exportVideo(project, { format: 'staredit-json' });
    if (res.ok && res.blob) {
      triggerDownload(res.filename, res.blob);
      setStatusText(`Downloaded ${res.filename}`);
    }
  };

  const handleExportOtio = async () => {
    const res = await engine.exportVideo(project, { format: 'otio' });
    if (res.ok && res.blob) {
      triggerDownload(res.filename, res.blob);
      setStatusText(`Downloaded ${res.filename}`);
    }
  };

  const handleDownloadTypeScript = () => {
    const blob = new Blob([tsCompositionCode], { type: 'text/typescript;charset=utf-8' });
    const filename = `${project.project.id || 'staredit'}_composition.tsx`;
    triggerDownload(filename, blob);
    setStatusText(`Downloaded ${filename}`);
  };

  const handleExportWebm = async () => {
    setRenderingWebm(true);
    setNativeDownloadUrl(null);
    setProgress(0);
    setStatusText('Initializing WebM MediaRecorder render pass...');
    try {
      const res = await engine.exportVideo(project, {
        format: 'webm',
        width: Math.min(1920, activePreset.width),
        height: Math.min(1080, activePreset.height),
        fps: Math.min(60, activePreset.fps),
        range: activeRange,
        onProgress: (p, msg) => {
          setProgress(Math.round(p * 100));
          setStatusText(msg);
        },
      });
      if (res.ok && res.blob) {
        triggerDownload(res.filename, res.blob);
        setStatusText(`Rendered and downloaded ${res.filename}`);
      } else {
        setStatusText(
          'Browser MediaRecorder unavailable — use Native FFmpeg MP4 or JSON/OTIO export.',
        );
      }
    } catch {
      setStatusText('WebM capture failed in this browser context — use JSON/OTIO or Native FFmpeg.');
    } finally {
      setRenderingWebm(false);
    }
  };

  const handleNativeFfmpegExport = async () => {
    setRenderingNative(true);
    setNativeDownloadUrl(null);
    setStatusText(`Invoking native FFmpeg sidecar (${resolvedEncoderLabel})...`);
    try {
      const resp = await fetch('/api/native/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          width: Math.min(3840, activePreset.width),
          height: Math.min(2160, activePreset.height),
          fps: Math.min(60, activePreset.fps),
          durationSec: Math.min(10, activeDurationSec),
          encoder: selectedEncoder,
          targetLufs: activePreset.targetLufs,
          title: project.project.title,
        }),
      });
      const json = (await resp.json()) as {
        ok: boolean;
        rendered: boolean;
        downloadUrl?: string;
        outputFilename?: string;
        message: string;
      };
      setStatusText(json.message);
      if (json.rendered && json.downloadUrl) {
        setNativeDownloadUrl(json.downloadUrl);
      }
    } catch (err) {
      setStatusText(
        `Native export request failed: ${err instanceof Error ? err.message : 'Network error'}`,
      );
    } finally {
      setRenderingNative(false);
    }
  };

  const handleBuildSingleFileHtml = async () => {
    setBuildingHtml(true);
    setPortableError(null);
    try {
      const resp = await fetch('/api/portable/build-html', { method: 'POST' });
      const json = (await resp.json()) as PortableStatus & { ok?: boolean; error?: string };
      if (!resp.ok || !json.ok) {
        setPortableError(json.error ?? 'Single-file HTML build failed.');
      } else {
        setPortableStatus((prev) => ({
          ...(prev ?? { runtime: 'node-studio-host' }),
          singleFileHtmlReady: true,
          singleFileHtmlBytes: json.singleFileHtmlBytes,
          singleFileHtmlUpdatedAt: json.singleFileHtmlUpdatedAt,
        }));
      }
    } catch (err) {
      setPortableError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setBuildingHtml(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export & Portable App Pipeline"
      onClick={() => setExportModalOpen(false)}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl glass-capsule studio-modal-enter rounded-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header with Mode Switcher */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b studio-border flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex items-center glass-well p-0.5 rounded-lg border studio-border max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                data-testid="tab-video-export"
                onClick={() => setTab('export')}
                className={`h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                  tab === 'export' ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Export</span>
                <span className="hidden sm:inline">Video & Project</span>
              </button>
              <button
                type="button"
                data-testid="tab-typescript-export"
                onClick={() => setTab('typescript')}
                className={`h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                  tab === 'typescript' ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Code (.tsx)</span>
                <span className="hidden sm:inline">TypeScript (.tsx)</span>
              </button>
              <button
                type="button"
                data-testid="tab-portable-app"
                onClick={() => setTab('portable')}
                className={`h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                  tab === 'portable' ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Portable</span>
                <span className="hidden sm:inline">Portable App (Linux & Win)</span>
              </button>
            </div>
            <span className="text-[11px] font-mono studio-text-muted hidden md:inline truncate">
              {project.project.width}×{project.project.height} · {project.project.fps}fps
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExportModalOpen(false)}
            aria-label="Close export modal"
            className="p-1.5 rounded-md studio-ghost shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-5 space-y-4 overflow-y-auto">
          {tab === 'export' ? (
            <>
              {/* Delivery Target Presets & Real-Time Size Estimator */}
              <div
                data-testid="export-delivery-presets"
                className="p-3 rounded-lg glass-well border studio-border space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold studio-text">Delivery Target Preset</span>
                  <div className="flex items-center gap-2 text-[10.5px] font-mono tabular-nums studio-text-muted">
                    {workArea && (
                      <div className="flex items-center glass-well p-0.5 rounded border studio-border">
                        <button
                          type="button"
                          onClick={() => setExportRange('full')}
                          className={`h-5 px-1.5 rounded text-[9.5px] ${
                            exportRange === 'full' ? 'studio-accent-active' : 'studio-ghost'
                          }`}
                        >
                          Full ({project.project.durationSec.toFixed(1)}s)
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportRange('workarea')}
                          className={`h-5 px-1.5 rounded text-[9.5px] ${
                            exportRange === 'workarea' ? 'studio-accent-active' : 'studio-ghost'
                          }`}
                        >
                          In/Out ({(workArea.outSec - workArea.inSec).toFixed(1)}s)
                        </button>
                      </div>
                    )}
                    <span data-testid="export-size-estimate" className="studio-accent-text font-semibold">
                      ~{exportEstimate.estimatedSizeLabel}
                    </span>
                    <span className="opacity-40">·</span>
                    <span>{exportEstimate.totalFrames.toLocaleString()} frames</span>
                    <span className="opacity-40 hidden sm:inline">·</span>
                    <span className="hidden sm:inline">{exportEstimate.targetLufs} LUFS</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {deliveryPresets.map((preset) => {
                    const isSelected = activePreset.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`export-preset-${preset.id}`}
                        aria-pressed={isSelected}
                        onClick={() => setDeliveryPresetId(preset.id)}
                        className={`px-2 py-1.5 rounded-md border text-left transition-all ${
                          isSelected
                            ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 shadow-sm'
                            : 'studio-btn studio-border hover:border-[var(--studio-accent)]/60'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold studio-text truncate">
                          {preset.label}
                        </div>
                        <div className="text-[9px] font-mono studio-text-muted truncate mt-0.5">
                          {preset.platform}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Broadcast & Delivery Sequence Pre-Flight Audit */}
              <PreflightAuditPanel
                onJumpToTime={(timeSec) => {
                  setCurrentTimeSec(timeSec);
                  setExportModalOpen(false);
                }}
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="p-3.5 rounded-lg studio-btn text-left space-y-1.5 transition-all"
                >
                  <FileJson className="w-4 h-4 studio-accent-text" />
                  <div className="text-xs font-semibold studio-text">.staredit.json</div>
                  <div className="text-[10px] studio-text-muted leading-snug">
                    Strict v2.0.0 schema for Rust & Git.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportOtio}
                  className="p-3.5 rounded-lg studio-btn text-left space-y-1.5 transition-all"
                >
                  <FileCode2 className="w-4 h-4 text-emerald-500" />
                  <div className="text-xs font-semibold studio-text">OpenTimelineIO</div>
                  <div className="text-[10px] studio-text-muted leading-snug">
                    DaVinci Resolve & Premiere interchange.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportWebm}
                  disabled={renderingWebm || renderingNative}
                  className="p-3.5 rounded-lg studio-btn text-left space-y-1.5 disabled:opacity-50"
                >
                  {renderingWebm ? (
                    <Loader2 className="w-4 h-4 animate-spin studio-accent-text" />
                  ) : (
                    <Download className="w-4 h-4 studio-accent-text" />
                  )}
                  <div className="text-xs font-semibold studio-text">
                    {renderingWebm ? `WebM ${progress}%` : 'Browser WebM'}
                  </div>
                  <div className="text-[10px] studio-text-muted leading-snug">
                    Instant client GPU canvas capture.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleNativeFfmpegExport()}
                  disabled={renderingNative || renderingWebm}
                  className="p-3.5 rounded-lg btn-luminous text-left space-y-1.5 disabled:opacity-50"
                >
                  {renderingNative ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Cpu className="w-4 h-4" />
                  )}
                  <div className="text-xs font-semibold">
                    {renderingNative ? 'Encoding MP4...' : 'Native FFmpeg MP4'}
                  </div>
                  <div className="text-[10px] opacity-85 leading-snug">
                    {nativeCaps?.ffmpegAvailable
                      ? `Host ${resolvedEncoderLabel} ready`
                      : 'NVENC / VAAPI / libx264 pipeline'}
                  </div>
                </button>
              </div>

              {/* Encoder Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 py-2 rounded-lg glass-well text-xs">
                <span className="studio-text-secondary font-medium">Hardware Video Encoder</span>
                <select
                  aria-label="Hardware Video Encoder"
                  value={selectedEncoder}
                  onChange={(e) => setSelectedEncoder(e.target.value)}
                  className="h-7 px-2 rounded-md studio-btn font-mono text-[11px] studio-text focus:outline-none max-w-full"
                >
                  <option value="auto">
                    Auto ({nativeCaps?.recommendedEncoder ?? 'libx264'})
                  </option>
                  <option value="h264_nvenc">NVIDIA NVENC (h264_nvenc)</option>
                  <option value="h264_vaapi">Linux VAAPI (h264_vaapi)</option>
                  <option value="h264_amf">AMD AMF (h264_amf)</option>
                  <option value="h264_videotoolbox">Apple VideoToolbox</option>
                  <option value="libx264">CPU x264 (libx264)</option>
                </select>
              </div>

              {(renderingWebm || renderingNative || statusText) && (
                <div className="p-3 rounded-lg glass-well space-y-2">
                  {renderingWebm && (
                    <div className="h-1.5 rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
                      <div
                        style={{ width: `${progress}%`, backgroundColor: 'var(--studio-accent)' }}
                        className="h-full transition-all duration-150"
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono studio-text-secondary">{statusText}</span>
                    {nativeDownloadUrl && (
                      <a
                        href={nativeDownloadUrl}
                        download
                        className="px-2.5 py-1 rounded-md btn-luminous text-[11px] font-semibold shrink-0"
                      >
                        Download MP4
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Creator Companion Deliverables: Master WAV Mixdown, .SRT, Cut Sheet CSV & YouTube Chapters */}
              <CreatorDeliverablesPanel
                project={project}
                engine={engine}
                activeRange={activeRange}
                onDownloadBlob={triggerDownload}
                onStatusMessage={setStatusText}
              />

              {/* Native FFmpeg NVENC Sidecar Command */}
              <div className="p-3.5 rounded-lg glass-well space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-medium studio-text">
                    <Terminal className="w-3.5 h-3.5 studio-accent-text" />
                    <span>Native FFmpeg + EBU R128 Loudnorm Pipeline</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('ffmpeg', ffmpegCommand)}
                    className="px-2.5 py-1 rounded-md studio-btn text-[11px] flex items-center gap-1"
                  >
                    {copiedKey === 'ffmpeg' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="text-[10px] font-mono studio-text-secondary whitespace-pre-wrap break-all leading-relaxed select-text">
                  {ffmpegCommand}
                </pre>
              </div>
            </>
          ) : tab === 'typescript' ? (
            <div data-testid="typescript-export-panel" className="space-y-3">
              <div className="p-3.5 rounded-lg glass-well border studio-border flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-semibold studio-text flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4 studio-accent-text" />
                    <span>Programmatic TypeScript Video Composition (.tsx)</span>
                  </div>
                  <div className="text-[10.5px] studio-text-muted">
                    Remotion-compatible React + TypeScript export with typed chapters, shader scenes, spring keyframes, and voice cues.
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="copy-ts-script-btn"
                    onClick={() => copyText('ts-script', tsCompositionCode)}
                    className="h-7 px-2.5 rounded-md studio-btn text-xs font-medium flex items-center gap-1.5"
                  >
                    {copiedKey === 'ts-script' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy .tsx</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="download-ts-script-btn"
                    onClick={handleDownloadTypeScript}
                    className="h-7 px-2.5 rounded-md btn-luminous text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .tsx</span>
                  </button>
                </div>
              </div>

              <div className="rounded-lg bg-black/25 dark:bg-black/45 border studio-border p-3 max-h-[54vh] overflow-auto">
                <pre className="text-[10.5px] font-mono studio-text leading-relaxed select-text">
                  {tsCompositionCode}
                </pre>
              </div>
            </div>
          ) : (
            /* Portable Single-File Launchers + Multi-Mode Startup Parameters + Native Rust Binary */
            <div data-testid="portable-app-panel" className="space-y-3.5">
              {/* 1. One-File Downloads (Ready Now — Zero Installs) */}
              <div className="p-3.5 rounded-lg glass-well border studio-border space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold studio-text">
                    <HardDriveDownload className="w-4 h-4 studio-accent-text shrink-0" />
                    <span>Download ONE Single Self-Contained File (Zero Install)</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] studio-text-muted">
                      {portableStatus?.singleFileHtmlReady
                        ? formatBytesHuman(portableStatus.singleFileHtmlBytes)
                        : 'Not built'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleBuildSingleFileHtml()}
                      disabled={buildingHtml}
                      className="h-6 px-2 rounded studio-btn text-[10px] flex items-center gap-1 disabled:opacity-50"
                    >
                      {buildingHtml ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>{buildingHtml ? 'Compiling...' : 'Rebuild'}</span>
                    </button>
                  </div>
                </div>

                {portableStatus?.singleFileHtmlReady ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <a
                      href="/api/portable/download-linux"
                      download="staredit-linux.sh"
                      data-testid="download-linux-singlefile"
                      className="p-2.5 rounded-lg btn-luminous text-left space-y-0.5 block"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>All Linux (.sh)</span>
                        <Download className="w-3.5 h-3.5" />
                      </div>
                      <div className="text-[10px] opacity-85 leading-snug">
                        Arch, Ubuntu, Fedora, Debian, WSL — 1 file with embedded UI + MCP.
                      </div>
                    </a>

                    <a
                      href="/api/portable/download-windows"
                      download="StarEdit-Windows.cmd"
                      data-testid="download-windows-singlefile"
                      className="p-2.5 rounded-lg btn-luminous text-left space-y-0.5 block"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Windows (.cmd)</span>
                        <Download className="w-3.5 h-3.5" />
                      </div>
                      <div className="text-[10px] opacity-85 leading-snug">
                        Windows 10/11 — double-click 1 file, zero installs, native server + MCP.
                      </div>
                    </a>

                    <a
                      href="/api/portable/download-html"
                      download="StarEdit-Studio-Portable.html"
                      data-testid="download-singlefile-html-btn"
                      className="p-2.5 rounded-lg studio-btn text-left space-y-0.5 block"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold studio-text">
                        <span>Single HTML (.html)</span>
                        <Download className="w-3.5 h-3.5 studio-accent-text" />
                      </div>
                      <div className="text-[10px] studio-text-muted leading-snug">
                        Pure offline browser editor — all React, TS & GPU shaders inlined.
                      </div>
                    </a>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleBuildSingleFileHtml()}
                    disabled={buildingHtml}
                    className="h-8 px-3 rounded-md btn-luminous text-xs font-semibold flex items-center gap-1.5"
                  >
                    {buildingHtml ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Compile Single-File Portable Bundles</span>
                  </button>
                )}

                {portableError && (
                  <div className="text-[11px] font-mono text-rose-400">{portableError}</div>
                )}
              </div>

              {/* 2. Interactive Startup Mode & Parameters Builder (With or Without WebUI) */}
              <div
                data-testid="startup-mode-builder"
                className="p-3.5 rounded-lg glass-well border studio-border space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-semibold studio-text">
                    <SlidersHorizontal className="w-3.5 h-3.5 studio-accent-text" />
                    <span>Startup Mode & Parameters (With or Without WebUI)</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'linux-script', label: 'Linux .sh' },
                        { id: 'windows-script', label: 'Win .cmd' },
                        { id: 'rust-linux', label: 'Rust Linux' },
                        { id: 'rust-windows', label: 'Rust .exe' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        data-testid={`runner-${r.id}`}
                        onClick={() => setLaunchRunner(r.id)}
                        className={`h-5 px-2 rounded text-[10px] font-mono border transition-all ${
                          launchRunner === r.id
                            ? 'studio-accent-active'
                            : 'studio-ghost border-transparent'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mode Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {START_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`start-mode-${m.id}`}
                      onClick={() =>
                        setLaunchOpts((prev) => ({
                          ...prev,
                          mode: m.id,
                          openBrowser: m.id === 'webui',
                        }))
                      }
                      className={`px-2.5 py-1.5 rounded-md text-left border transition-all ${
                        launchOpts.mode === m.id
                          ? 'studio-accent-active'
                          : 'studio-btn border-transparent'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{m.label}</div>
                      <div className="text-[9px] opacity-75 truncate">{m.desc}</div>
                    </button>
                  ))}
                </div>

                {/* Parameter Inputs & Switches */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <label className="space-y-1">
                    <span className="text-[10px] studio-text-muted block">Bind Host</span>
                    <select
                      aria-label="Startup Bind Host"
                      value={launchOpts.host}
                      onChange={(e) =>
                        setLaunchOpts((prev) => ({ ...prev, host: e.target.value }))
                      }
                      className="w-full h-7 px-2 rounded studio-btn font-mono text-[10px]"
                    >
                      <option value="127.0.0.1">127.0.0.1 (Local)</option>
                      <option value="0.0.0.0">0.0.0.0 (LAN)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] studio-text-muted block">Port</span>
                    <input
                      aria-label="Startup Port"
                      type="number"
                      min={1024}
                      max={65535}
                      value={launchOpts.port}
                      onChange={(e) =>
                        setLaunchOpts((prev) => ({
                          ...prev,
                          port: Number(e.target.value) || 3000,
                        }))
                      }
                      className="w-full h-7 px-2 rounded glass-well border studio-border font-mono text-[10px] studio-text"
                    />
                  </label>
                  <label className="space-y-1 col-span-2">
                    <span className="text-[10px] studio-text-muted block">
                      {launchOpts.mode === 'render' ? 'Output MP4 Path' : 'Workspace Folder (optional)'}
                    </span>
                    <input
                      aria-label="Workspace or Output Path"
                      type="text"
                      placeholder={
                        launchOpts.mode === 'render' ? 'output.mp4' : '~/StarEditProjects'
                      }
                      value={
                        launchOpts.mode === 'render'
                          ? launchOpts.outputPath ?? ''
                          : launchOpts.workspace
                      }
                      onChange={(e) =>
                        setLaunchOpts((prev) =>
                          prev.mode === 'render'
                            ? { ...prev, outputPath: e.target.value }
                            : { ...prev, workspace: e.target.value },
                        )
                      }
                      className="w-full h-7 px-2 rounded glass-well border studio-border font-mono text-[10px] studio-text"
                    />
                  </label>
                </div>

                {/* Flag Toggles */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] studio-text-secondary">
                  {launchOpts.mode === 'webui' && (
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={launchOpts.openBrowser}
                        onChange={(e) =>
                          setLaunchOpts((p) => ({ ...p, openBrowser: e.target.checked }))
                        }
                        style={{ accentColor: 'var(--studio-accent)' }}
                      />
                      <span>Auto-Open Browser</span>
                    </label>
                  )}
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={launchOpts.allowTerminal}
                      onChange={(e) =>
                        setLaunchOpts((p) => ({ ...p, allowTerminal: e.target.checked }))
                      }
                      style={{ accentColor: 'var(--studio-accent)' }}
                    />
                    <span>Shell Exec API</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={launchOpts.allowCors}
                      onChange={(e) =>
                        setLaunchOpts((p) => ({ ...p, allowCors: e.target.checked }))
                      }
                      style={{ accentColor: 'var(--studio-accent)' }}
                    />
                    <span>Allow CORS</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={launchOpts.watchDisk}
                      onChange={(e) =>
                        setLaunchOpts((p) => ({ ...p, watchDisk: e.target.checked }))
                      }
                      style={{ accentColor: 'var(--studio-accent)' }}
                    />
                    <span>Disk Hot-Watch</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={launchOpts.strictPort}
                      onChange={(e) =>
                        setLaunchOpts((p) => ({ ...p, strictPort: e.target.checked }))
                      }
                      style={{ accentColor: 'var(--studio-accent)' }}
                    />
                    <span>Strict Port</span>
                  </label>
                </div>

                {/* Live Generated Command */}
                <div className="rounded-md bg-black/25 dark:bg-black/45 border studio-border px-2.5 py-2 flex items-center justify-between gap-2">
                  <code
                    data-testid="generated-launch-cmd"
                    className="text-[11px] font-mono studio-text overflow-x-auto whitespace-nowrap"
                  >
                    {generatedLaunchCmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('launch-cmd', generatedLaunchCmd)}
                    className="px-2 py-0.5 rounded studio-btn text-[10px] flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'launch-cmd' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="text-[10px] studio-text-muted">
                  Active mode: <span className="studio-text-secondary font-medium">{activeModeMeta.label}</span> — {activeModeMeta.desc}. Pass <code className="font-mono">--help</code> for all flags.
                </div>
              </div>

              {/* 3. Compile Native Rust Single-Binary + AI Agent MCP Connect */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg glass-well border studio-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold studio-text">
                      <Cpu className="w-3.5 h-3.5 studio-accent-text" />
                      <span>Compiled Rust Binary</span>
                    </div>
                    <div className="flex items-center glass-well p-0.5 rounded border studio-border">
                      {(['linux', 'windows'] as const).map((osKey) => (
                        <button
                          key={osKey}
                          type="button"
                          data-testid={`portable-os-${osKey}`}
                          onClick={() => setTargetOs(osKey)}
                          className={`h-5 px-2 rounded text-[10px] font-medium transition-all ${
                            targetOs === osKey ? 'studio-accent-active' : 'studio-ghost'
                          }`}
                        >
                          {osKey === 'linux' ? 'All Linux' : 'Win .exe'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[10px] studio-text-muted leading-snug">
                    {portableRecipe.launchStep}
                  </p>
                  <div className="rounded bg-black/25 dark:bg-black/45 border studio-border p-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-mono studio-text-muted">
                        release/{portableRecipe.binaryName}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText('build-cmd', portableRecipe.buildCommand)}
                        className="px-1.5 py-0.5 rounded studio-btn text-[9px] flex items-center gap-1"
                      >
                        {copiedKey === 'build-cmd' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="text-[10px] font-mono studio-text whitespace-pre-wrap break-all leading-relaxed select-text">
                      {portableRecipe.buildCommand}
                    </pre>
                  </div>
                </div>

                <div className="p-3 rounded-lg glass-well border studio-border space-y-2">
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs font-semibold studio-text">
                      <Bot className="w-3.5 h-3.5 studio-accent-text" />
                      <span>AI Agent MCP</span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {agentConfigs.map((cfg) => (
                        <button
                          key={cfg.id}
                          type="button"
                          data-testid={`agent-tab-${cfg.id}`}
                          onClick={() => setAgentClient(cfg.id)}
                          className={`h-5 px-1.5 rounded text-[10px] font-medium border transition-all ${
                            agentClient === cfg.id
                              ? 'studio-accent-active'
                              : 'studio-ghost border-transparent'
                          }`}
                        >
                          {cfg.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rounded bg-black/25 dark:bg-black/45 border studio-border p-2 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[9.5px] studio-text-muted leading-snug">
                        {activeAgentConfig.note}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText('agent-cfg', activeAgentConfig.commandOrSnippet)}
                        className="px-1.5 py-0.5 rounded studio-btn text-[9px] shrink-0"
                      >
                        {copiedKey === 'agent-cfg' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="text-[10px] font-mono studio-text overflow-x-auto select-text max-h-[132px] leading-relaxed">
                      {activeAgentConfig.commandOrSnippet}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
