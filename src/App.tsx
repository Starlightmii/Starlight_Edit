import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, PanelBottomClose } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { LeftLibraryPanel } from './components/LeftLibraryPanel';
import { PreviewViewport } from './components/PreviewViewport';
import { RightInspector } from './components/RightInspector';
import { TimelinePanel } from './components/TimelinePanel';
import { AgentTerminalPanel } from './components/AgentTerminalPanel';
import { ContactSheetModal } from './components/ContactSheetModal';
import { ExportModal } from './components/ExportModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { SettingsModal } from './components/SettingsModal';
import { FloatingPanelWindow } from './components/FloatingPanelWindow';
import { WindowsManagerModal } from './components/WindowsManagerModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { BioMembraneBackdrop } from './components/BioMembraneBackdrop';
import { LiquidGlassFilter } from './components/LiquidGlassFilter';
import { AppBrandIntro } from './components/AppBrandIntro';
import { SnapshotsModal } from './components/SnapshotsModal';
import { StarEditEmblem } from './components/StudioIcons';
import { getThemeVisualAsset } from './utils/themeAssets';
import { isFileProtocol, isLocalServerOrigin } from './utils/runtimeEnv';
import { findAdjacentMarkerTimeSec } from './utils/shortcutCatalog';
import { computePlayInToOutTarget } from './utils/transportOps';
import {
  computeSliderPitch,
  computeSpatialPan,
  uiSoundEngine,
} from './engine/uiSoundEngine';
import { useEditorStore } from './store/editorStore';
import { resolveActiveThemeRuntime, useSettingsStore } from './store/settingsStore';
import {
  buildStudioUrl,
  type DockablePanelId,
  PANEL_META,
  useWindowStore,
} from './store/windowStore';
import { parseProjectDocument, type StarEditProject } from './schema/projectSchema';

const ALL_PANELS: DockablePanelId[] = ['library', 'preview', 'inspector', 'timeline', 'terminal'];

