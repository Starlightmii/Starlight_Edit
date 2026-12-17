import React, { useMemo, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Copy,
  FileSpreadsheet,
  ListOrdered,
  Loader2,
  Subtitles,
} from 'lucide-react';
import type { EngineAdapter } from '../engine/EngineAdapter';
import type { StarEditProject } from '../schema/projectSchema';
import {
  buildProjectCutSheetCsv,
  buildProjectSrt,
  buildYoutubeChapters,
  type ExportTimeRange,
} from '../utils/deliveryExport';

interface CreatorDeliverablesPanelProps {
  project: StarEditProject;
  engine: EngineAdapter;
  activeRange: ExportTimeRange | null;
  onDownloadBlob: (filename: string, blob: Blob) => void;
  onStatusMessage: (msg: string) => void;
}

export const CreatorDeliverablesPanel: React.FC<CreatorDeliverablesPanelProps> = ({
  project,
  engine,
  activeRange,
  onDownloadBlob,
  onStatusMessage,
}) => {
  const [copiedKey, setCopiedKey] = useState<'srt' | 'chapters' | 'csv' | null>(null);
  const [previewTab, setPreviewTab] = useState<'chapters' | 'cutsheet'>('chapters');
  const [renderingWav, setRenderingWav] = useState(false);

  const srtExport = useMemo(
    () => buildProjectSrt(project, activeRange),
    [project, activeRange],
  );
  const chaptersExport = useMemo(
    () => buildYoutubeChapters(project, activeRange),
    [project, activeRange],
  );
  const cutSheetExport = useMemo(
    () => buildProjectCutSheetCsv(project, activeRange),
    [project, activeRange],
  );

  const copyText = (key: 'srt' | 'chapters' | 'csv', text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const handleExportWav = async () => {
    setRenderingWav(true);
    onStatusMessage('Rendering offline stereo WAV audio mixdown (BGM + Dialogue + SFX)...');
    try {
      const res = await engine.exportVideo(project, {
        format: 'wav',
        range: activeRange,
        onProgress: (_p, msg) => onStatusMessage(msg),
      });
      if (res.ok && res.blob) {
        onDownloadBlob(res.filename, res.blob);
        onStatusMessage(`Rendered and downloaded ${res.filename} (44.1kHz Stereo WAV).`);
      } else {
        onStatusMessage('Audio mixdown unavailable in this browser context — use Native FFmpeg.');
      }
    } catch {
      onStatusMessage('Audio WAV mixdown failed — try Native FFmpeg pipeline.');
    } finally {
      setRenderingWav(false);
    }
  };

  const slug = project.project.id || 'staredit';
  const scopeLabel = activeRange
    ? `In/Out ${activeRange.inSec.toFixed(1)}s–${activeRange.outSec.toFixed(1)}s`
    : 'Full Cut';

  return (
    <div
      data-testid="creator-deliverables-panel"
      className="p-3.5 rounded-lg glass-well border studio-border space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold studio-text">
          <ListOrdered className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span>Creator Companion Deliverables</span>
          <span className="text-[10px] font-mono tabular-nums studio-text-muted">
            · {scopeLabel} · {srtExport.cueCount} captions · {chaptersExport.chapterCount} chapters · {cutSheetExport.clipCount} cuts
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          data-testid="download-wav-btn"
          disabled={renderingWav}
          onClick={() => void handleExportWav()}
          className="h-6 px-2 rounded-md btn-luminous text-[10.5px] font-semibold disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
          title="Render offline multi-bus audio mixdown (BGM, Dialogue, SFX, EQ) as stereo .WAV"
        >
          {renderingWav ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <AudioWaveform className="w-3 h-3" />
          )}
          <span>{renderingWav ? 'Mixing WAV...' : 'Master Audio (.WAV)'}</span>
        </button>

        <button
          type="button"
          data-testid="download-srt-btn"
          disabled={srtExport.cueCount === 0}
          onClick={() => {
            const blob = new Blob([srtExport.srtText], {
              type: 'application/x-subrip;charset=utf-8',
            });
            onDownloadBlob(`${slug}.srt`, blob);
            onStatusMessage(`Downloaded ${slug}.srt (${srtExport.cueCount} cues).`);
          }}
          className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
        >
          <Subtitles className="w-3 h-3 studio-accent-text" />
          <span>Download .SRT</span>
        </button>

        <button
          type="button"
          data-testid="copy-srt-btn"
          disabled={srtExport.cueCount === 0}
          onClick={() => copyText('srt', srtExport.srtText)}
          className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
        >
          {copiedKey === 'srt' ? (
            <>
              <Check className="w-3 h-3 text-emerald-500" />
              <span>SRT Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy SRT</span>
            </>
          )}
        </button>

        <button
          type="button"
          data-testid="download-cutsheet-btn"
          disabled={cutSheetExport.clipCount === 0}
          onClick={() => {
            const blob = new Blob([cutSheetExport.csvText], {
              type: 'text/csv;charset=utf-8',
            });
            onDownloadBlob(`${slug}_cutsheet.csv`, blob);
            onStatusMessage(`Downloaded ${slug}_cutsheet.csv (${cutSheetExport.clipCount} clips).`);
          }}
          className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
          title="Download timecode-accurate CSV Cut Sheet / Edit Decision List"
        >
          <FileSpreadsheet className="w-3 h-3 studio-accent-text" />
          <span>Cut Sheet (.CSV)</span>
        </button>

        <button
          type="button"
          data-testid="copy-chapters-btn"
          disabled={chaptersExport.chapterCount === 0}
          onClick={() => copyText('chapters', chaptersExport.text)}
          className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
        >
          {copiedKey === 'chapters' ? (
            <>
              <Check className="w-3 h-3 text-emerald-500" />
              <span>Chapters Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy YouTube Chapters</span>
            </>
          )}
        </button>
      </div>

      {/* Interactive Preview Tabs: Chapters vs Cut Sheet */}
      {(chaptersExport.chapterCount > 0 || cutSheetExport.clipCount > 0) && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Deliverables preview"
              className="inline-flex items-center gap-1 p-0.5 rounded-md glass-well border studio-border"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewTab === 'chapters'}
                data-testid="deliverables-tab-chapters"
                onClick={() => setPreviewTab('chapters')}
                className={`h-5 px-2 rounded text-[10px] font-medium transition-colors ${
                  previewTab === 'chapters' ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                YouTube Chapters ({chaptersExport.chapterCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewTab === 'cutsheet'}
                data-testid="deliverables-tab-cutsheet"
                onClick={() => setPreviewTab('cutsheet')}
                className={`h-5 px-2 rounded text-[10px] font-medium transition-colors ${
                  previewTab === 'cutsheet' ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                Cut Sheet EDL ({cutSheetExport.clipCount})
              </button>
            </div>

            {previewTab === 'cutsheet' && cutSheetExport.clipCount > 0 && (
              <button
                type="button"
                onClick={() => copyText('csv', cutSheetExport.csvText)}
                className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-mono flex items-center gap-1"
              >
                {copiedKey === 'csv' ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-500" />
                    <span>CSV Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" />
                    <span>Copy CSV</span>
                  </>
                )}
              </button>
            )}
          </div>

          {previewTab === 'chapters' ? (
            chaptersExport.chapterCount > 0 ? (
              <pre
                data-testid="youtube-chapters-preview"
                className="text-[10px] font-mono tabular-nums studio-text-secondary bg-black/5 dark:bg-black/30 rounded-md px-2.5 py-2 max-h-24 overflow-y-auto leading-relaxed select-text"
              >
                {chaptersExport.text}
              </pre>
            ) : (
              <div className="text-[10px] font-mono studio-text-muted px-2.5 py-2 rounded-md bg-black/5 dark:bg-black/25">
                No markers inside {scopeLabel}.
              </div>
            )
          ) : (
            <div
              data-testid="cutsheet-edl-preview"
              className="max-h-28 overflow-y-auto rounded-md bg-black/5 dark:bg-black/30 border studio-border divide-y divide-black/5 dark:divide-white/5 text-[10px] font-mono tabular-nums"
            >
              {cutSheetExport.rows.slice(0, 24).map((row) => (
                <div
                  key={`${row.index}-${row.trackName}-${row.recIn}`}
                  className="px-2.5 py-1 flex items-center justify-between gap-2"
                >
                  <span className="studio-text-muted shrink-0 w-5">{String(row.index).padStart(2, '0')}</span>
                  <span className="studio-accent-text shrink-0">{row.recIn.slice(0, 8)}</span>
                  <span className="studio-text truncate flex-1">{row.clipName}</span>
                  <span className="studio-text-muted shrink-0">{row.trackName}</span>
                  <span className="studio-text-secondary shrink-0">{row.durationSec.toFixed(1)}s</span>
                </div>
              ))}
              {cutSheetExport.rows.length > 24 && (
                <div className="px-2.5 py-1 text-[9.5px] studio-text-muted text-center">
                  +{cutSheetExport.rows.length - 24} more cuts in CSV download
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
