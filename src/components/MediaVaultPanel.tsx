import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  AudioWaveform,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import { resolveBrowserAssetUrl } from '../utils/runtimeEnv';
import { buildMediaBinSummary, type MediaBinFilter } from '../utils/mediaBin';
import {
  collectAssetTimelineUses,
  isAssetCompatibleWithClip,
  purgeUnusedAssets,
  sortAndFilterMediaEntries,
  swapSelectedClipAsset,
  type MediaSortMode,
} from '../utils/mediaPoolOps';
import { MediaSourceMonitor } from './MediaSourceMonitor';

export const MediaVaultPanel: React.FC = () => {
  const [mediaFilter, setMediaFilter] = useState<MediaBinFilter>('all');
  const [mediaQuery, setMediaQuery] = useState('');
  const [sortMode, setSortMode] = useState<MediaSortMode>('timeline');
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [mediaDropActive, setMediaDropActive] = useState(false);
  const [sourceAssetId, setSourceAssetId] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [useCycleIndex, setUseCycleIndex] = useState<Record<string, number>>({});

  const project = useEditorStore((s) => s.project);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const runBeatDetection = useEditorStore((s) => s.runBeatDetection);
  const loadProjectJson = useEditorStore((s) => s.loadProjectJson);
  const commitProject = useEditorStore((s) => s.commitProject);
  const applyServerProject = useEditorStore((s) => s.applyServerProject);
  const addUploadedAssetClip = useEditorStore((s) => s.addUploadedAssetClip);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);

  const selectedClip = useMemo(() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const found = track.clips.find((c) => c.id === selectedClipId);
      if (found) return found;
    }
    return null;
  }, [project.tracks, selectedClipId]);

  const rawSummary = useMemo(
    () => buildMediaBinSummary(project, mediaFilter, mediaQuery),
    [project, mediaFilter, mediaQuery],
  );

  const unusedTotal = useMemo(
    () => buildMediaBinSummary(project, 'all', '').entries.filter((e) => e.usageCount === 0).length,
    [project],
  );

  const visibleEntries = useMemo(
    () => sortAndFilterMediaEntries(rawSummary.entries, sortMode, unusedOnly),
    [rawSummary.entries, sortMode, unusedOnly],
  );

  const uploadMediaFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    for (const file of list) {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const res = loadProjectJson(text);
        setImportStatus(res.ok ? `Loaded ${file.name}` : `Error: ${res.error}`);
        continue;
      }
      setImportStatus(`Uploading ${file.name}...`);
      try {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(new Error('Failed to read local file'));
          reader.readAsDataURL(file);
        });
        const resp = await fetch('/api/assets/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: activeProjectId,
            filename: file.name,
            mimeType: file.type,
            dataBase64,
          }),
        });
        const json = (await resp.json()) as {
          ok: boolean;
          error?: string;
          project?: typeof project;
          asset?: { name?: string; type?: string };
        };
        if (json.ok && json.project) {
          applyServerProject(json.project);
          setImportStatus(`Uploaded ${json.asset?.name ?? file.name} (${json.asset?.type ?? 'asset'})`);
        } else {
          setImportStatus(`Upload error: ${json.error ?? 'Unknown failure'}`);
        }
      } catch (err) {
        setImportStatus(`Upload failed: ${err instanceof Error ? err.message : 'Network error'}`);
      }
    }
  };

  const handleMediaAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await uploadMediaFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = loadProjectJson(text);
    setImportStatus(res.ok ? `Loaded ${file.name}` : `Error: ${res.error}`);
    e.target.value = '';
  };

  const handleCycleAssetUse = (assetId: string) => {
    const uses = collectAssetTimelineUses(project, assetId);
    if (uses.length === 0) return;
    const idx = (useCycleIndex[assetId] ?? 0) % uses.length;
    const target = uses[idx];
    selectClip(target.trackId, target.clipId);
    setCurrentTimeSec(Number((target.startSec + 0.15).toFixed(2)));
    setUseCycleIndex((prev) => ({ ...prev, [assetId]: (idx + 1) % uses.length }));
  };

  const handlePurgeUnused = () => {
    const { project: next, removedCount } = purgeUnusedAssets(project);
    if (removedCount === 0) {
      setImportStatus('All media assets are currently referenced on the timeline.');
      return;
    }
    commitProject(next);
    if (sourceAssetId && !next.assets.some((a) => a.id === sourceAssetId)) {
      setSourceAssetId(null);
    }
    setImportStatus(`Removed ${removedCount} unused asset${removedCount === 1 ? '' : 's'} from pool.`);
  };

  return (
    <div
      data-testid="media-vault-panel"
      className={`flex-1 flex flex-col min-h-0 overflow-y-auto md:overflow-hidden transition-colors ${
        mediaDropActive ? 'bg-[var(--studio-accent)]/10' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!mediaDropActive) setMediaDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setMediaDropActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setMediaDropActive(false);
        if (e.dataTransfer.files?.length) {
          void uploadMediaFiles(e.dataTransfer.files);
        }
      }}
    >
      <div className="p-2.5 border-b studio-border space-y-2 shrink-0">
        {sourceAssetId ? (
          <div className="flex items-center gap-1">
            <label
              data-testid="media-upload-dropzone"
              className="flex-1 h-6 px-2 rounded-md studio-btn text-[10px] font-semibold studio-text flex items-center justify-center gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3 studio-accent-text shrink-0" />
              <span>Upload</span>
              <input
                type="file"
                multiple
                accept=".mp4,.webm,.mov,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.glb,.gltf,.cube,.json,.staredit.json"
                onChange={(e) => void handleMediaAssetUpload(e)}
                className="hidden"
              />
            </label>
            <label className="h-6 px-2 rounded-md studio-btn text-[10px] font-medium studio-text flex items-center justify-center gap-1 cursor-pointer">
              <FolderOpen className="w-3 h-3 studio-text-muted shrink-0" />
              <span>JSON</span>
              <input
                type="file"
                accept=".json,.staredit.json"
                onChange={(e) => void handleJsonUpload(e)}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => void runBeatDetection()}
              className="h-6 px-2 rounded-md studio-btn text-[10px] font-mono tabular-nums flex items-center justify-center gap-1 shrink-0"
              title="Detect Audio Beat Grid"
            >
              <AudioWaveform className="w-3 h-3 text-emerald-500" />
              <span>{project.project.bpm}</span>
            </button>
          </div>
        ) : (
          <>
            <label
              data-testid="media-upload-dropzone"
              className={`w-full py-2 px-2.5 rounded-lg border border-dashed text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                mediaDropActive
                  ? 'border-[var(--studio-accent)] bg-[var(--studio-accent)]/15 studio-text'
                  : 'studio-border glass-well hover:border-[var(--studio-accent)]/70 studio-text'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 studio-accent-text" />
                <span>{mediaDropActive ? 'Drop Files to Import' : 'Drop or Upload Media'}</span>
              </div>
              <span className="text-[9.5px] font-normal studio-text-muted">
                MP4 · PNG/JPG · MP3/WAV · .cube LUT · .glb · .json
              </span>
              <input
                type="file"
                multiple
                accept=".mp4,.webm,.mov,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.glb,.gltf,.cube,.json,.staredit.json"
                onChange={(e) => void handleMediaAssetUpload(e)}
                className="hidden"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <label className="flex-1 h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium studio-text flex items-center justify-center gap-1 cursor-pointer">
                <FolderOpen className="w-3 h-3 studio-text-muted" />
                <span>Import JSON</span>
                <input
                  type="file"
                  accept=".json,.staredit.json"
                  onChange={(e) => void handleJsonUpload(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => void runBeatDetection()}
                className="flex-1 h-6 px-2 rounded-md studio-btn text-[10.5px] font-mono tabular-nums flex items-center justify-center gap-1"
                title="Detect Audio Beat Grid"
              >
                <AudioWaveform className="w-3 h-3 text-emerald-500" />
                <span>{project.project.bpm} BPM</span>
              </button>
            </div>
          </>
        )}

        {/* Inline Media Pool Search & Category Filter */}
        <div className="flex items-center gap-1.5 h-7 px-2 rounded-md glass-well border studio-border">
          <Search className="w-3 h-3 studio-text-muted shrink-0" />
          <input
            type="text"
            data-testid="media-bin-search"
            value={mediaQuery}
            onChange={(e) => setMediaQuery(e.target.value)}
            placeholder="Filter media pool..."
            aria-label="Filter media pool"
            className="w-full bg-transparent text-[11px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-4 gap-1" role="group" aria-label="Filter media pool">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'visual', label: 'Visual' },
              { id: 'audio', label: 'Audio' },
              { id: 'lut', label: '3D/LUT' },
            ] as const
          ).map((cat) => {
            const active = mediaFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`media-filter-${cat.id}`}
                aria-pressed={active}
                onClick={() => setMediaFilter(cat.id)}
                className={`h-6 rounded-md text-[10px] font-medium border flex items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono text-[9px] opacity-75">
                  {rawSummary.counts[cat.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Sort & Unused Pool Actions */}
        <div className="flex items-center gap-1 pt-0.5">
          <select
            aria-label="Sort media pool"
            data-testid="media-sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as MediaSortMode)}
            className="flex-1 min-w-0 h-6 px-1.5 rounded-md glass-well border studio-border text-[9.5px] font-mono studio-text focus:outline-none"
          >
            <option value="timeline">Sort: Timeline</option>
            <option value="name">Sort: A–Z</option>
            <option value="type">Sort: Type</option>
            <option value="usage">Sort: Usage</option>
          </select>

          <button
            type="button"
            data-testid="media-unused-toggle"
            aria-pressed={unusedOnly}
            onClick={() => setUnusedOnly((v) => !v)}
            className={`h-6 px-2 rounded-md border text-[9.5px] font-mono whitespace-nowrap shrink-0 transition-colors ${
              unusedOnly ? 'studio-accent-active' : 'studio-btn'
            }`}
          >
            Unused ({unusedTotal})
          </button>

          {unusedTotal > 0 && (
            <button
              type="button"
              data-testid="media-purge-unused-btn"
              onClick={handlePurgeUnused}
              title={`Remove ${unusedTotal} unreferenced asset(s)`}
              aria-label="Purge unused assets"
              className="h-6 px-1.5 rounded-md studio-btn hover:text-rose-500 text-[9.5px] font-mono flex items-center gap-0.5 shrink-0"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          )}
        </div>

        {importStatus && (
          <div
            role="status"
            data-testid="media-status-msg"
            className="text-[10px] px-2.5 py-1.5 rounded-md glass-well border studio-border studio-text-secondary"
          >
            {importStatus}
          </div>
        )}
      </div>

      {/* Docked Source Monitor & In/Out Subclip Trimmer */}
      {(() => {
        if (!sourceAssetId) return null;
        const activeAsset = project.assets.find((a) => a.id === sourceAssetId);
        if (!activeAsset) return null;
        const activeEntry = rawSummary.entries.find((e) => e.asset.id === sourceAssetId);
        return (
          <MediaSourceMonitor
            asset={activeAsset}
            previewImageUrl={
              activeEntry?.previewImageUrl ??
              (activeAsset.type === 'image' ? activeAsset.path : null)
            }
            onClose={() => setSourceAssetId(null)}
            onInserted={(msg) => setImportStatus(msg)}
          />
        );
      })()}

      <div
        data-testid="media-bin-list"
        className="md:flex-1 md:overflow-y-auto p-2.5 space-y-2"
      >
        {visibleEntries.length === 0 ? (
          <div className="py-8 text-center text-[11px] studio-text-muted">
            {unusedOnly
              ? 'Every asset in this view is active on the timeline.'
              : 'No media assets match this filter.'}
          </div>
        ) : (
          visibleEntries.map(({ asset, previewImageUrl, usageCount, firstUse }) => {
            const isLoadedInSource = sourceAssetId === asset.id;
            const canSwap = isAssetCompatibleWithClip(asset, selectedClip?.kind);
            return (
              <div
                key={asset.id}
                data-testid={`media-asset-card-${asset.id}`}
                className={`rounded-lg overflow-hidden glass-well border transition-colors ${
                  isLoadedInSource
                    ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]/60'
                    : 'studio-border hover:border-[var(--studio-accent)]/50'
                }`}
              >
                {resolveBrowserAssetUrl(previewImageUrl) && (
                  <div className="relative aspect-video w-full bg-zinc-950 overflow-hidden">
                    <img
                      src={resolveBrowserAssetUrl(previewImageUrl)!}
                      alt={asset.name || asset.id}
                      loading="lazy"
                      onClick={() => setSourceAssetId(isLoadedInSource ? null : asset.id)}
                      className="w-full h-full object-cover cursor-pointer"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[9px] font-mono uppercase text-white/90">
                      {asset.type}
                    </span>
                    <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`media-source-btn-${asset.id}`}
                        onClick={() => setSourceAssetId(isLoadedInSource ? null : asset.id)}
                        className={`h-5 px-1.5 rounded border text-[9.5px] font-semibold transition-colors ${
                          isLoadedInSource
                            ? 'bg-[var(--studio-accent)] text-[var(--studio-cta-text)] border-transparent'
                            : 'bg-black/75 hover:bg-black/90 border-white/20 text-white'
                        }`}
                      >
                        Source
                      </button>
                      <button
                        type="button"
                        onClick={() => addUploadedAssetClip(asset)}
                        className="h-5 px-1.5 rounded bg-black/75 hover:bg-[var(--studio-accent)] border border-white/20 hover:border-transparent text-[9.5px] font-semibold text-white flex items-center gap-0.5 transition-colors"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                )}
                <div className="px-2.5 py-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium studio-text truncate">
                      {asset.name || asset.id}
                    </span>
                    {!previewImageUrl && (
                      <span className="text-[9.5px] font-mono studio-text-muted uppercase shrink-0">
                        {asset.type}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    {firstUse ? (
                      <button
                        type="button"
                        data-testid={`media-jump-${asset.id}`}
                        onClick={() => handleCycleAssetUse(asset.id)}
                        title={`Jump to ${asset.name || asset.id} on timeline (${firstUse.startSec.toFixed(1)}s)`}
                        className="text-[10px] font-mono tabular-nums studio-accent-text hover:underline flex items-center gap-1 truncate"
                      >
                        <span>Used {usageCount}×</span>
                        <span className="opacity-70">· {firstUse.startSec.toFixed(1)}s</span>
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono studio-text-muted">
                        {usageCount > 0 ? `Active (${usageCount}×)` : 'Unused'}
                      </span>
                    )}
                    <div className="flex items-center gap-1 shrink-0">
                      {canSwap && (
                        <button
                          type="button"
                          data-testid={`media-swap-btn-${asset.id}`}
                          onClick={() => {
                            const res = swapSelectedClipAsset(project, selectedClipId, asset);
                            if (res.ok) commitProject(res.project);
                            setImportStatus(res.message);
                          }}
                          title={`Swap selected clip source to ${asset.name || asset.id}`}
                          className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-0.5 shrink-0"
                        >
                          <ArrowLeftRight className="w-2.5 h-2.5 studio-accent-text" />
                          <span>Swap</span>
                        </button>
                      )}
                      {!previewImageUrl && (
                        <>
                          <button
                            type="button"
                            data-testid={`media-source-btn-${asset.id}`}
                            onClick={() => setSourceAssetId(isLoadedInSource ? null : asset.id)}
                            className={`h-5 px-1.5 rounded text-[9.5px] font-semibold shrink-0 border transition-colors ${
                              isLoadedInSource
                                ? 'studio-accent-active'
                                : 'studio-btn border-transparent'
                            }`}
                          >
                            Trim
                          </button>
                          <button
                            type="button"
                            onClick={() => addUploadedAssetClip(asset)}
                            className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium shrink-0"
                          >
                            {asset.type === 'lut3d' ? 'LUT' : '+ Add'}
                          </button>
                        </>
                      )}
                    </div>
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
