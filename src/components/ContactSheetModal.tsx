import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Frame,
  Grid3X3,
  Loader2,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type {
  ContactSheetResult,
  ContactSheetSampleMode,
  ContactSheetThemeTone,
} from '../engine/EngineAdapter';
import {
  formatContactSheetTimestampsCopy,
  summarizeSheetExposure,
} from '../utils/contactSheetOps';
import type { ExposureStatus } from '../utils/scopeStats';

const GRID_PRESETS = [
  { label: '2 × 2', cols: 2, rows: 2 },
  { label: '3 × 3', cols: 3, rows: 3 },
  { label: '4 × 3', cols: 4, rows: 3 },
  { label: '4 × 4', cols: 4, rows: 4 },
];

const MODE_OPTIONS: Array<{
  id: ContactSheetSampleMode;
  label: string;
}> = [
  { id: 'full', label: 'Full Sequence' },
  { id: 'work-area', label: 'Work Area' },
  { id: 'chapters', label: 'Chapters / Scenes' },
];

function statusBadgeClasses(status?: ExposureStatus): string {
  switch (status) {
    case 'clipped':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35';
    case 'hot':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
    case 'dark':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35';
    default:
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35';
  }
}

export const ContactSheetModal: React.FC = () => {
  const open = useEditorStore((s) => s.contactSheetOpen);
  const grid = useEditorStore((s) => s.contactSheetGrid);
  const project = useEditorStore((s) => s.project);
  const workArea = useEditorStore((s) => s.workArea);
  const engine = useEditorStore((s) => s.engine);
  const closeContactSheet = useEditorStore((s) => s.closeContactSheet);
  const openContactSheet = useEditorStore((s) => s.openContactSheet);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const [sampleMode, setSampleMode] = useState<ContactSheetSampleMode>('full');
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [themeTone, setThemeTone] = useState<ContactSheetThemeTone>('dark');
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<ContactSheetResult | null>(null);
  const [copiedNotes, setCopiedNotes] = useState(false);

  const hasValidWorkArea = Boolean(workArea && workArea.outSec > workArea.inSec + 0.05);
  const effectiveMode: ContactSheetSampleMode =
    sampleMode === 'work-area' && !hasValidWorkArea ? 'full' : sampleMode;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    engine
      .renderContactSheet(project, grid.cols, grid.rows, {
        mode: effectiveMode,
        inSec: workArea?.inSec,
        outSec: workArea?.outSec,
        showSafeZones,
        includeHeader: true,
        themeTone,
      })
      .then((res) => {
        if (!cancelled) {
          setSheet(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    grid.cols,
    grid.rows,
    project,
    engine,
    effectiveMode,
    workArea?.inSec,
    workArea?.outSec,
    showSafeZones,
    themeTone,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeContactSheet();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeContactSheet]);

  const exposureSummary = useMemo(
    () => (sheet ? summarizeSheetExposure(sheet.frames) : null),
    [sheet],
  );

  if (!open) return null;

  const handleDownloadPng = () => {
    if (!sheet) return;
    const link = document.createElement('a');
    link.href = sheet.dataUrl;
    link.download = `${project.project.id}-contact-sheet-${sheet.cols}x${sheet.rows}-${sheet.mode}.png`;
    link.click();
  };

  const handleCopyTimestamps = async () => {
    if (!sheet) return;
    const text = formatContactSheetTimestampsCopy(sheet.frames, project.project.fps);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotes(true);
      window.setTimeout(() => setCopiedNotes(false), 1800);
    } catch {
      setCopiedNotes(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visual QA Contact Sheet"
      onClick={closeContactSheet}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl glass-capsule studio-modal-enter rounded-xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* Header */}
        <div className="relative px-4 sm:px-5 py-3 sm:py-3.5 border-b studio-border flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0 pr-8 sm:pr-0">
            <div className="flex items-center gap-2 min-w-0">
              <Grid3X3 className="w-4 h-4 studio-accent-text shrink-0" />
              <h2 className="font-display text-sm font-semibold studio-text truncate">
                Visual QA Contact Sheet
              </h2>
            </div>
            <span className="text-[11px] sm:text-xs font-mono studio-text-muted shrink-0 whitespace-nowrap">
              {project.project.width}×{project.project.height} · {project.project.fps} fps
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md glass-well p-0.5">
              {GRID_PRESETS.map((preset) => {
                const active = preset.cols === grid.cols && preset.rows === grid.rows;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => openContactSheet(preset.cols, preset.rows)}
                    className={`px-2 sm:px-2.5 py-0.5 rounded text-[11px] font-mono transition-colors border whitespace-nowrap ${
                      active
                        ? 'studio-accent-active font-medium'
                        : 'border-transparent studio-ghost'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCopyTimestamps}
              disabled={!sheet}
              className="h-7 px-2.5 rounded-md studio-btn text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
              title="Copy frame timecodes and IRE status notes"
            >
              {copiedNotes ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedNotes ? 'Copied' : 'Copy Notes'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!sheet}
              className="h-7 px-3 rounded-md btn-luminous text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>

            <button
              type="button"
              onClick={closeContactSheet}
              aria-label="Close contact sheet"
              className="absolute right-3.5 top-2.5 sm:static p-1.5 rounded-md studio-ghost shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sampling, Slate & Exposure Telemetry Toolbar */}
        <div className="px-5 py-2.5 border-b studio-border studio-surface flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md glass-well p-0.5" role="group" aria-label="Sampling mode">
              {MODE_OPTIONS.map((opt) => {
                const disabled = opt.id === 'work-area' && !hasValidWorkArea;
                const active = effectiveMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSampleMode(opt.id)}
                    title={
                      disabled
                        ? 'Set an In/Out Work Area on the timeline first'
                        : opt.label
                    }
                    className={`px-2.5 py-0.5 rounded text-[11px] font-medium transition-colors border disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'studio-accent-active'
                        : 'border-transparent studio-ghost'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowSafeZones((prev) => !prev)}
              aria-pressed={showSafeZones}
              className={`h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium flex items-center gap-1.5 ${
                showSafeZones
                  ? 'ring-1 ring-[rgba(var(--studio-accent-rgb),0.6)] studio-accent-text'
                  : ''
              }`}
            >
              <Frame className="w-3.5 h-3.5" />
              <span>Safe Zones</span>
            </button>

            <button
              type="button"
              onClick={() => setThemeTone((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium flex items-center gap-1.5"
              title="Switch exported sheet slate paper tone"
            >
              {themeTone === 'dark' ? (
                <Moon className="w-3.5 h-3.5 studio-accent-text" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>{themeTone === 'dark' ? 'Dark Sheet' : 'Light Sheet'}</span>
            </button>
          </div>

          {sheet && exposureSummary && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              <span className="studio-text-muted mr-1">{sheet.rangeLabel}</span>
              <span className="px-2 py-0.5 rounded border studio-border studio-text-muted tabular-nums">
                Avg Peak {exposureSummary.avgPeakIre} IRE
              </span>
              <span className="px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 tabular-nums">
                {exposureSummary.safeCount} SAFE
              </span>
              {exposureSummary.hotCount > 0 && (
                <span className="px-2 py-0.5 rounded border bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 tabular-nums">
                  {exposureSummary.hotCount} HOT
                </span>
              )}
              {exposureSummary.clippedCount > 0 && (
                <span className="px-2 py-0.5 rounded border bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 tabular-nums">
                  {exposureSummary.clippedCount} CLIP
                </span>
              )}
            </div>
          )}
        </div>

        {/* Rendered PNG Grid */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-black/[0.04] dark:bg-black/40">
          {loading || !sheet ? (
            <div className="h-80 flex flex-col items-center justify-center gap-2 studio-text-muted text-xs">
              <Loader2 className="w-5 h-5 animate-spin studio-accent-text" />
              <span>Rendering multi-frame QA contact sheet...</span>
            </div>
          ) : (
            <>
              <img
                src={sheet.dataUrl}
                alt={`StarEdit ${sheet.cols}x${sheet.rows} Visual QA Contact Sheet`}
                className="w-full rounded-lg border studio-border bg-black shadow-lg"
              />

              {/* Quick Seek & Per-Cell IRE Telemetry Cards */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] studio-text-muted">
                  <span className="font-semibold uppercase tracking-wider">
                    Frame Seek &amp; Exposure Audit ({sheet.frames.length} cells)
                  </span>
                  <span>Click any cell card to jump playhead</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {sheet.frames.map((frame, idx) => (
                    <button
                      key={`${frame.timeSec}-${idx}`}
                      type="button"
                      onClick={() => {
                        setCurrentTimeSec(frame.timeSec);
                        closeContactSheet();
                      }}
                      className="text-left p-2 sm:p-2.5 rounded-lg studio-surface border studio-border hover:border-[rgba(var(--studio-accent-rgb),0.55)] transition-colors flex flex-col gap-1 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-[10.5px] sm:text-[11px] font-mono font-semibold studio-text whitespace-nowrap truncate">
                          #{idx + 1} · {frame.timeSec.toFixed(2)}s
                        </span>
                        {frame.exposure && (
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9.5px] sm:text-[10px] font-mono font-semibold uppercase tabular-nums whitespace-nowrap shrink-0 ${statusBadgeClasses(
                              frame.exposure.status,
                            )}`}
                          >
                            {Math.round(frame.exposure.peakIre)} IRE
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono studio-text-muted truncate">
                        {frame.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
