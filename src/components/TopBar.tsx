import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clapperboard,
  Command,
  Download,
  MoreHorizontal,
  Palette,
  Redo2,
  Settings,
  SlidersHorizontal,
  Terminal,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type AspectRatioKey,
  ASPECT_RATIO_DIMENSIONS,
  inferAspectRatio,
} from '../schema/projectSchema';
import { useEditorStore } from '../store/editorStore';
import {
  resolveActiveThemeRuntime,
  STUDIO_THEMES,
  type StudioThemeId,
  useSettingsStore,
} from '../store/settingsStore';
import { type DockablePanelId, useWindowStore } from '../store/windowStore';
import {
  MultiWindowIcon,
  SnapshotHistoryIcon,
  StarEditEmblem,
  ThemeArtworkBanner,
} from './StudioIcons';

interface TopBarProps {
  onOpenCommandPalette: () => void;
  terminalOpen: boolean;
  onToggleTerminal: () => void;
  onOpenSettings: () => void;
  onOpenWindows: () => void;
  onOpenSnapshots?: () => void;
  onLoadIntroDemo?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenCommandPalette,
  terminalOpen,
  onToggleTerminal,
  onOpenSettings,
  onOpenWindows,
  onOpenSnapshots,
  onLoadIntroDemo,
}) => {
  const project = useEditorStore((s) => s.project);
  const validation = useEditorStore((s) => s.validation);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);

  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setFps = useEditorStore((s) => s.setFps);
  const setProjectTitle = useEditorStore((s) => s.setProjectTitle);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const fixTimelineGaps = useEditorStore((s) => s.fixTimelineGaps);
  const exportModalOpen = useEditorStore((s) => s.exportModalOpen);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);

  const prefs = useSettingsStore((s) => s.prefs);
  const uiSoundsEnabled = prefs.uiSoundsEnabled;
  const applyStylePreset = useSettingsStore((s) => s.applyStylePreset);
  const activateCustomTheme = useSettingsStore((s) => s.activateCustomTheme);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const activeRuntime = resolveActiveThemeRuntime(prefs);
  const windows = useWindowStore((s) => s.windows);
  const activeWindowsOnProject = useWindowStore((s) => s.activeWindowsOnProject);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.project.title);
  const [themeGalleryOpen, setThemeGalleryOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number }>({
    top: 52,
    left: 420,
  });
  const [mobileMenuCoords, setMobileMenuCoords] = useState<{ top: number; left: number }>({
    top: 52,
    left: 12,
  });
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const themePopoverRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (exportModalOpen) {
      setThemeGalleryOpen(false);
      setMobileMenuOpen(false);
    }
  }, [exportModalOpen]);

  useEffect(() => {
    if (!themeGalleryOpen) return;
    const syncPosition = () => {
      const rect = themeMenuRef.current?.getBoundingClientRect();
      if (!rect) return;
      const maxWidth = Math.max(200, window.innerWidth - 24);
      const popoverW = Math.min(356, maxWidth);
      const clampedLeft = Math.max(
        12,
        Math.min(window.innerWidth - popoverW - 12, rect.left),
      );
      setPopoverCoords({
        top: Math.max(12, Math.min(window.innerHeight - 180, Math.round(rect.bottom + 8))),
        left: Math.round(clampedLeft),
      });
    };
    syncPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = themeMenuRef.current?.contains(target) ?? false;
      const inPopover = themePopoverRef.current?.contains(target) ?? false;
      if (!inTrigger && !inPopover) {
        setThemeGalleryOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeGalleryOpen(false);
    };
    let disposed = false;
    let rafId: number | null = null;
    window.addEventListener('resize', syncPosition);
    window.addEventListener('keydown', onKeyDown);
    rafId = window.requestAnimationFrame(() => {
      if (!disposed) window.addEventListener('pointerdown', onPointerDown, true);
    });
    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [themeGalleryOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const syncPosition = () => {
      const rect = mobileMenuTriggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const maxWidth = Math.max(220, window.innerWidth - 24);
      const popoverW = Math.min(310, maxWidth);
      const clampedLeft = Math.max(
        12,
        Math.min(window.innerWidth - popoverW - 12, rect.right - popoverW),
      );
      setMobileMenuCoords({
        top: Math.max(12, Math.min(window.innerHeight - 240, Math.round(rect.bottom + 8))),
        left: Math.round(clampedLeft),
      });
    };
    syncPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = mobileMenuTriggerRef.current?.contains(target) ?? false;
      const inPopover = mobileMenuPopoverRef.current?.contains(target) ?? false;
      if (!inTrigger && !inPopover) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    let disposed = false;
    let rafId: number | null = null;
    window.addEventListener('resize', syncPosition);
    window.addEventListener('keydown', onKeyDown);
    rafId = window.requestAnimationFrame(() => {
      if (!disposed) window.addEventListener('pointerdown', onPointerDown, true);
    });
    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const currentAspect = inferAspectRatio(project.project.width, project.project.height);
  const detachedCount = (Object.keys(windows) as DockablePanelId[]).filter(
    (k) => windows[k].detached,
  ).length;
  const windowBadgeCount =
    detachedCount > 0 ? detachedCount : activeWindowsOnProject > 1 ? activeWindowsOnProject : 0;

  return (
    <header className="h-11 shrink-0 glass-island px-2 sm:px-3.5 flex items-center justify-between gap-1 sm:gap-4 select-none overflow-x-auto overflow-y-hidden">
      {/* Zone 1: Brand Identity, Project Title & Inline Format Metadata */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 lg:min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <StarEditEmblem size={24} />
          <span className="font-display font-bold text-[13px] sm:text-[14px] tracking-tight studio-text whitespace-nowrap">
            StarEdit
          </span>
        </div>

        <span className="hidden sm:inline studio-text-muted text-xs" aria-hidden="true">
          /
        </span>

        {editingTitle ? (
          <input
            aria-label="Project title"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              setProjectTitle(titleDraft);
              setEditingTitle(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setProjectTitle(titleDraft);
                setEditingTitle(false);
              }
            }}
            autoFocus
            className="hidden sm:block glass-well rounded-md px-2 py-0.5 text-xs studio-text focus:outline-none w-44"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setTitleDraft(project.project.title);
              setEditingTitle(true);
            }}
            data-testid="project-title-button"
            className="hidden sm:inline-block text-[12.5px] font-medium studio-text-secondary hover:studio-text truncate max-w-[175px] xl:max-w-[235px] text-left transition-colors"
            title="Click to rename project"
          >
            {project.project.title}
          </button>
        )}

        <div className="hidden lg:flex items-center gap-1.5 pl-2 ml-1 border-l studio-border">
          <label className="sr-only" htmlFor="aspect-select">
            Aspect Ratio
          </label>
          <select
            id="aspect-select"
            aria-label="Aspect Ratio"
            value={currentAspect}
            onChange={(e) => setAspectRatio(e.target.value as AspectRatioKey)}
            className="bg-transparent text-[11px] studio-text-muted hover:studio-text font-mono focus:outline-none cursor-pointer transition-colors"
          >
            {(Object.keys(ASPECT_RATIO_DIMENSIONS) as AspectRatioKey[]).map((key) => (
              <option key={key} value={key} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">
                {key} · {ASPECT_RATIO_DIMENSIONS[key].width}×{ASPECT_RATIO_DIMENSIONS[key].height}
              </option>
            ))}
          </select>

          <span className="studio-text-muted text-[10px]" aria-hidden="true">
            ·
          </span>

          <label className="sr-only" htmlFor="fps-select">
            Frame Rate
          </label>
          <select
            id="fps-select"
            aria-label="Frame Rate"
            value={project.project.fps}
            onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
            className="bg-transparent text-[11px] studio-text-muted hover:studio-text font-mono tabular-nums focus:outline-none cursor-pointer transition-colors"
          >
            <option value={24} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">24fps</option>
            <option value={30} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">30fps</option>
            <option value={60} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">60fps</option>
          </select>
        </div>
      </div>

      {/* Zone 2: Quick Style Switcher, Visual Theme Gallery, Command Palette & History */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <div ref={themeMenuRef} className="relative flex items-center gap-1 glass-well rounded-md px-1 sm:px-1.5 h-7">
          <button
            type="button"
            data-testid="theme-gallery-trigger"
            aria-label="Open Visual Theme Gallery"
            aria-expanded={themeGalleryOpen}
            title="Preview all 5 Studio Themes with artwork & icons"
            onClick={() => setThemeGalleryOpen((v) => !v)}
            className="h-5 w-5 rounded flex items-center justify-center studio-ghost shrink-0"
          >
            <Palette className="w-3.5 h-3.5 studio-accent-text" />
          </button>
          <span className="hidden xl:flex items-center gap-0.5 shrink-0" aria-hidden="true">
            {activeRuntime.swatch.map((hex, i) => (
              <span
                key={i}
                className="w-2 h-2 rounded-full border border-black/20 dark:border-white/25"
                style={{ backgroundColor: hex }}
              />
            ))}
          </span>
          <label className="sr-only" htmlFor="ui-style-select">
            UI Style
          </label>
          <div className="relative hidden sm:inline-flex items-center gap-1.5 h-6 pl-1 pr-1 shrink-0 select-none">
            <span
              aria-hidden="true"
              className="text-[11.5px] font-medium studio-text whitespace-nowrap leading-none pointer-events-none"
            >
              {prefs.activeCustomThemeId
                ? `★ ${prefs.customThemes.find((c) => c.id === prefs.activeCustomThemeId)?.name ?? 'Custom'}`
                : (STUDIO_THEMES[prefs.theme]?.name ?? prefs.theme)}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="w-3 h-3 studio-text-muted pointer-events-none shrink-0"
            />
            <select
              id="ui-style-select"
              aria-label="UI Style"
              value={prefs.activeCustomThemeId ? `custom:${prefs.activeCustomThemeId}` : prefs.theme}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith('custom:')) {
                  activateCustomTheme(val.slice('custom:'.length));
                } else {
                  applyStylePreset(val as StudioThemeId);
                }
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            >
              <optgroup
                label="Studio Themes"
                className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
              >
                {(Object.keys(STUDIO_THEMES) as StudioThemeId[]).map((id) => (
                  <option
                    key={id}
                    value={id}
                    className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                  >
                    {STUDIO_THEMES[id].name}
                  </option>
                ))}
              </optgroup>
              {prefs.customThemes.length > 0 && (
                <optgroup
                  label="Custom Themes"
                  className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                >
                  {prefs.customThemes.map((custom) => (
                    <option
                      key={custom.id}
                      value={`custom:${custom.id}`}
                      className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                    >
                      ★ {custom.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {themeGalleryOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={themePopoverRef}
                role="menu"
                aria-label="Studio Visual Theme Gallery"
                data-testid="theme-gallery-popover"
                style={{ top: `${popoverCoords.top}px`, left: `${popoverCoords.left}px` }}
                className="fixed z-40 w-[356px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-70px)] overflow-y-auto glass-capsule studio-modal-enter rounded-xl p-2.5 shadow-2xl space-y-2 border studio-border"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="font-display text-xs font-semibold studio-text">
                    Studio Themes
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setThemeGalleryOpen(false);
                      onOpenSettings();
                    }}
                    className="text-[10.5px] font-medium studio-accent-text hover:underline flex items-center gap-1"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Customize</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(STUDIO_THEMES) as StudioThemeId[]).map((id) => {
                    const th = STUDIO_THEMES[id];
                    const isActive = !prefs.activeCustomThemeId && prefs.theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        data-testid={`quick-theme-card-${id}`}
                        onClick={() => {
                          applyStylePreset(id);
                          setThemeGalleryOpen(false);
                        }}
                        className={`group w-full rounded-lg border overflow-hidden flex items-center gap-2.5 p-1.5 text-left transition-all ${
                          isActive ? 'studio-accent-active' : 'studio-btn'
                        }`}
                      >
                        <ThemeArtworkBanner
                          themeId={id}
                          className="w-[74px] h-[44px] rounded-md shrink-0"
                          alt={`${th.name} theme preview`}
                        />
                        <StarEditEmblem size={28} themeOverride={id} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11.5px] font-semibold studio-text truncate">
                              {th.name}
                            </span>
                            {isActive && <Check className="w-3.5 h-3.5 studio-accent-text shrink-0" />}
                          </div>
                          <div className="text-[10px] studio-text-muted truncate">
                            {th.tagline}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>,
              document.body,
            )}
        </div>

        <button
          type="button"
          onClick={() => {
            setThemeGalleryOpen(false);
            setMobileMenuOpen(false);
            onOpenCommandPalette();
          }}
          aria-label="Command Palette (⌘K)"
          className="hidden sm:flex h-7 px-2 sm:px-2.5 rounded-md studio-btn text-[11.5px] font-medium items-center gap-1.5 whitespace-nowrap"
        >
          <Command className="w-3 h-3 studio-accent-text" />
          <span className="hidden md:inline">Command</span>
          <span className="font-mono text-[10px] studio-text-muted">⌘K</span>
        </button>

        <div className="hidden sm:flex items-center gap-0.5 pl-1 border-l studio-border">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="h-7 w-7 flex items-center justify-center rounded-md studio-ghost disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="h-7 w-7 flex items-center justify-center rounded-md studio-ghost disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {!validation.valid && (
          <button
            type="button"
            onClick={fixTimelineGaps}
            className="h-7 px-2.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/25 text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title={validation.issues.map((i) => i.message).join('\n')}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Fix {validation.errorCount}</span>
          </button>
        )}
      </div>

      {/* Zone 3: Workspace Controls & Primary Export Action */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            setThemeGalleryOpen(false);
            setMobileMenuOpen(false);
            onOpenWindows();
          }}
          aria-label="Windows and Multi-Project Manager"
          title="Eject floating panels or open multiple browser windows & projects"
          className={`hidden sm:flex h-7 px-2 xl:px-2.5 rounded-md border text-[11.5px] font-medium items-center gap-1.5 whitespace-nowrap transition-all ${
            detachedCount > 0 || activeWindowsOnProject > 1
              ? 'studio-accent-active'
              : 'studio-btn'
          }`}
        >
          <MultiWindowIcon size={13} />
          <span className="hidden xl:inline">Windows</span>
          {windowBadgeCount > 0 && (
            <span className="font-mono text-[10px] tabular-nums studio-accent-text font-semibold">
              {windowBadgeCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTerminal}
          aria-label="Terminal"
          aria-pressed={terminalOpen}
          title="Toggle Global Terminal (Ctrl+`)"
          className={`h-7 px-2 xl:px-2.5 rounded-md border text-[11.5px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-all ${
            terminalOpen ? 'studio-accent-active' : 'studio-btn'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Terminal</span>
        </button>

        {onOpenSnapshots && (
          <button
            type="button"
            onClick={() => {
              setThemeGalleryOpen(false);
              setMobileMenuOpen(false);
              onOpenSnapshots();
            }}
            data-testid="open-snapshots-btn"
            aria-label="Project Version Snapshots"
            title="Save & Restore Timeline Checkpoints"
            className="hidden md:flex h-7 w-7 rounded-md studio-btn items-center justify-center"
          >
            <SnapshotHistoryIcon className="w-3.5 h-3.5 studio-accent-text" />
          </button>
        )}

        {onLoadIntroDemo && (
          <button
            type="button"
            onClick={() => {
              setThemeGalleryOpen(false);
              setMobileMenuOpen(false);
              onLoadIntroDemo();
            }}
            data-testid="load-intro-demo-btn"
            aria-label="Load and Play StarEdit Intro Demo"
            title="Reset & Play StarEdit Intro Demo Project"
            className="hidden md:flex h-7 w-7 rounded-md studio-btn items-center justify-center"
          >
            <Clapperboard className="w-3.5 h-3.5 studio-accent-text" />
          </button>
        )}

        <button
          type="button"
          onClick={() => updatePrefs({ uiSoundsEnabled: !uiSoundsEnabled })}
          aria-pressed={uiSoundsEnabled}
          aria-label={uiSoundsEnabled ? 'Mute UI Sound Effects' : 'Enable UI Sound Effects'}
          title={
            uiSoundsEnabled
              ? `UI Sound Effects On (${STUDIO_THEMES[activeRuntime.soundVoice]?.soundSignature ?? 'DSP SFX'})`
              : 'UI Sound Effects Muted'
          }
          data-testid="ui-sound-toggle-btn"
          className={`hidden sm:flex h-7 w-7 rounded-md items-center justify-center border transition-all ${
            uiSoundsEnabled ? 'studio-accent-active' : 'studio-btn'
          }`}
        >
          {uiSoundsEnabled ? (
            <Volume2 className="w-3.5 h-3.5 studio-accent-text" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 studio-text-muted" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setThemeGalleryOpen(false);
            setMobileMenuOpen(false);
            onOpenSettings();
          }}
          aria-label="Studio Settings"
          title="Studio Settings & Styles (⌘,)"
          className="h-7 w-7 rounded-md studio-btn flex items-center justify-center"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <button
          ref={mobileMenuTriggerRef}
          type="button"
          data-testid="mobile-topbar-menu-btn"
          aria-label="More studio actions"
          aria-expanded={mobileMenuOpen}
          title="More studio actions"
          onClick={() => {
            setThemeGalleryOpen(false);
            setMobileMenuOpen((v) => !v);
          }}
          className={`md:hidden h-7 w-7 rounded-md border flex items-center justify-center transition-all ${
            mobileMenuOpen ? 'studio-accent-active' : 'studio-btn'
          }`}
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>

        {mobileMenuOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={mobileMenuPopoverRef}
              role="menu"
              aria-label="More studio actions"
              data-testid="mobile-topbar-menu"
              style={{
                top: `${mobileMenuCoords.top}px`,
                left: `${mobileMenuCoords.left}px`,
                backgroundColor: 'var(--studio-panel-elevated)',
              }}
              className="fixed z-40 w-[310px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-70px)] overflow-y-auto glass-capsule backdrop-blur-2xl studio-modal-enter rounded-xl p-2.5 shadow-2xl space-y-2.5 border studio-border"
            >
              <div className="space-y-1.5 pb-2 border-b studio-border">
                <div className="text-[10px] font-mono uppercase tracking-wider studio-text-muted px-0.5">
                  Project
                </div>
                <input
                  aria-label="Mobile project title"
                  value={project.project.title}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  className="w-full h-7 glass-well rounded-md px-2 text-xs studio-text focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Mobile Aspect Ratio"
                    value={currentAspect}
                    onChange={(e) => setAspectRatio(e.target.value as AspectRatioKey)}
                    className="h-7 px-2 rounded-md glass-well text-[11px] font-mono studio-text focus:outline-none cursor-pointer"
                  >
                    {(Object.keys(ASPECT_RATIO_DIMENSIONS) as AspectRatioKey[]).map((key) => (
                      <option
                        key={key}
                        value={key}
                        className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                      >
                        {key} ({ASPECT_RATIO_DIMENSIONS[key].width}×{ASPECT_RATIO_DIMENSIONS[key].height})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Mobile Frame Rate"
                    value={project.project.fps}
                    onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                    className="h-7 px-2 rounded-md glass-well text-[11px] font-mono tabular-nums studio-text focus:outline-none cursor-pointer"
                  >
                    <option value={24} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">24 fps</option>
                    <option value={30} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">30 fps</option>
                    <option value={60} className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900">60 fps</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    undo();
                    setMobileMenuOpen(false);
                  }}
                  disabled={!canUndo}
                  className="h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    redo();
                    setMobileMenuOpen(false);
                  }}
                  disabled={!canRedo}
                  className="h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="mobile-menu-command-btn"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenCommandPalette();
                  }}
                  className="w-full h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2">
                    <Command className="w-3.5 h-3.5 studio-accent-text" />
                    <span>Command Palette</span>
                  </span>
                  <span className="font-mono text-[10px] studio-text-muted">⌘K</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="mobile-menu-windows-btn"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenWindows();
                  }}
                  className="w-full h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2">
                    <MultiWindowIcon size={14} />
                    <span>Windows &amp; Projects</span>
                  </span>
                  {windowBadgeCount > 0 && (
                    <span className="font-mono text-[10px] tabular-nums studio-accent-text font-semibold">
                      {windowBadgeCount}
                    </span>
                  )}
                </button>

                {onOpenSnapshots && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="mobile-menu-snapshots-btn"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenSnapshots();
                    }}
                    className="w-full h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center gap-2"
                  >
                    <SnapshotHistoryIcon className="w-3.5 h-3.5 studio-accent-text" />
                    <span>Project Snapshots</span>
                  </button>
                )}

                {onLoadIntroDemo && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="mobile-menu-demo-btn"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLoadIntroDemo();
                    }}
                    className="w-full h-8 px-2.5 rounded-lg studio-btn text-xs font-medium flex items-center gap-2"
                  >
                    <Clapperboard className="w-3.5 h-3.5 studio-accent-text" />
                    <span>Load Intro Demo</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  data-testid="mobile-menu-sound-btn"
                  onClick={() => updatePrefs({ uiSoundsEnabled: !uiSoundsEnabled })}
                  className={`w-full h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                    uiSoundsEnabled ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {uiSoundsEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 studio-accent-text" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 studio-text-muted" />
                    )}
                    <span>UI Sound Effects</span>
                  </span>
                  <span className="font-mono text-[10px] studio-text-muted">
                    {uiSoundsEnabled ? 'On' : 'Muted'}
                  </span>
                </button>
              </div>
            </div>,
            document.body,
          )}

        <button
          type="button"
          onClick={() => {
            setThemeGalleryOpen(false);
            setMobileMenuOpen(false);
            setExportModalOpen(true);
          }}
          className="h-7 px-2 sm:px-3.5 rounded-md btn-luminous text-[11.5px] font-semibold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap ml-0.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
