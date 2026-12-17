import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  GitCompare,
  Pin,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import {
  appendSnapshotCapped,
  computeDetailedSnapshotDiff,
  computeSnapshotDiff,
  createProjectSnapshot,
  filterSnapshots,
  loadSnapshotsFromStorage,
  parseSnapshotProject,
  saveSnapshotsToStorage,
  toggleSnapshotPinned,
  type ProjectSnapshot,
} from '../utils/projectSnapshots';
import { SnapshotDiffInspector } from './SnapshotDiffInspector';
import { SnapshotHistoryIcon, StarEditEmblem } from './StudioIcons';

interface SnapshotsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SnapshotsModal: React.FC<SnapshotsModalProps> = ({ open, onClose }) => {
  const project = useEditorStore((s) => s.project);
  const loadProjectJson = useEditorStore((s) => s.loadProjectJson);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);

  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>([]);
  const [labelDraft, setLabelDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSnapshots(loadSnapshotsFromStorage(activeProjectId));
    setSearchQuery('');
    setExpandedDiffId(null);
    setFeedback(null);
  }, [open, activeProjectId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const visibleSnapshots = useMemo(() => {
    const filtered = filterSnapshots(snapshots, searchQuery);
    const pinned = filtered.filter((s) => Boolean(s.pinned));
    const unpinned = filtered.filter((s) => !s.pinned);
    return [...pinned, ...unpinned];
  }, [snapshots, searchQuery]);

  const expandedDiff = useMemo(() => {
    if (!expandedDiffId) return null;
    const target = snapshots.find((s) => s.id === expandedDiffId);
    if (!target) return null;
    return computeDetailedSnapshotDiff(project, target);
  }, [expandedDiffId, project, snapshots]);

  if (!open) return null;

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const label = labelDraft.trim() || `Version ${snapshots.length + 1}`;
    const snap = createProjectSnapshot(activeProjectId, project, label, noteDraft);
    const updated = appendSnapshotCapped(snapshots, snap);
    setSnapshots(updated);
    saveSnapshotsToStorage(activeProjectId, updated);
    setLabelDraft('');
    setNoteDraft('');
    setFeedback({ ok: true, text: `Saved checkpoint "${snap.label}".` });
  };

  const handleRestore = (snap: ProjectSnapshot) => {
    const validated = parseSnapshotProject(snap);
    if (!validated.ok) {
      setFeedback({ ok: false, text: validated.error });
      return;
    }
    const res = loadProjectJson(snap.projectJson);
    if (res.ok) {
      setFeedback({
        ok: true,
        text: `Restored "${snap.label}" to the timeline (Undo is available if you want to revert).`,
      });
    } else {
      setFeedback({ ok: false, text: res.error ?? 'Failed to restore checkpoint.' });
    }
  };

  const handleTogglePin = (snap: ProjectSnapshot) => {
    const updated = toggleSnapshotPinned(snapshots, snap.id);
    setSnapshots(updated);
    saveSnapshotsToStorage(activeProjectId, updated);
    setFeedback({
      ok: true,
      text: snap.pinned
        ? `Unpinned "${snap.label}".`
        : `Pinned "${snap.label}" to keep it protected from auto-cleanup.`,
    });
  };

  const handleDelete = (id: string) => {
    const updated = snapshots.filter((s) => s.id !== id);
    setSnapshots(updated);
    saveSnapshotsToStorage(activeProjectId, updated);
    if (expandedDiffId === id) setExpandedDiffId(null);
    setFeedback({ ok: true, text: 'Removed checkpoint.' });
  };

  const handleDownloadJson = (snap: ProjectSnapshot) => {
    const blob = new Blob([snap.projectJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snap.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'checkpoint'}.staredit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const res = loadProjectJson(raw);
      if (res.ok) {
        setFeedback({
          ok: true,
          text: `Loaded "${file.name}" onto the timeline (Undo is available to revert).`,
        });
      } else {
        setFeedback({
          ok: false,
          text: res.error ?? 'Invalid .staredit.json project file.',
        });
      }
    } catch {
      setFeedback({ ok: false, text: 'Could not read the selected JSON file.' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Project Version Snapshots"
      data-testid="snapshots-modal"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[660px] max-h-[86vh] glass-capsule studio-modal-enter rounded-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-3 sm:px-4 border-b studio-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <StarEditEmblem size={22} />
            <div className="min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-semibold studio-text leading-tight truncate">
                Timeline Checkpoints &amp; Diff Studio
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close snapshots"
            className="h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSaveSnapshot} className="p-3 sm:p-4 border-b studio-border space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold studio-text">Save Current Cut</span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums studio-text-muted">
                {project.tracks.length} tracks · {project.project.durationSec.toFixed(1)}s · {project.project.fps}fps
              </span>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.staredit.json,application/json"
                onChange={(e) => void handleImportJsonFile(e)}
                className="hidden"
              />
              <button
                type="button"
                data-testid="import-project-json-btn"
                onClick={() => importInputRef.current?.click()}
                className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                title="Load a .staredit.json project file onto the timeline"
              >
                <Upload className="w-3 h-3 studio-accent-text" />
                <span>Import JSON</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
            <input
              type="text"
              aria-label="Checkpoint name"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              placeholder={`Cut v${snapshots.length + 1} (e.g. Pre-Grade)`}
              className="h-8 px-2.5 rounded-md glass-well text-xs studio-text focus:outline-none"
            />
            <input
              type="text"
              aria-label="Checkpoint note"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Optional edit note..."
              className="h-8 px-2.5 rounded-md glass-well text-xs studio-text focus:outline-none"
            />
            <button
              type="submit"
              data-testid="save-snapshot-btn"
              className="h-8 px-3.5 rounded-md btn-luminous text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Snapshot</span>
            </button>
          </div>
          {snapshots.length > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 studio-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="snapshot-search-input"
                aria-label="Filter checkpoints"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search checkpoints by name, note, or resolution..."
                className="w-full h-7 pl-8 pr-7 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear checkpoint filter"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 studio-text-muted hover:studio-text"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
          {feedback && (
            <div
              role="status"
              className={`text-[11px] px-2.5 py-1.5 rounded-md border flex items-center gap-1.5 ${
                feedback.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.ok && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}
        </form>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2">
          {snapshots.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl glass-well mx-auto flex items-center justify-center studio-accent-text">
                <SnapshotHistoryIcon className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold studio-text">No saved checkpoints yet</div>
              <p className="text-[11px] studio-text-muted max-w-[340px] mx-auto leading-relaxed">
                Save snapshots before heavy color grades, razor edits, or AI skill rewrites so you can compare diffs and jump back anytime.
              </p>
            </div>
          ) : visibleSnapshots.length === 0 ? (
            <div className="py-8 text-center text-xs studio-text-muted">
              No checkpoints match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            visibleSnapshots.map((snap) => {
              const diff = computeSnapshotDiff(project, snap);
              const isExpanded = expandedDiffId === snap.id;
              const dateLabel = new Date(snap.createdAtIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              return (
                <div
                  key={snap.id}
                  data-testid={`snapshot-row-${snap.id}`}
                  className={`p-3 rounded-xl studio-surface border transition-colors ${
                    snap.pinned ? 'border-amber-500/45' : 'studio-border'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        {snap.pinned && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[9.5px] font-semibold inline-flex items-center gap-0.5 shrink-0">
                            <Pin className="w-2.5 h-2.5" />
                            Pinned
                          </span>
                        )}
                        <span className="text-xs font-semibold studio-text truncate">
                          {snap.label}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums studio-text-muted shrink-0">
                          {dateLabel}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums studio-text-secondary truncate">
                        {snap.clipCount} clips · {snap.trackCount} tracks · {snap.durationSec.toFixed(1)}s · {snap.width}×{snap.height}
                      </div>
                      <div className="text-[10.5px] studio-text-muted truncate">
                        {snap.note ? `${snap.note} · ` : ''}
                        <span className="studio-accent-text">{diff.label}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid={`snapshot-diff-${snap.id}`}
                        onClick={() => setExpandedDiffId(isExpanded ? null : snap.id)}
                        aria-expanded={isExpanded}
                        title="Compare clip, grade, and audio differences with current timeline"
                        className={`h-7 px-2 rounded-md studio-btn text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                          isExpanded
                            ? 'ring-1 ring-[rgba(var(--studio-accent-rgb),0.6)] studio-accent-text'
                            : ''
                        }`}
                      >
                        <GitCompare className="w-3 h-3" />
                        <span>Diff</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRestore(snap)}
                        className="h-7 px-2.5 rounded-md btn-luminous text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`snapshot-pin-${snap.id}`}
                        onClick={() => handleTogglePin(snap)}
                        aria-label={snap.pinned ? `Unpin ${snap.label}` : `Pin ${snap.label}`}
                        title={
                          snap.pinned
                            ? 'Unpin checkpoint'
                            : 'Pin milestone checkpoint (protected from rotation cleanup)'
                        }
                        className={`h-7 w-7 rounded-md flex items-center justify-center ${
                          snap.pinned
                            ? 'bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300'
                            : 'studio-btn'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadJson(snap)}
                        aria-label={`Export ${snap.label} JSON`}
                        title="Download checkpoint .staredit.json"
                        className="h-7 w-7 rounded-md studio-btn flex items-center justify-center"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(snap.id)}
                        aria-label={`Delete ${snap.label}`}
                        title="Delete checkpoint"
                        className="h-7 w-7 rounded-md studio-ghost hover:text-rose-500 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {isExpanded && expandedDiff && (
                    <SnapshotDiffInspector
                      diff={expandedDiff}
                      onJumpToTime={(sec) => {
                        setCurrentTimeSec(sec);
                        onClose();
                      }}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
