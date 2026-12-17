import React from 'react';
import { SlidersHorizontal, Volume2, Flag, Plus, Minus, GitCompare, Clock } from 'lucide-react';
import type { DetailedSnapshotDiff, SnapshotClipDiffItem } from '../utils/projectSnapshots';

interface SnapshotDiffInspectorProps {
  diff: DetailedSnapshotDiff;
  onJumpToTime?: (sec: number) => void;
}

function formatTimecodeShort(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const SnapshotDiffInspector: React.FC<SnapshotDiffInspectorProps> = ({
  diff,
  onJumpToTime,
}) => {
  if (diff.parseError) {
    return (
      <div
        data-testid="snapshot-diff-inspector"
        className="mt-2.5 pt-2.5 border-t studio-border text-[11px] text-rose-600 dark:text-rose-300"
      >
        Unable to inspect diff: {diff.parseError}
      </div>
    );
  }

  const hasClipChanges =
    diff.addedClips.length > 0 ||
    diff.removedClips.length > 0 ||
    diff.modifiedClips.length > 0;
  const hasGlobalChanges = diff.gradeChanged || diff.audioChanged || diff.markersDelta !== 0;

  return (
    <div
      data-testid="snapshot-diff-inspector"
      className="mt-2.5 pt-2.5 border-t studio-border space-y-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 font-semibold studio-text-secondary">
          <GitCompare className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span>Current Timeline vs. Checkpoint</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {diff.gradeChanged && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[10px] font-medium flex items-center gap-1">
              <SlidersHorizontal className="w-2.5 h-2.5" />
              Color Grade Changed
            </span>
          )}
          {diff.audioChanged && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300 text-[10px] font-medium flex items-center gap-1">
              <Volume2 className="w-2.5 h-2.5" />
              Audio Mix Changed
            </span>
          )}
          {diff.markersDelta !== 0 && (
            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-700 dark:text-violet-300 text-[10px] font-medium flex items-center gap-1">
              <Flag className="w-2.5 h-2.5" />
              Markers {diff.markersDelta > 0 ? `+${diff.markersDelta}` : diff.markersDelta}
            </span>
          )}
        </div>
      </div>

      {!hasClipChanges && !hasGlobalChanges ? (
        <div className="px-2.5 py-2 rounded-lg studio-surface border studio-border studio-text-muted text-[11px]">
          No structural differences from current timeline.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
          {diff.addedClips.map((item) => (
            <DiffClipRow
              key={`add-${item.clipId}`}
              kind="added"
              item={item}
              onJumpToTime={onJumpToTime}
            />
          ))}
          {diff.modifiedClips.map((item) => (
            <DiffClipRow
              key={`mod-${item.clipId}`}
              kind="modified"
              item={item}
              onJumpToTime={onJumpToTime}
            />
          ))}
          {diff.removedClips.map((item) => (
            <DiffClipRow
              key={`rem-${item.clipId}`}
              kind="removed"
              item={item}
              onJumpToTime={onJumpToTime}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface DiffClipRowProps {
  kind: 'added' | 'removed' | 'modified';
  item: SnapshotClipDiffItem;
  onJumpToTime?: (sec: number) => void;
}

const DiffClipRow: React.FC<DiffClipRowProps> = ({ kind, item, onJumpToTime }) => {
  const badge =
    kind === 'added'
      ? {
          label: 'Added',
          cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
          icon: <Plus className="w-2.5 h-2.5" />,
        }
      : kind === 'removed'
        ? {
            label: 'Removed',
            cls: 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
            icon: <Minus className="w-2.5 h-2.5" />,
          }
        : {
            label: 'Modified',
            cls: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
            icon: <GitCompare className="w-2.5 h-2.5" />,
          };

  return (
    <div className="px-2.5 py-1.5 rounded-lg studio-surface border studio-border flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex items-center gap-2 flex-1">
        <span
          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold inline-flex items-center gap-0.5 shrink-0 ${badge.cls}`}
        >
          {badge.icon}
          {badge.label}
        </span>
        <span className="font-medium studio-text truncate">{item.name}</span>
        <span className="text-[10px] studio-text-muted truncate shrink-0">
          {item.trackName}
        </span>
        {item.changeTags && item.changeTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {item.changeTags.map((tag) => (
              <span
                key={tag}
                className="px-1 py-0.5 rounded glass-well text-[9.5px] font-mono studio-text-secondary"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[10px] font-mono tabular-nums studio-text-muted">
          {formatTimecodeShort(item.startSec)} ({item.durationSec.toFixed(1)}s)
        </span>
        {onJumpToTime && (
          <button
            type="button"
            onClick={() => onJumpToTime(item.startSec)}
            title="Move playhead to clip timestamp and close"
            className="h-5 px-1.5 rounded studio-btn text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap"
          >
            <Clock className="w-2.5 h-2.5 studio-accent-text" />
            <span>Seek</span>
          </button>
        )}
      </div>
    </div>
  );
};