export const App: React.FC = () => {
  const projectTitle = useEditorStore((s) => s.project.project.title);
  const applyServerProject = useEditorStore((s) => s.applyServerProject);
  const setMcpConnected = useEditorStore((s) => s.setMcpConnected);
  const openContactSheet = useEditorStore((s) => s.openContactSheet);

  const prefs = useSettingsStore((s) => s.prefs);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const setSettingsOpen = useSettingsStore((s) => s.setSettingsOpen);

  const activeProjectId = useWindowStore((s) => s.activeProjectId);
  const instanceId = useWindowStore((s) => s.instanceId);
  const soloPanel = useWindowStore((s) => s.soloPanel);
  const windows = useWindowStore((s) => s.windows);
  const activeWindowsOnProject = useWindowStore((s) => s.activeWindowsOnProject);
  const setActiveWindowsOnProject = useWindowStore((s) => s.setActiveWindowsOnProject);
  const fetchProjects = useWindowStore((s) => s.fetchProjects);
  const dockAllPanels = useWindowStore((s) => s.dockAllPanels);

  const resetDemoProject = useEditorStore((s) => s.resetDemoProject);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);

  const [commandOpen, setCommandOpen] = useState(false);
  const [windowsOpen, setWindowsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [terminalExpanded, setTerminalExpanded] = useState(false);
  const [brandIntroOpen, setBrandIntroOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.has('autostart') || params.has('skipIntro') || params.has('panel')) {
      return false;
    }
    return useSettingsStore.getState().prefs.showIntroOnStartup;
  });
  const bottomDockRef = useRef<HTMLDivElement | null>(null);

  // Keep the browser tab favicon synchronized with the active Studio Theme icon
  useEffect(() => {
    if (typeof document === 'undefined' || isFileProtocol()) return;
    const activeTheme = resolveActiveThemeRuntime(prefs).soundVoice;
    const iconHref = getThemeVisualAsset(activeTheme).iconSrc;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = iconHref;
  }, [prefs.theme, prefs.activeCustomThemeId, prefs]);

  const handleLoadAndPlayIntroDemo = () => {
    resetDemoProject();
    setCurrentTimeSec(0);
    setIsPlaying(true);
  };

  // Allow Settings or TopBar to load/play the preloaded Demo Project or replay the quick Brand Intro
  useEffect(() => {
    const onLoadIntroDemo = () => {
      resetDemoProject();
      setCurrentTimeSec(0);
      setIsPlaying(true);
    };
    const onReplayBrandIntro = () => {
      setBrandIntroOpen(true);
    };
    window.addEventListener('staredit:load-intro-demo', onLoadIntroDemo);
    window.addEventListener('staredit:replay-brand-intro', onReplayBrandIntro);
    return () => {
      window.removeEventListener('staredit:load-intro-demo', onLoadIntroDemo);
      window.removeEventListener('staredit:replay-brand-intro', onReplayBrandIntro);
    };
  }, [resetDemoProject, setCurrentTimeSec, setIsPlaying]);

  // Global Theme-Matched Acoustic UI Engine (spatial clicks, silky hover micro-ticks, rotary slider detents)
  useEffect(() => {
    let preloadedTheme = '';
    let lastHoveredEl: HTMLElement | null = null;

    const ensurePreloaded = (theme: typeof prefs.theme) => {
      if (preloadedTheme !== theme) {
        preloadedTheme = theme;
        uiSoundEngine.preloadTheme(theme);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const curPrefs = useSettingsStore.getState().prefs;
      const { uiSoundsEnabled, uiSoundVolume, uiSoundSpatialEnabled, uiSoundEngineMode } = curPrefs;
      if (!uiSoundsEnabled || uiSoundVolume <= 0) return;

      const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
      ensurePreloaded(voice);

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, [role="switch"], [role="tab"], select, input[type="checkbox"]',
      ) as HTMLElement | null;
      if (!interactive) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      if (interactive.dataset.uiSound === 'none') return;

      const pan = uiSoundSpatialEnabled
        ? computeSpatialPan(e.clientX, window.innerWidth)
        : 0;
      const opts = { pan, spatialEnabled: uiSoundSpatialEnabled, engineMode: uiSoundEngineMode };

      const role = interactive.getAttribute('role');
      const testId = interactive.dataset.testid ?? '';
      if (role === 'switch') {
        const isChecked = interactive.getAttribute('aria-checked') === 'true';
        uiSoundEngine.play(isChecked ? 'toggleOff' : 'toggleOn', voice, uiSoundVolume, opts);
      } else if (interactive.tagName === 'INPUT' && (interactive as HTMLInputElement).type === 'checkbox') {
        const isChecked = (interactive as HTMLInputElement).checked;
        uiSoundEngine.play(isChecked ? 'toggleOff' : 'toggleOn', voice, uiSoundVolume, opts);
      } else if (role === 'tab' || testId.startsWith('rail-tab-')) {
        uiSoundEngine.play('tab', voice, uiSoundVolume, opts);
      } else if (!testId.startsWith('style-card-') && !testId.startsWith('custom-theme-card-')) {
        const ariaLabel = interactive.getAttribute('aria-label') ?? '';
        if (ariaLabel === 'Play') {
          uiSoundEngine.play('play', voice, uiSoundVolume, opts);
        } else if (ariaLabel === 'Pause') {
          uiSoundEngine.play('pause', voice, uiSoundVolume, opts);
        } else if (ariaLabel === 'Undo') {
          uiSoundEngine.play('undo', voice, uiSoundVolume, opts);
        } else if (ariaLabel === 'Redo') {
          uiSoundEngine.play('redo', voice, uiSoundVolume, opts);
        } else {
          uiSoundEngine.play('click', voice, uiSoundVolume, opts);
        }
      }
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const curPrefs = useSettingsStore.getState().prefs;
      const {
        uiSoundsEnabled,
        uiSoundHoverEnabled,
        uiSoundVolume,
        uiSoundSpatialEnabled,
        uiSoundEngineMode,
      } = curPrefs;
      if (!uiSoundsEnabled || !uiSoundHoverEnabled || uiSoundVolume <= 0) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, [role="switch"], [role="tab"], select',
      ) as HTMLElement | null;
      if (!interactive || interactive === lastHoveredEl) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      if (interactive.dataset.uiSound === 'none') return;

      lastHoveredEl = interactive;
      const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
      ensurePreloaded(voice);
      const pan = uiSoundSpatialEnabled
        ? computeSpatialPan(e.clientX, window.innerWidth)
        : 0;
      uiSoundEngine.play('hover', voice, uiSoundVolume, {
        pan,
        spatialEnabled: uiSoundSpatialEnabled,
        engineMode: uiSoundEngineMode,
      });
    };

    const onRangeInput = (e: Event) => {
      const target = e.target as HTMLInputElement | null;
      if (!target || target.tagName !== 'INPUT' || target.type !== 'range') return;
      const curPrefs = useSettingsStore.getState().prefs;
      const { uiSoundsEnabled, uiSoundVolume, uiSoundSpatialEnabled, uiSoundEngineMode } = curPrefs;
      if (!uiSoundsEnabled || uiSoundVolume <= 0) return;

      const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
      ensurePreloaded(voice);
      const min = Number(target.min || 0);
      const max = Number(target.max || 100);
      const val = Number(target.value || 0);
      const ratio = max > min ? (val - min) / (max - min) : 0.5;
      const rect = target.getBoundingClientRect();
      const centerX = rect.left + rect.width * Math.max(0, Math.min(1, ratio));
      const pan = uiSoundSpatialEnabled
        ? computeSpatialPan(centerX, window.innerWidth)
        : 0;

      uiSoundEngine.play('sliderTick', voice, uiSoundVolume, {
        pan,
        pitchMultiplier: computeSliderPitch(ratio),
        spatialEnabled: uiSoundSpatialEnabled,
        engineMode: uiSoundEngineMode,
      });
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerover', onPointerOver, { passive: true });
    window.addEventListener('input', onRangeInput, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerover', onPointerOver);
      window.removeEventListener('input', onRangeInput);
    };
  }, []);

  // Keep browser tab title synced with the active project (and solo panel when popped out)
  useEffect(() => {
    const suffix = soloPanel ? ` · ${PANEL_META[soloPanel].title}` : '';
    document.title = `${projectTitle}${suffix} — StarEdit Studio`;
  }, [projectTitle, soloPanel]);

  // Multi-Project + Multi-Window Live Sync (Per-project HTTP State + SSE + BroadcastChannel)
  useEffect(() => {
    let active = true;
    const projectQuery = `project=${encodeURIComponent(activeProjectId)}`;
    const hasHttpBackend = isLocalServerOrigin();
    let events: EventSource | null = null;

    if (hasHttpBackend) {
      void fetchProjects();

      fetch(`/api/state?${projectQuery}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((payload: { project?: unknown } | null) => {
          if (!active || !payload?.project) return;
          const checked = parseProjectDocument(payload.project);
          if (checked.ok && checked.data) {
            applyServerProject(checked.data);
          }
        })
        .catch(() => {
          // Offline/local fallback uses bundled project
        });

      let receivedConnected = false;
      let consecutiveErrorDrops = 0;
      events = new EventSource(`/api/events?${projectQuery}`);

      events.addEventListener('connected', (ev) => {
        if (!active) return;
        receivedConnected = true;
        consecutiveErrorDrops = 0;
        setMcpConnected(true);
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { activeWindows?: number };
          if (typeof data.activeWindows === 'number') {
            setActiveWindowsOnProject(data.activeWindows);
          }
        } catch {
          // Ignore
        }
      });

      events.addEventListener('presence', (ev) => {
        if (!active) return;
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { activeWindows?: number };
          if (typeof data.activeWindows === 'number') {
            setActiveWindowsOnProject(data.activeWindows);
          }
        } catch {
          // Ignore
        }
      });

      events.addEventListener('mcp_event', (ev) => {
        if (!active) return;
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            tool: string;
            ok: boolean;
            mutated: boolean;
            summary: string;
            sourceInstanceId?: string;
            data?: Record<string, unknown>;
            uiAction?: { type: string; cols?: number; rows?: number };
            project?: StarEditProject;
          };

          if (payload.sourceInstanceId && payload.sourceInstanceId === instanceId) {
            return;
          }

          if (payload.mutated && payload.project) {
            const checked = parseProjectDocument(payload.project);
            if (checked.ok && checked.data) {
              applyServerProject(checked.data, {
                id: `sse-${Date.now()}`,
                timestamp: new Date().toLocaleTimeString(),
                source: 'http-mcp',
                tool: payload.tool,
                ok: payload.ok,
                summary: payload.summary,
                data: payload.data ?? {},
              });
            }
          }
          if (payload.uiAction?.type === 'open_contact_sheet') {
            openContactSheet(payload.uiAction.cols ?? 3, payload.uiAction.rows ?? 3);
          }
        } catch {
          // Ignore malformed SSE payload
        }
      });

      events.onerror = () => {
        if (!active) return;
        consecutiveErrorDrops += 1;
        setMcpConnected(false);
        if (
          events &&
          (events.readyState === EventSource.CLOSED || (!receivedConnected && consecutiveErrorDrops >= 3))
        ) {
          events.close();
        }
      };
    }

    // Instant same-origin multi-window sync via BroadcastChannel
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('staredit-live-sync-v2');
        channel.onmessage = (event: MessageEvent) => {
          if (!active) return;
          const msg = event.data as {
            type?: string;
            projectId?: string;
            sourceInstanceId?: string;
            project?: unknown;
          };
          if (
            msg?.type === 'project_update' &&
            msg.projectId === activeProjectId &&
            msg.sourceInstanceId !== instanceId &&
            msg.project
          ) {
            const checked = parseProjectDocument(msg.project);
            if (checked.ok && checked.data) {
              applyServerProject(checked.data);
            }
          }
        };
      }
    } catch {
      // BroadcastChannel unavailable on opaque/file:// origins
    }

    return () => {
      active = false;
      events?.close();
      channel?.close();
    };
  }, [
    activeProjectId,
    instanceId,
    applyServerProject,
    setMcpConnected,
    openContactSheet,
    setActiveWindowsOnProject,
    fetchProjects,
  ]);

  // Global NLE Keyboard Shortcuts + Cmd/Ctrl+K Command Palette + Ctrl+` Terminal + Cmd/Ctrl+, Settings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '`') {
        e.preventDefault();
        const cur = useSettingsStore.getState().prefs.showTerminal;
        useSettingsStore.getState().updatePrefs({ showTerminal: !cur });
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        const cur = useSettingsStore.getState().settingsOpen;
        useSettingsStore.getState().setSettingsOpen(!cur);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditing) return;

      const state = useEditorStore.getState();
      const lower = e.key.toLowerCase();
      const hasMod = e.metaKey || e.ctrlKey;

      if (e.code === 'Space') {
        e.preventDefault();
        const curPrefs = useSettingsStore.getState().prefs;
        if (e.shiftKey) {
          const target = computePlayInToOutTarget(state.project.project.durationSec, state.workArea);
          state.setCurrentTimeSec(target.startSec);
          state.setIsPlaying(true);
          if (curPrefs.uiSoundsEnabled && curPrefs.uiSoundVolume > 0) {
            const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
            uiSoundEngine.play('play', voice, curPrefs.uiSoundVolume, {
              spatialEnabled: curPrefs.uiSoundSpatialEnabled,
              engineMode: curPrefs.uiSoundEngineMode,
            });
          }
          return;
        }
        const wasPlaying = state.isPlaying;
        state.togglePlay();
        if (curPrefs.uiSoundsEnabled && curPrefs.uiSoundVolume > 0) {
          const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
          uiSoundEngine.play(wasPlaying ? 'pause' : 'play', voice, curPrefs.uiSoundVolume, {
            spatialEnabled: curPrefs.uiSoundSpatialEnabled,
            engineMode: curPrefs.uiSoundEngineMode,
          });
        }
      } else if (hasMod && lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (state.past.length > 0) {
          state.undo();
          const curPrefs = useSettingsStore.getState().prefs;
          if (curPrefs.uiSoundsEnabled && curPrefs.uiSoundVolume > 0) {
            const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
            uiSoundEngine.play('undo', voice, curPrefs.uiSoundVolume, {
              spatialEnabled: curPrefs.uiSoundSpatialEnabled,
              engineMode: curPrefs.uiSoundEngineMode,
            });
          }
        }
      } else if (hasMod && (lower === 'y' || (lower === 'z' && e.shiftKey))) {
        e.preventDefault();
        if (state.future.length > 0) {
          state.redo();
          const curPrefs = useSettingsStore.getState().prefs;
          if (curPrefs.uiSoundsEnabled && curPrefs.uiSoundVolume > 0) {
            const voice = resolveActiveThemeRuntime(curPrefs).soundVoice;
            uiSoundEngine.play('redo', voice, curPrefs.uiSoundVolume, {
              spatialEnabled: curPrefs.uiSoundSpatialEnabled,
              engineMode: curPrefs.uiSoundEngineMode,
            });
          }
        }
      } else if (hasMod && lower === 'c') {
        if (state.selectedClipId) {
          e.preventDefault();
          state.copySelectedClip();
        }
      } else if (hasMod && lower === 'v') {
        if (state.clipboardClip) {
          e.preventDefault();
          state.pasteClipboardClip();
        }
      } else if (hasMod && lower === 'a') {
        e.preventDefault();
        state.selectAllUnlockedClips();
      } else if (hasMod && lower === 'd') {
        if (state.selectedClipId) {
          e.preventDefault();
          state.duplicateSelectedClip();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.altKey) {
          state.nudgeSelectedClips(e.shiftKey ? -5 : -1);
        } else {
          state.stepFrames(e.shiftKey ? -10 : -1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.altKey) {
          state.nudgeSelectedClips(e.shiftKey ? 5 : 1);
        } else {
          state.stepFrames(e.shiftKey ? 10 : 1);
        }
      } else if (e.key === 'ArrowUp' && !hasMod) {
        e.preventDefault();
        state.jumpToAdjacentEdit('prev');
      } else if (e.key === 'ArrowDown' && !hasMod) {
        e.preventDefault();
        state.jumpToAdjacentEdit('next');
      } else if (e.key === 'Home') {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTimeSec(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTimeSec(Math.max(0, state.project.project.durationSec - 0.05));
      } else if (!hasMod && e.shiftKey && lower === 'c') {
        e.preventDefault();
        state.openContactSheet(3, 3);
      } else if (!hasMod && e.shiftKey && lower === 'g') {
        e.preventDefault();
        state.toggleScopesOverlay();
      } else if (!hasMod && e.shiftKey && lower === 'e') {
        e.preventDefault();
        state.cycleExposureAssistMode();
      } else if (!hasMod && !e.shiftKey && lower === 'g') {
        e.preventDefault();
        state.toggleSafeZones();
      } else if (!hasMod && (e.key === '[' || e.key === ']')) {
        const targetTime = findAdjacentMarkerTimeSec(
          state.project.project.markers ?? [],
          state.currentTimeSec,
          e.key === '[' ? 'prev' : 'next',
        );
        if (targetTime !== null) {
          e.preventDefault();
          state.setIsPlaying(false);
          state.setCurrentTimeSec(targetTime);
        }
      } else if (!hasMod && lower === 'v') {
        e.preventDefault();
        state.setTimelineTool('select');
      } else if (!hasMod && lower === 'b') {
        e.preventDefault();
        state.setTimelineTool('ripple');
      } else if (!hasMod && lower === 'r') {
        e.preventDefault();
        state.setTimelineTool('stretch');
      } else if (!hasMod && lower === 'c') {
        e.preventDefault();
        state.setTimelineTool('razor');
      } else if (!hasMod && e.altKey && lower === 'l') {
        e.preventDefault();
        const curLoop = useSettingsStore.getState().prefs.loopPlayback;
        useSettingsStore.getState().updatePrefs({ loopPlayback: !curLoop });
      } else if (!hasMod && e.altKey && lower === 'x') {
        e.preventDefault();
        state.clearWorkArea();
      } else if (!hasMod && !e.altKey && (lower === 'j' || lower === 'k' || lower === 'l')) {
        e.preventDefault();
        state.shuttlePlayback(lower);
      } else if (!hasMod && lower === 'q') {
        e.preventDefault();
        state.rippleTrimToPlayhead('head');
      } else if (!hasMod && lower === 'w') {
        e.preventDefault();
        state.rippleTrimToPlayhead('tail');
      } else if (!hasMod && lower === 'd') {
        e.preventDefault();
        state.toggleClipDisabled();
      } else if (!hasMod && lower === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          state.splitAllTracksAt();
        } else {
          state.splitSelectedClip();
        }
      } else if (!hasMod && lower === 'i') {
        e.preventDefault();
        state.setWorkAreaIn();
      } else if (!hasMod && lower === 'o') {
        e.preventDefault();
        state.setWorkAreaOut();
      } else if (!hasMod && lower === 'm') {
        e.preventDefault();
        state.addMarker();
      } else if (!hasMod && e.shiftKey && lower === 'z') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('staredit:fit-timeline'));
      } else if (!hasMod && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (state.selectedClipIds.length > 0 || state.selectedClipId) {
          e.preventDefault();
          state.deleteSelectedClips(e.shiftKey);
        }
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    const onOpenShortcuts = () => setShortcutsOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('staredit:open-shortcuts', onOpenShortcuts);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('staredit:open-shortcuts', onOpenShortcuts);
    };
  }, []);

  const handleDockHeightResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = prefs.bottomDockHeightPx;

    const onMove = (ev: PointerEvent) => {
      const deltaY = startY - ev.clientY;
      updatePrefs({ bottomDockHeightPx: startHeight + deltaY });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleTerminalWidthResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dockEl = bottomDockRef.current;
    if (!dockEl) return;
    const dockWidth = dockEl.getBoundingClientRect().width;
    const startX = e.clientX;
    const startPct = prefs.terminalWidthPct;
    setTerminalExpanded(false);

    const onMove = (ev: PointerEvent) => {
      const deltaPx = startX - ev.clientX;
      const deltaPct = (deltaPx / Math.max(400, dockWidth)) * 100;
      updatePrefs({ terminalWidthPct: startPct + deltaPct });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderPanelContent = (panelId: DockablePanelId, isFloating: boolean) => {
    switch (panelId) {
      case 'library':
        return <LeftLibraryPanel isFloating={isFloating} />;
      case 'preview':
        return <PreviewViewport isFloating={isFloating} />;
      case 'inspector':
        return <RightInspector isFloating={isFloating} />;
      case 'timeline':
        return <TimelinePanel isFloating={isFloating} />;
      case 'terminal':
        return (
          <AgentTerminalPanel
            isFloating={isFloating}
            expanded={false}
            onToggleExpand={() => undefined}
          />
        );
    }
  };

  const densityClass =
    prefs.density === 'compact'
      ? 'p-1 gap-1'
      : prefs.density === 'spacious'
        ? 'p-3 gap-3'
        : 'p-1.5 gap-1.5';

  const gapClass =
    prefs.density === 'compact'
      ? 'gap-1'
      : prefs.density === 'spacious'
        ? 'gap-3'
        : 'gap-1.5';

  // Solo Browser Window Mode (/?project=<id>&panel=<panelId>) for multi-monitor editing
  if (soloPanel) {
    return (
      <div
        className={`h-screen w-screen overflow-hidden studio-desk studio-text flex flex-col ${densityClass}`}
      >
        <header className="h-10 shrink-0 glass-island px-3 flex items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-2 min-w-0">
            <StarEditEmblem size={22} />
            <span className="font-display text-xs font-bold studio-text whitespace-nowrap">
              {PANEL_META[soloPanel].title}
            </span>
            <span className="studio-text-muted text-xs">/</span>
            <span className="text-xs studio-text-secondary truncate">{projectTitle}</span>
            <span className="hidden sm:inline font-mono text-[10px] studio-accent-text whitespace-nowrap">
              · {activeWindowsOnProject} synced window{activeWindowsOnProject > 1 ? 's' : ''}
            </span>
          </div>

          <a
            href={buildStudioUrl(activeProjectId)}
            className="h-7 px-2.5 rounded-md studio-btn text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3" />
            <span>Open Full Studio</span>
          </a>
        </header>

        <div className="flex-1 min-h-0 flex overflow-hidden">
          {renderPanelContent(soloPanel, true)}
        </div>

        <ContactSheetModal />
        <ExportModal />
      </div>
    );
  }

  const libraryDocked = prefs.showLeftLibrary && !windows.library.detached;
  const previewDocked = !windows.preview.detached;
  const inspectorDocked = prefs.showRightInspector && !windows.inspector.detached;
  const timelineDocked = !windows.timeline.detached;
  const terminalDocked = prefs.showTerminal && !windows.terminal.detached;

  const hasCenterDocked = libraryDocked || previewDocked || inspectorDocked;
  const hasBottomDocked = timelineDocked || terminalDocked;
  const detachedPanels = ALL_PANELS.filter((id) => windows[id].detached);

  return (
    <div
      className={`min-h-screen md:h-screen w-full overflow-x-hidden md:overflow-hidden studio-desk studio-text flex flex-col relative ${densityClass}`}
    >
      <BioMembraneBackdrop />
      <LiquidGlassFilter />

      <TopBar
        onOpenCommandPalette={() => setCommandOpen(true)}
        terminalOpen={prefs.showTerminal}
        onToggleTerminal={() => updatePrefs({ showTerminal: !prefs.showTerminal })}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenWindows={() => setWindowsOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onLoadIntroDemo={handleLoadAndPlayIntroDemo}
      />

      {/* Center Spatial Workspace: Docked Panels Expand Cleanly When Neighbors Are Ejected */}
      <main className={`md:flex-1 min-h-0 flex flex-col md:flex-row ${gapClass} md:overflow-hidden`}>
        {prefs.inspectorPosition === 'left' && inspectorDocked && <RightInspector />}
        {libraryDocked && <LeftLibraryPanel />}
        {previewDocked && <PreviewViewport />}
        {prefs.inspectorPosition === 'right' && inspectorDocked && <RightInspector />}

        {!hasCenterDocked && (
          <div className="flex-1 glass-island flex flex-col items-center justify-center gap-3 text-center p-6">
            <StarEditEmblem size={42} />
            <div className="space-y-1">
              <div className="font-display text-sm font-semibold studio-text">
                All Center Panels Floating
              </div>
              <p className="text-xs studio-text-muted max-w-sm">
                Arrange your floating panels freely across the canvas or dock them back into the studio frame anytime.
              </p>
            </div>
            <button
              type="button"
              onClick={dockAllPanels}
              className="h-8 px-3.5 rounded-md btn-luminous text-xs font-semibold flex items-center gap-1.5"
            >
              <PanelBottomClose className="w-3.5 h-3.5" />
              <span>Dock All Panels</span>
            </button>
          </div>
        )}
      </main>

      {/* Interactive Drag-to-Resize Horizontal Splitter & Bottom Split Dock */}
      {hasBottomDocked && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize bottom dock height"
            onPointerDown={handleDockHeightResize}
            className="hidden md:flex studio-splitter-h"
            title="Drag to resize timeline & terminal height"
          />

          <div
            ref={bottomDockRef}
            style={{ '--bottom-dock-h': `${prefs.bottomDockHeightPx}px` } as React.CSSProperties}
            className={`shrink-0 flex flex-col md:flex-row h-auto md:h-[var(--bottom-dock-h)] ${gapClass} min-h-0 md:overflow-hidden`}
          >
            {timelineDocked && <TimelinePanel />}
            {timelineDocked && terminalDocked && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize terminal width"
                onPointerDown={handleTerminalWidthResize}
                className="hidden md:flex studio-splitter-v"
                title="Drag to resize terminal width"
              />
            )}
            {terminalDocked && (
              <AgentTerminalPanel
                widthStyle={timelineDocked ? { width: `${prefs.terminalWidthPct}%` } : { width: '100%' }}
                expanded={timelineDocked ? terminalExpanded : false}
                onToggleExpand={() => setTerminalExpanded((v) => !v)}
              />
            )}
          </div>
        </>
      )}

      {/* Ejected Draggable & Resizable Floating Panel Windows */}
      {detachedPanels.map((panelId) => (
        <FloatingPanelWindow key={panelId} panelId={panelId}>
          {renderPanelContent(panelId, true)}
        </FloatingPanelWindow>
      ))}

      {/* Floating Glass Modals */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onOpenCommandPalette={() => setCommandOpen(true)}
      />
      <WindowsManagerModal open={windowsOpen} onClose={() => setWindowsOpen(false)} />
      <SnapshotsModal open={snapshotsOpen} onClose={() => setSnapshotsOpen(false)} />
      <CommandPaletteModal open={commandOpen} onClose={() => setCommandOpen(false)} />
      <SettingsModal />
      <ContactSheetModal />
      <ExportModal />

      {/* Quick Startup Brand Icon & Capability Intro (separate from pre-loaded Demo Project) */}
      <AppBrandIntro open={brandIntroOpen} onDismiss={() => setBrandIntroOpen(false)} />
    </div>
  );
};

export default App;
