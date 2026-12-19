import React, { useMemo, useState } from 'react';
import { CornerDownRight, Plus, Search, ArrowRightToLine, X } from 'lucide-react';
import { MOTION_TEMPLATES, type MotionTemplateMeta } from '../engine/templates';
import { useEditorStore } from '../store/editorStore';
import {
  MOTION_ACCENT_SWATCHES,
  MOTION_DURATION_OPTIONS,
  buildMotionTemplateClipPlacement,
  filterMotionTemplates,
  type MotionCategoryFilter,
} from '../utils/motionTemplateOps';
import { MotionTemplateArtwork } from './StudioIcons';

const CATEGORY_TABS: Array<{ id: MotionCategoryFilter; short: string }> = [
  { id: 'all', short: 'All' },
  { id: 'Typography', short: 'Type' },
  { id: 'Glass & UI', short: 'Glass' },
  { id: 'Data & 3D', short: 'Data' },
  { id: 'Audio & Captions', short: 'Audio' },
];

export const MotionTemplatesPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTimeSec = useEditorStore((s) => s.currentTimeSec);
  const commitProject = useEditorStore((s) => s.commitProject);
  const selectClip = useEditorStore((s) => s.selectClip);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);

  const [category, setCategory] = useState<MotionCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [headlineOverride, setHeadlineOverride] = useState('');
  const [accentColor, setAccentColor] = useState<string>(MOTION_ACCENT_SWATCHES[0]);
  const [durationSec, setDurationSec] = useState<number>(5);
  const [insertMode, setInsertMode] = useState<'playhead' | 'append'>('playhead');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterMotionTemplates(MOTION_TEMPLATES, category, query),
    [category, query],
  );

  const handleInsertTemplate = (tpl: MotionTemplateMeta) => {
    const res = buildMotionTemplateClipPlacement(project, tpl, {
      durationSec,
      mode: insertMode,
      atTimeSec: currentTimeSec,
      headlineOverride,
      accentColor,
    });
    if (!res) return;
    commitProject(res.project);
    selectClip(res.trackId, res.clipId);
    setCurrentTimeSec(Number((res.startSec + 0.1).toFixed(2)));
    setStatusMsg(`Inserted ${tpl.name} (${res.durationSec}s @ ${res.startSec.toFixed(1)}s)`);
  };

  return (
    <div
      data-testid="motion-templates-panel"
      className="flex-1 flex flex-col min-h-0"
    >
      {/* Top Filter & Quick Customize Bar */}
      <div className="p-2 border-b studio-border space-y-1.5 shrink-0">
        {/* Search Input */}
        <div className="flex items-center gap-1.5 h-6 px-2 rounded-md glass-well border studio-border">
          <Search className="w-3 h-3 studio-text-muted shrink-0" />
          <input
            type="text"
            data-testid="motion-search-input"
            aria-label="Filter motion presets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter titles, glass & HUDs..."
            className="w-full bg-transparent text-[11px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear motion search"
              className="studio-text-muted hover:studio-text shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="grid grid-cols-5 gap-1" role="group" aria-label="Motion preset categories">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`motion-cat-${tab.id}`}
                aria-pressed={active}
                title={`${tab.id} (${filtered.counts[tab.id]})`}
                onClick={() => setCategory(tab.id)}
                className={`h-5 rounded text-[9.5px] font-medium border transition-colors ${
                  active
                    ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                    : 'glass-well studio-border studio-text-muted hover:studio-text'
                }`}
              >
                {tab.short}
              </button>
            );
          })}
        </div>

        {/* Custom Title + Accent + Timing Controls */}
        <div className="p-1.5 rounded-lg glass-well border studio-border space-y-1.5">
          <input
            type="text"
            data-testid="motion-headline-input"
            aria-label="Custom title headline"
            value={headlineOverride}
            onChange={(e) => setHeadlineOverride(e.target.value)}
            placeholder="Custom title text (optional)..."
            className="w-full h-6 px-2 rounded glass-well border studio-border text-[10.5px] studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none focus:border-[var(--studio-accent)]"
          />

          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Accent color swatches">
              {MOTION_ACCENT_SWATCHES.map((hex) => {
                const selected = accentColor.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    data-testid={`motion-swatch-${hex}`}
                    aria-label={`Select accent color ${hex}`}
                    aria-pressed={selected}
                    onClick={() => setAccentColor(hex)}
                    className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                      selected
                        ? 'scale-110 ring-1 ring-[var(--studio-accent)] border-white'
                        : 'border-white/25 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Insert duration">
              {MOTION_DURATION_OPTIONS.map((sec) => {
                const active = durationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`motion-dur-${sec}`}
                    aria-pressed={active}
                    onClick={() => setDurationSec(sec)}
                    className={`h-5 px-1 rounded text-[9px] font-mono tabular-nums transition-colors ${
                      active ? 'studio-accent-active' : 'studio-ghost'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="motion-mode-playhead"
              aria-pressed={insertMode === 'playhead'}
              onClick={() => setInsertMode('playhead')}
              className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center justify-center gap-1 border transition-colors ${
                insertMode === 'playhead'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
              <span>@ Playhead</span>
            </button>
            <button
              type="button"
              data-testid="motion-mode-append"
              aria-pressed={insertMode === 'append'}
              onClick={() => setInsertMode('append')}
              className={`h-5 px-1.5 rounded text-[9.5px] font-medium flex items-center justify-center gap-1 border transition-colors ${
                insertMode === 'append'
                  ? 'bg-[var(--studio-accent)]/15 border-[var(--studio-accent)]/70 studio-text font-semibold'
                  : 'glass-well studio-border studio-text-muted'
              }`}
            >
              <ArrowRightToLine className="w-2.5 h-2.5 shrink-0" />
              <span>Track End</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            data-testid="motion-status-msg"
            className="text-[10px] font-mono px-2 py-0.5 rounded glass-well border studio-border studio-accent-text truncate"
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* Filtered Motion Template Cards */}
      <div
        data-testid="motion-templates-list"
        className="flex-1 overflow-y-auto p-2 space-y-2"
      >
        {filtered.templates.length === 0 ? (
          <div className="py-8 text-center text-[11px] studio-text-muted">
            No motion presets match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filtered.templates.map((tpl) => (
            <div
              key={tpl.id}
              data-testid={`motion-card-${tpl.id}`}
              className="group rounded-lg overflow-hidden studio-btn transition-all"
            >
              <MotionTemplateArtwork templateId={tpl.id} />
              <div className="p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold studio-text leading-tight line-clamp-2">{tpl.name}</div>
                    <div className="text-[10px] font-mono studio-accent-text mt-0.5">
                      {tpl.category}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`motion-add-${tpl.id}`}
                    onClick={() => handleInsertTemplate(tpl)}
                    aria-label={`Insert ${tpl.name} template`}
                    className="h-6 px-2 rounded-md btn-luminous text-[10.5px] font-semibold flex items-center gap-0.5 shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{insertMode === 'playhead' ? 'Insert' : 'Append'}</span>
                  </button>
                </div>
                <p className="text-[10.5px] studio-text-muted mt-1.5 leading-snug line-clamp-2">
                  {tpl.description}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
