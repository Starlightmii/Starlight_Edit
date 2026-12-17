import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Keyboard, Play, Search, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { useSettingsStore } from '../store/settingsStore';
import {
  SHORTCUT_CATEGORIES,
  STUDIO_SHORTCUT_CATALOG,
  type ShortcutCategory,
  type ShortcutEntry,
  filterShortcutCatalog,
  findAdjacentMarkerTimeSec,
  formatShortcutCheatsheetText,
  groupShortcutsByCategory,
} from '../utils/shortcutCatalog';
import { computePlayInToOutTarget } from '../utils/transportOps';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCommandPalette?: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  onClose,
  onOpenCommandPalette,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ShortcutCategory>('All');
  const [copied, setCopied] = useState(false);
  const [ranLabel, setRanLabel] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const workArea = useEditorStore((s) => s.workArea);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const clearWorkArea = useEditorStore((s) => s.clearWorkArea);
  const toggleSafeZones = useEditorStore((s) => s.toggleSafeZones);
  const cycleExposureAssistMode = useEditorStore((s) => s.cycleExposureAssistMode);
  const toggleScopesOverlay = useEditorStore((s) => s.toggleScopesOverlay);
  const openContactSheet = useEditorStore((s) => s.openContactSheet);
  const loopPlayback = useSettingsStore((s) => s.prefs.loopPlayback);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const setSettingsOpen = useSettingsStore((s) => s.setSettingsOpen);
  const setSettingsSection = useSettingsStore((s) => s.setSettingsSection);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCategory('All');
      setRanLabel(null);
      return;
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (query.trim().length > 0) {
          setQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, query]);

  const filtered = useMemo(
    () => filterShortcutCatalog(STUDIO_SHORTCUT_CATALOG, query, category),
    [query, category],
  );
  const groups = useMemo(() => groupShortcutsByCategory(filtered), [filtered]);

  if (!open) return null;

  const handleCopyCheatsheet = async () => {
    const text = formatShortcutCheatsheetText(filtered);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleRunEntry = (entry: ShortcutEntry) => {
    if (!entry.actionId) return;
    switch (entry.actionId) {
      case 'toggle-safe-zones':
        toggleSafeZones();
        setRanLabel('Toggled Safe Zones');
        break;
      case 'cycle-exposure-assist':
        cycleExposureAssistMode();
        setRanLabel('Cycled Monitor Exposure Assist');
        break;
      case 'toggle-scopes':
        toggleScopesOverlay();
        setRanLabel('Toggled Broadcast Scopes');
        break;
      case 'open-contact-sheet':
        onClose();
        openContactSheet(3, 3);
        return;
      case 'open-command-palette':
        onClose();
        onOpenCommandPalette?.();
        return;
      case 'open-settings':
        onClose();
        setSettingsSection('appearance');
        setSettingsOpen(true);
        return;
      case 'jump-prev-marker': {
        const prevT = findAdjacentMarkerTimeSec(
          project.project.markers ?? [],
          currentTimeSec,
          'prev',
        );
        if (prevT !== null) {
          setCurrentTimeSec(prevT);
          setRanLabel(`Jumped to ${prevT.toFixed(2)}s`);
        }
        break;
      }
      case 'jump-next-marker': {
        const nextT = findAdjacentMarkerTimeSec(
          project.project.markers ?? [],
          currentTimeSec,
          'next',
        );
        if (nextT !== null) {
          setCurrentTimeSec(nextT);
          setRanLabel(`Jumped to ${nextT.toFixed(2)}s`);
        }
        break;
      }
      case 'play-in-out': {
        const target = computePlayInToOutTarget(project.project.durationSec, workArea);
        setCurrentTimeSec(target.startSec);
        setIsPlaying(true);
        onClose();
        return;
      }
      case 'toggle-loop': {
        const nextLoop = !loopPlayback;
        updatePrefs({ loopPlayback: nextLoop });
        setRanLabel(nextLoop ? 'Loop Playback Enabled' : 'Loop Playback Disabled');
        break;
      }
      case 'clear-work-area':
        clearWorkArea();
        setRanLabel('Cleared Work Area');
        break;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pro NLE Keyboard Shortcuts"
      data-testid="shortcuts-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl glass-capsule studio-modal-enter rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Top Bar */}
        <div className="relative px-4 sm:px-5 py-3 sm:py-3.5 border-b studio-border flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0 pr-8 sm:pr-0">
            <div className="flex items-center gap-2 min-w-0">
              <Keyboard className="w-4 h-4 studio-accent-text shrink-0" />
              <h2 className="font-display text-sm font-semibold studio-text truncate">
                Pro NLE Keyboard Shortcuts
              </h2>
            </div>
            <span className="text-[11px] sm:text-xs font-mono studio-text-muted tabular-nums whitespace-nowrap">
              {filtered.length} of {STUDIO_SHORTCUT_CATALOG.length} shortcuts
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCheatsheet()}
              className="h-7 px-2.5 rounded-md studio-btn text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              title="Copy visible shortcuts to clipboard"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy Cheat Sheet'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Keyboard Shortcuts"
              className="absolute right-3.5 top-2.5 sm:static h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Category Filter Bar */}
        <div className="px-5 py-2.5 border-b studio-border studio-surface flex flex-wrap items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 studio-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search key or action (e.g. Shift+E, zebra)…"
              aria-label="Search keyboard shortcuts"
              className="w-full h-8 pl-8 pr-7 rounded-md glass-well border studio-border text-xs studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none focus:border-[var(--studio-accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear shortcut search"
                className="absolute right-2 top-1/2 -translate-y-1/2 studio-text-muted hover:studio-text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            className="flex flex-wrap rounded-md glass-well p-0.5"
            role="tablist"
            aria-label="Shortcut categories"
          >
            {SHORTCUT_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors border ${
                    active ? 'studio-accent-active' : 'border-transparent studio-ghost'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {groups.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs studio-text-muted">
                No shortcuts matched &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('All');
                }}
                className="px-3 py-1 rounded-md studio-btn text-xs"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="columns-1 md:columns-2 gap-4">
              {groups.map((group) => (
                <div key={group.category} className="break-inside-avoid mb-4 space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h3 className="text-[11px] font-display font-semibold studio-accent-text uppercase tracking-wider">
                      {group.category}
                    </h3>
                    <span className="text-[10.5px] font-mono studio-text-muted tabular-nums">
                      {group.items.length}
                    </span>
                  </div>

                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] rounded-lg border studio-border studio-surface">
                    {group.items.map((item) => {
                      const joinGlyph = item.keyJoin ?? '+';
                      return (
                        <div
                          key={item.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="studio-text leading-snug">{item.action}</div>
                            {item.detail && (
                              <div className="text-[10.5px] studio-text-muted truncate mt-0.5">
                                {item.detail}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.actionId && (
                              <button
                                type="button"
                                onClick={() => handleRunEntry(item)}
                                title={`Trigger: ${item.action}`}
                                aria-label={`Run ${item.action}`}
                                className="h-6 px-1.5 rounded studio-btn text-[10px] font-medium flex items-center gap-1"
                              >
                                <Play className="w-2.5 h-2.5 studio-accent-text" />
                                <span>Run</span>
                              </button>
                            )}
                            <div className="flex items-center gap-1">
                              {item.keys.map((k, idx) => (
                                <React.Fragment key={`${item.id}-${k}-${idx}`}>
                                  {idx > 0 && (
                                    <span className="text-[10px] studio-text-muted">
                                      {joinGlyph}
                                    </span>
                                  )}
                                  <kbd className="px-1.5 py-0.5 rounded bg-black/[0.08] dark:bg-white/[0.12] border studio-border font-mono text-[10px] studio-text whitespace-nowrap">
                                    {k}
                                  </kbd>
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t studio-border flex flex-wrap items-center justify-between gap-2 text-[11px] studio-text-muted shrink-0">
          <span>
            {ranLabel ? (
              <span className="studio-accent-text font-medium">{ranLabel}</span>
            ) : (
              'Tip: Hold Alt while dragging on the Program Monitor to temporarily bypass center snap.'
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-md studio-btn text-xs font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
