import { create } from 'zustand';
import { isLocalServerOrigin } from '../utils/runtimeEnv';

export type DockablePanelId = 'library' | 'preview' | 'inspector' | 'timeline' | 'terminal';

export interface DetachedWindowState {
  detached: boolean;
  minimized: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface ProjectListItem {
  id: string;
  title: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  trackCount: number;
  activeWindows: number;
  updatedAt: string;
}

export const PANEL_META: Record<
  DockablePanelId,
  { title: string; minWidth: number; minHeight: number; defaultRect: { x: number; y: number; width: number; height: number } }
> = {
  library: {
    title: 'Asset & Shader Library',
    minWidth: 280,
    minHeight: 300,
    defaultRect: { x: 40, y: 74, width: 320, height: 520 },
  },
  preview: {
    title: 'Cinema Monitor',
    minWidth: 420,
    minHeight: 280,
    defaultRect: { x: 260, y: 80, width: 760, height: 470 },
  },
  inspector: {
    title: 'Clip & Color Inspector',
    minWidth: 292,
    minHeight: 340,
    defaultRect: { x: 1052, y: 74, width: 348, height: 560 },
  },
  timeline: {
    title: 'Multi-Track Timeline',
    minWidth: 520,
    minHeight: 210,
    defaultRect: { x: 64, y: 540, width: 820, height: 290 },
  },
  terminal: {
    title: 'Project Terminal',
    minWidth: 380,
    minHeight: 210,
    defaultRect: { x: 820, y: 500, width: 560, height: 320 },
  },
};

const WINDOW_STORAGE_KEY = 'staredit.detached.windows.v1';

export function buildStudioUrl(projectId: string, soloPanel?: DockablePanelId | null): string {
  const params = new URLSearchParams();
  params.set('project', projectId);
  if (soloPanel) {
    params.set('panel', soloPanel);
  }
  return `/?${params.toString()}`;
}

export function parseInitialUrlContext(): {
  projectId: string;
  soloPanel: DockablePanelId | null;
} {
  if (typeof window === 'undefined') {
    return { projectId: 'staredit-intro', soloPanel: null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawProject = (params.get('project') ?? 'staredit-intro')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  const rawPanel = params.get('panel') as DockablePanelId | null;
  const validPanels: DockablePanelId[] = ['library', 'preview', 'inspector', 'timeline', 'terminal'];
  return {
    projectId: rawProject || 'staredit-intro',
    soloPanel: rawPanel && validPanels.includes(rawPanel) ? rawPanel : null,
  };
}

export function clampWindowGeometry(
  panelId: DockablePanelId,
  rect: { x: number; y: number; width: number; height: number },
  viewportW = 1440,
  viewportH = 900,
): { x: number; y: number; width: number; height: number } {
  const meta = PANEL_META[panelId];
  const maxW = Math.max(220, viewportW - 24);
  const maxH = Math.max(180, viewportH - 64);
  const effectiveMinW = Math.min(meta.minWidth, maxW);
  const effectiveMinH = Math.min(meta.minHeight, maxH);
  const width = Math.max(effectiveMinW, Math.min(maxW, Math.round(rect.width)));
  const height = Math.max(effectiveMinH, Math.min(maxH, Math.round(rect.height)));
  const x = Math.max(8, Math.min(Math.max(8, viewportW - width - 8), Math.round(rect.x)));
  const y = Math.max(52, Math.min(Math.max(52, viewportH - height - 12), Math.round(rect.y)));
  return { x, y, width, height };
}

export function createDefaultDetachedMap(): Record<DockablePanelId, DetachedWindowState> {
  return {
    library: { detached: false, minimized: false, ...PANEL_META.library.defaultRect, zIndex: 40 },
    preview: { detached: false, minimized: false, ...PANEL_META.preview.defaultRect, zIndex: 41 },
    inspector: { detached: false, minimized: false, ...PANEL_META.inspector.defaultRect, zIndex: 42 },
    timeline: { detached: false, minimized: false, ...PANEL_META.timeline.defaultRect, zIndex: 43 },
    terminal: { detached: false, minimized: false, ...PANEL_META.terminal.defaultRect, zIndex: 44 },
  };
}

function loadSavedWindows(): Record<DockablePanelId, DetachedWindowState> {
  const defaults = createDefaultDetachedMap();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(WINDOW_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<DockablePanelId, Partial<DetachedWindowState>>>;
    const next = { ...defaults };
    for (const key of Object.keys(defaults) as DockablePanelId[]) {
      if (parsed[key]) {
        const clamped = clampWindowGeometry(
          key,
          {
            x: parsed[key]?.x ?? defaults[key].x,
            y: parsed[key]?.y ?? defaults[key].y,
            width: parsed[key]?.width ?? defaults[key].width,
            height: parsed[key]?.height ?? defaults[key].height,
          },
          window.innerWidth || 1440,
          window.innerHeight || 900,
        );
        next[key] = {
          detached: Boolean(parsed[key]?.detached),
          minimized: Boolean(parsed[key]?.minimized),
          ...clamped,
          zIndex: typeof parsed[key]?.zIndex === 'number' ? parsed[key]!.zIndex! : defaults[key].zIndex,
        };
      }
    }
    return next;
  } catch {
    return defaults;
  }
}

function saveWindows(map: Record<DockablePanelId, DetachedWindowState>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WINDOW_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

const initialUrl = parseInitialUrlContext();
const generatedInstanceId = `win-${Math.random().toString(36).slice(2, 8)}`;

interface WindowManagerState {
  instanceId: string;
  activeProjectId: string;
  soloPanel: DockablePanelId | null;
  activeWindowsOnProject: number;
  projects: ProjectListItem[];
  windows: Record<DockablePanelId, DetachedWindowState>;
  topZIndex: number;

  setActiveWindowsOnProject: (count: number) => void;
  setProjects: (projects: ProjectListItem[]) => void;
  fetchProjects: () => Promise<void>;
  createProject: (title: string, template: 'neurostar' | 'vertical' | 'minimal') => Promise<{ ok: boolean; projectId?: string; error?: string }>;
  switchProjectInCurrentWindow: (projectId: string) => void;

  ejectPanel: (panelId: DockablePanelId) => void;
  dockPanel: (panelId: DockablePanelId) => void;
  dockAllPanels: () => void;
  bringToFront: (panelId: DockablePanelId) => void;
  moveWindow: (panelId: DockablePanelId, x: number, y: number) => void;
  resizeWindow: (panelId: DockablePanelId, width: number, height: number) => void;
  toggleMinimizeWindow: (panelId: DockablePanelId) => void;
}

export const useWindowStore = create<WindowManagerState>((set, get) => ({
  instanceId: generatedInstanceId,
  activeProjectId: initialUrl.projectId,
  soloPanel: initialUrl.soloPanel,
  activeWindowsOnProject: 1,
  projects: [],
  windows: loadSavedWindows(),
  topZIndex: 55,

  setActiveWindowsOnProject: (count) => set({ activeWindowsOnProject: Math.max(1, count) }),
  setProjects: (projects) => set({ projects }),

  fetchProjects: async () => {
    if (!isLocalServerOrigin()) return;
    try {
      const res = await fetch('/api/projects');
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; projects?: ProjectListItem[] };
      if (Array.isArray(data.projects)) {
        set({ projects: data.projects });
      }
    } catch {
      // Ignore network errors
    }
  },

  createProject: async (title, template) => {
    if (!isLocalServerOrigin()) {
      return { ok: false, error: 'Project server unavailable in standalone file:// mode' };
    }
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, template }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        project?: { id: string };
        projects?: ProjectListItem[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.project) {
        return { ok: false, error: data.error ?? 'Failed to create project' };
      }
      if (Array.isArray(data.projects)) {
        set({ projects: data.projects });
      }
      return { ok: true, projectId: data.project.id };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  },

  switchProjectInCurrentWindow: (projectId) => {
    if (typeof window !== 'undefined' && isLocalServerOrigin()) {
      try {
        const url = buildStudioUrl(projectId, get().soloPanel);
        window.history.replaceState({}, '', url);
      } catch {
        // Ignore history restriction
      }
    }
    set({ activeProjectId: projectId });
  },

  ejectPanel: (panelId) => {
    const nextZ = get().topZIndex + 1;
    const cur = get().windows[panelId];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const clamped = clampWindowGeometry(panelId, cur, vw, vh);
    const next = {
      ...get().windows,
      [panelId]: {
        ...cur,
        ...clamped,
        detached: true,
        minimized: false,
        zIndex: nextZ,
      },
    };
    saveWindows(next);
    set({ windows: next, topZIndex: nextZ });
  },

  dockPanel: (panelId) => {
    const next = {
      ...get().windows,
      [panelId]: {
        ...get().windows[panelId],
        detached: false,
        minimized: false,
      },
    };
    saveWindows(next);
    set({ windows: next });
  },

  dockAllPanels: () => {
    const current = get().windows;
    const next = { ...current };
    for (const id of Object.keys(next) as DockablePanelId[]) {
      next[id] = { ...next[id], detached: false, minimized: false };
    }
    saveWindows(next);
    set({ windows: next });
  },

  bringToFront: (panelId) => {
    const nextZ = get().topZIndex + 1;
    const next = {
      ...get().windows,
      [panelId]: {
        ...get().windows[panelId],
        zIndex: nextZ,
      },
    };
    set({ windows: next, topZIndex: nextZ });
  },

  moveWindow: (panelId, x, y) => {
    const cur = get().windows[panelId];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const clamped = clampWindowGeometry(
      panelId,
      { x, y, width: cur.width, height: cur.height },
      vw,
      vh,
    );
    const next = {
      ...get().windows,
      [panelId]: { ...cur, x: clamped.x, y: clamped.y },
    };
    saveWindows(next);
    set({ windows: next });
  },

  resizeWindow: (panelId, width, height) => {
    const cur = get().windows[panelId];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const clamped = clampWindowGeometry(
      panelId,
      { x: cur.x, y: cur.y, width, height },
      vw,
      vh,
    );
    const next = {
      ...get().windows,
      [panelId]: { ...cur, width: clamped.width, height: clamped.height },
    };
    saveWindows(next);
    set({ windows: next });
  },

  toggleMinimizeWindow: (panelId) => {
    const cur = get().windows[panelId];
    const next = {
      ...get().windows,
      [panelId]: { ...cur, minimized: !cur.minimized },
    };
    saveWindows(next);
    set({ windows: next });
  },
}));
