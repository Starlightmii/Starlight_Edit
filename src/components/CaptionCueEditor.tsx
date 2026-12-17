import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Download,
  Replace,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import {
  deleteCaptionCue,
  extractTimelineCaptionCues,
  findAndReplaceCaptionText,
  formatCueClock,
  mergeCaptionCueWithNext,
  nudgeCaptionCueTiming,
  shiftAllCaptions,
  splitCaptionCue,
  updateCaptionCueText,
} from '../utils/captionCueOps';

interface CaptionCueEditorProps {
  onOpenImportTab: () => void;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Interactive Timeline Transcript & Timed Caption Cue Editor.
 * Lets editors click any cue to seek & select it, edit spoken lines inline,
 * batch find-and-replace across all captions, shift global subtitle timing,
 * split long cues at word boundaries, merge adjacent cues, and export .SRT.
 */
export const CaptionCueEditor: React.FC<CaptionCueEditorProps> = ({ onOpenImportTab }) => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const selectClip = useEditorStore((s) => s.selectClip);
  const commitProject = useEditorStore((s) => s.commitProject);

  const [query, setQuery] = useState('');
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceText, setReplaceText] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const cues = useMemo(() => extractTimelineCaptionCues(project), [project]);

  const filteredCues = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cues;
    return cues.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        c.speaker.toLowerCase().includes(q) ||
        formatCueClock(c.startSec).includes(q),
    );
  }, [cues, query]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleJumpToCue = (trackId: string, clipId: string, startSec: number) => {
    setIsPlaying(false);
    selectClip(trackId, clipId);
    setCurrentTimeSec(Number((startSec + 0.15).toFixed(2)));
  };

  const handleCommitInlineText = (clipId: string, originalText: string) => {
    const draft = drafts[clipId];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[clipId];
      return next;
    });
    if (trimmed === originalText || !trimmed) return;
    commitProject(updateCaptionCueText(project, clipId, trimmed));
    flashNotice('Caption text updated');
  };

  const handleBatchReplace = () => {
    const res = findAndReplaceCaptionText(project, query, replaceText);
    if (res.matchCount === 0) {
      flashNotice('No matching text found in captions');
      return;
    }
    commitProject(res.project);
    setDrafts({});
    setQuery('');
    flashNotice(`Replaced ${res.matchCount} match${res.matchCount === 1 ? '' : 'es'} across ${res.clipsUpdated} cue${res.clipsUpdated === 1 ? '' : 's'}`);
  };

  const handleShiftAll = (deltaSec: number) => {
    if (cues.length === 0) return;
    commitProject(shiftAllCaptions(project, deltaSec));
    flashNotice(`Shifted all ${cues.length} cues by ${deltaSec > 0 ? '+' : ''}${deltaSec.toFixed(1)}s`);
  };

  const handleExportSrt = () => {
    if (cues.length === 0) return;
    const srtBody = cues
      .map(
        (c, idx) =>
          `${idx + 1}\n${formatSrtTimestamp(c.startSec)} --> ${formatSrtTimestamp(c.endSec)}\n${c.text}`,
      )
      .join('\n\n');
    const blob = new Blob([srtBody], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.project.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'captions'}.srt`;
    a.click();
    URL.revokeObjectURL(url);
    flashNotice(`Exported ${cues.length} cues (.srt)`);
  };

  if (cues.length === 0) {
    return (
      <div
        data-testid="caption-cue-empty"
        className="p-3 rounded-lg glass-well border studio-border text-center space-y-2"
      >
        <div className="text-[11px] font-semibold studio-text">No Timeline Captions Yet</div>
        <p className="text-[10px] studio-text-muted leading-snug">
          Transcribe audio with AI STT, insert sample captions, or import an .SRT file to edit cues live.
        </p>
        <button
          type="button"
          onClick={onOpenImportTab}
          className="h-7 px-3 rounded-md btn-luminous text-[11px] font-semibold"
        >
          Open AI STT &amp; SRT Import
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="caption-cue-editor">
      {/* Search & Batch Replace Controls */}
      <div className="p-2 rounded-lg glass-well border studio-border space-y-1.5">
        <div className="flex items-center gap-1">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3 h-3 studio-text-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="caption-cue-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search transcript..."
              aria-label="Search timeline captions"
              className="w-full h-6 pl-6 pr-5 rounded glass-well border studio-border text-[10.5px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none focus:border-[var(--studio-accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear caption search"
                className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 studio-ghost rounded"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            data-testid="caption-toggle-replace-btn"
            aria-pressed={replaceOpen}
            onClick={() => setReplaceOpen((v) => !v)}
            title="Toggle Find & Replace across all captions"
            className={`h-6 px-1.5 rounded text-[10px] font-medium flex items-center gap-1 border shrink-0 whitespace-nowrap transition-colors ${
              replaceOpen ? 'studio-accent-active' : 'studio-btn border-transparent'
            }`}
          >
            <Replace className="w-3 h-3 shrink-0" />
            <span>Replace</span>
          </button>
        </div>

        {replaceOpen && (
          <div className="flex items-center gap-1">
            <input
              type="text"
              data-testid="caption-replace-input"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Replace with..."
              aria-label="Replacement caption text"
              className="flex-1 min-w-0 h-6 px-2 rounded glass-well border studio-border text-[10.5px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none focus:border-[var(--studio-accent)]"
            />
            <button
              type="button"
              data-testid="caption-replace-all-btn"
              disabled={!query.trim()}
              onClick={handleBatchReplace}
              className="h-6 px-2 rounded btn-luminous text-[10px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              All
            </button>
          </div>
        )}

        {/* Global Subtitle Sync Offset & Export */}
        <div className="flex items-center justify-between gap-1 pt-1 border-t studio-border">
          <div className="flex items-center gap-1">
            <span className="text-[9.5px] font-mono studio-text-muted">Sync:</span>
            <button
              type="button"
              data-testid="caption-shift-minus"
              onClick={() => handleShiftAll(-0.1)}
              title="Shift all caption cues earlier by 0.1s"
              className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-mono tabular-nums"
            >
              -0.1s
            </button>
            <button
              type="button"
              data-testid="caption-shift-plus"
              onClick={() => handleShiftAll(0.1)}
              title="Shift all caption cues later by 0.1s"
              className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-mono tabular-nums"
            >
              +0.1s
            </button>
          </div>
          <button
            type="button"
            data-testid="caption-export-srt-btn"
            onClick={handleExportSrt}
            title="Download all timed captions as standard .SRT"
            className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Download className="w-2.5 h-2.5 studio-accent-text" />
            <span>.SRT</span>
          </button>
        </div>

        {notice && (
          <div
            data-testid="caption-cue-notice"
            className="text-[9.5px] font-mono studio-accent-text leading-tight"
          >
            {notice}
          </div>
        )}
      </div>

      {/* Scrollable Chronological Cue Cards */}
      <div className="space-y-1.5" data-testid="caption-cue-list">
        {filteredCues.length === 0 ? (
          <div className="py-4 text-center text-[10.5px] studio-text-muted">
            No captions match “{query}”.
          </div>
        ) : (
          filteredCues.map((cue, idx) => {
            const isActive =
              currentTimeSec >= cue.startSec - 0.04 && currentTimeSec < cue.endSec - 0.02;
            const value = drafts[cue.clipId] ?? cue.text;
            const canMerge = idx < filteredCues.length - 1 && !query.trim();
            const canSplit = cue.text.split(/\s+/).filter(Boolean).length >= 2 && cue.durationSec >= 0.6;

            return (
              <div
                key={cue.clipId}
                data-testid={`caption-cue-${idx}`}
                data-active={isActive ? 'true' : 'false'}
                className={`p-2 rounded-lg border transition-colors space-y-1.5 ${
                  isActive
                    ? 'bg-[var(--studio-accent)]/12 border-[var(--studio-accent)]/75 shadow-sm'
                    : 'glass-well studio-border hover:border-[var(--studio-accent)]/40'
                }`}
              >
                {/* Cue Timecode Header */}
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    data-testid={`caption-seek-${idx}`}
                    onClick={() => handleJumpToCue(cue.trackId, cue.clipId, cue.startSec)}
                    title={`Jump playhead to Cue ${cue.index}`}
                    className="flex items-center gap-1.5 text-left min-w-0 hover:opacity-90"
                  >
                    <span className="text-[9.5px] font-mono font-semibold studio-text-muted">
                      {String(cue.index).padStart(2, '0')}
                    </span>
                    <span className="text-[9.5px] font-mono tabular-nums studio-accent-text font-semibold whitespace-nowrap">
                      {formatCueClock(cue.startSec)} → {formatCueClock(cue.endSec)}
                    </span>
                  </button>
                  <span
                    title="Reading pace (characters per second · broadcast target ≤ 21 cps)"
                    className={`text-[9px] font-mono tabular-nums px-1 py-0.5 rounded shrink-0 ${
                      cue.isFast
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : 'studio-text-muted'
                    }`}
                  >
                    {cue.charsPerSec.toFixed(0)} cps
                  </span>
                </div>

                {/* Inline Editable Spoken Text */}
                <textarea
                  rows={2}
                  data-testid={`caption-textarea-${idx}`}
                  aria-label={`Edit caption cue ${cue.index} text`}
                  value={value}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [cue.clipId]: e.target.value,
                    }))
                  }
                  onFocus={() => selectClip(cue.trackId, cue.clipId)}
                  onBlur={() => handleCommitInlineText(cue.clipId, cue.text)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleCommitInlineText(cue.clipId, cue.text);
                      (e.currentTarget as HTMLTextAreaElement).blur();
                    }
                  }}
                  className="w-full px-2 py-1 rounded glass-well border studio-border text-[10.5px] studio-text leading-snug focus:outline-none focus:border-[var(--studio-accent)] resize-none"
                />

                {/* Per-Cue Micro Action Toolbar */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid={`caption-nudge-left-${idx}`}
                      onClick={() => {
                        commitProject(nudgeCaptionCueTiming(project, cue.clipId, -0.1));
                        flashNotice(`Nudged Cue ${cue.index} -0.1s`);
                      }}
                      aria-label={`Nudge caption ${cue.index} earlier`}
                      title="Nudge cue start -0.1s"
                      className="h-5 px-1 rounded studio-ghost text-[9px] font-mono flex items-center gap-0.5"
                    >
                      <ArrowLeft className="w-2.5 h-2.5" />
                      <span>.1s</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`caption-nudge-right-${idx}`}
                      onClick={() => {
                        commitProject(nudgeCaptionCueTiming(project, cue.clipId, 0.1));
                        flashNotice(`Nudged Cue ${cue.index} +0.1s`);
                      }}
                      aria-label={`Nudge caption ${cue.index} later`}
                      title="Nudge cue start +0.1s"
                      className="h-5 px-1 rounded studio-ghost text-[9px] font-mono flex items-center gap-0.5"
                    >
                      <span>.1s</span>
                      <ArrowRight className="w-2.5 h-2.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid={`caption-split-${idx}`}
                      disabled={!canSplit}
                      onClick={() => {
                        const res = splitCaptionCue(project, cue.clipId);
                        if (res.didSplit) {
                          commitProject(res.project);
                          setDrafts({});
                          flashNotice(`Split Cue ${cue.index} into 2 cues`);
                        }
                      }}
                      aria-label={`Split caption ${cue.index}`}
                      title="Split cue in half at word boundary"
                      className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-medium flex items-center gap-0.5 disabled:opacity-30"
                    >
                      <Scissors className="w-2.5 h-2.5" />
                      <span>Split</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`caption-merge-${idx}`}
                      disabled={!canMerge}
                      onClick={() => {
                        const res = mergeCaptionCueWithNext(project, cue.clipId);
                        if (res.merged) {
                          commitProject(res.project);
                          setDrafts({});
                          flashNotice(`Merged Cue ${cue.index} with next`);
                        }
                      }}
                      aria-label={`Merge caption ${cue.index} with next`}
                      title="Merge with next caption cue"
                      className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-medium flex items-center gap-0.5 disabled:opacity-30"
                    >
                      <ArrowDownToLine className="w-2.5 h-2.5" />
                      <span>Merge</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`caption-delete-${idx}`}
                      onClick={() => {
                        commitProject(deleteCaptionCue(project, cue.clipId));
                        flashNotice(`Deleted Cue ${cue.index}`);
                      }}
                      aria-label={`Delete caption ${cue.index}`}
                      title="Delete caption cue"
                      className="h-5 w-5 rounded studio-ghost hover:text-rose-500 flex items-center justify-center"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
