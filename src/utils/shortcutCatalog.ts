export type ShortcutCategory =
  | 'Transport'
  | 'Timeline'
  | 'Monitor & QA'
  | 'Markers & Range'
  | 'Workspace & Panels';

export interface ShortcutEntry {
  id: string;
  category: ShortcutCategory;
  keys: string[];
  keyJoin?: '+' | '/';
  action: string;
  detail?: string;
  actionId?:
    | 'toggle-safe-zones'
    | 'cycle-exposure-assist'
    | 'toggle-scopes'
    | 'open-contact-sheet'
    | 'open-command-palette'
    | 'open-settings'
    | 'jump-prev-marker'
    | 'jump-next-marker'
    | 'play-in-out'
    | 'toggle-loop'
    | 'clear-work-area';
}

export const SHORTCUT_CATEGORIES: Array<'All' | ShortcutCategory> = [
  'All',
  'Transport',
  'Timeline',
  'Monitor & QA',
  'Markers & Range',
  'Workspace & Panels',
];

export const STUDIO_SHORTCUT_CATALOG: ShortcutEntry[] = [
  // Transport
  { id: 'play-pause', category: 'Transport', keys: ['Space'], action: 'Play / Pause playback' },
  {
    id: 'play-in-out',
    category: 'Transport',
    keys: ['Shift', 'Space'],
    action: 'Play Work Area In-to-Out (or Sequence Start)',
    actionId: 'play-in-out',
  },
  {
    id: 'toggle-loop',
    category: 'Transport',
    keys: ['Alt', 'L'],
    action: 'Toggle Sequence / Work Area Loop Playback',
    actionId: 'toggle-loop',
  },
  { id: 'shuttle-fwd', category: 'Transport', keys: ['L'], action: 'Shuttle Forward (1× → 2× → 4×)' },
  { id: 'shuttle-stop', category: 'Transport', keys: ['K'], action: 'Pause / Stop Shuttle' },
  { id: 'shuttle-rev', category: 'Transport', keys: ['J'], action: 'Shuttle Reverse (-1× → -2× → -4×)' },
  { id: 'step-1f', category: 'Transport', keys: ['←', '→'], keyJoin: '/', action: 'Step ±1 Frame' },
  { id: 'step-10f', category: 'Transport', keys: ['Shift', '←/→'], action: 'Step ±10 Frames' },
  { id: 'adj-edit', category: 'Transport', keys: ['↑', '↓'], keyJoin: '/', action: 'Jump to Previous / Next Edit Point' },
  { id: 'home-end', category: 'Transport', keys: ['Home', 'End'], keyJoin: '/', action: 'Jump to Sequence Start / End' },

  // Timeline
  { id: 'tool-select', category: 'Timeline', keys: ['V'], action: 'Selection Tool (Move, Trim, Marquee Box)' },
  { id: 'tool-ripple', category: 'Timeline', keys: ['B'], action: 'Ripple Edit Tool (Trim & Shift Downstream)' },
  { id: 'tool-stretch', category: 'Timeline', keys: ['R'], action: 'Rate Stretch Tool (Scale Speed by Edge)' },
  { id: 'tool-razor', category: 'Timeline', keys: ['C'], action: 'Razor Blade (Shift+Click Cuts All Tracks)' },
  { id: 'ripple-trim', category: 'Timeline', keys: ['Q', 'W'], keyJoin: '/', action: 'Ripple Trim Clip Head / Tail to Playhead' },
  { id: 'split-clip', category: 'Timeline', keys: ['S'], action: 'Split Selected Clip at Playhead' },
  { id: 'split-all', category: 'Timeline', keys: ['Shift', 'S'], action: 'Split All Unlocked Tracks at Playhead' },
  { id: 'toggle-disable', category: 'Timeline', keys: ['D'], action: 'Enable / Disable (Bypass) Selected Clip(s)' },
  { id: 'nudge-clip', category: 'Timeline', keys: ['Alt', '←/→'], action: 'Nudge Selected Clip(s) ±1f (Shift: ±5f)' },
  { id: 'copy-clip', category: 'Timeline', keys: ['⌘/Ctrl', 'C'], action: 'Copy Selected Clip' },
  { id: 'paste-clip', category: 'Timeline', keys: ['⌘/Ctrl', 'V'], action: 'Paste Clip at Playhead' },
  { id: 'dup-clip', category: 'Timeline', keys: ['⌘/Ctrl', 'D'], action: 'Duplicate Selected Clip' },
  { id: 'delete-clip', category: 'Timeline', keys: ['Delete'], action: 'Delete Selected Clip(s) (Shift: Ripple Delete)' },
  { id: 'select-all', category: 'Timeline', keys: ['⌘/Ctrl', 'A'], action: 'Select All Unlocked Clips' },
  { id: 'zoom-fit', category: 'Timeline', keys: ['Shift', 'Z'], action: 'Zoom Timeline to Fit Full Sequence' },

  // Monitor & QA
  {
    id: 'safe-zones',
    category: 'Monitor & QA',
    keys: ['G'],
    action: 'Toggle Monitor Safe Zone Guides',
    detail: 'Shows 16:9 / 9:16 title & action safe overlays',
    actionId: 'toggle-safe-zones',
  },
  {
    id: 'exposure-assist',
    category: 'Monitor & QA',
    keys: ['Shift', 'E'],
    action: 'Cycle Monitor Exposure Assist (Off → Zebra → False Color)',
    detail: 'Rec.709 90+ IRE clipping stripes & 7-band colorist heatmap',
    actionId: 'cycle-exposure-assist',
  },
  {
    id: 'toggle-scopes',
    category: 'Monitor & QA',
    keys: ['Shift', 'G'],
    action: 'Toggle Broadcast Video Scopes HUD',
    detail: 'Waveform, RGB Parade, Vectorscope, Histogram & Peak IRE',
    actionId: 'toggle-scopes',
  },
  {
    id: 'contact-sheet',
    category: 'Monitor & QA',
    keys: ['Shift', 'C'],
    action: 'Render 3×3 Visual QA Contact Sheet',
    detail: 'Multi-frame slate with IRE exposure telemetry & seek cards',
    actionId: 'open-contact-sheet',
  },
  {
    id: 'monitor-dblclick',
    category: 'Monitor & QA',
    keys: ['Double-Click'],
    action: 'Play / Pause from Cinema Monitor Canvas',
  },
  {
    id: 'monitor-alt-drag',
    category: 'Monitor & QA',
    keys: ['Alt', 'Drag'],
    action: 'Bypass Center Snap Guides on Monitor Transform',
  },

  // Markers & Range
  { id: 'work-in', category: 'Markers & Range', keys: ['I'], action: 'Set Work Area In Point at Playhead' },
  { id: 'work-out', category: 'Markers & Range', keys: ['O'], action: 'Set Work Area Out Point at Playhead' },
  {
    id: 'clear-work-area',
    category: 'Markers & Range',
    keys: ['Alt', 'X'],
    action: 'Clear Active Work Area Range',
    actionId: 'clear-work-area',
  },
  { id: 'add-marker', category: 'Markers & Range', keys: ['M'], action: 'Add Chapter Marker at Playhead' },
  {
    id: 'prev-marker',
    category: 'Markers & Range',
    keys: ['['],
    action: 'Jump to Previous Chapter Marker',
    actionId: 'jump-prev-marker',
  },
  {
    id: 'next-marker',
    category: 'Markers & Range',
    keys: [']'],
    action: 'Jump to Next Chapter Marker',
    actionId: 'jump-next-marker',
  },
  { id: 'multi-select', category: 'Markers & Range', keys: ['Shift', 'Click'], action: 'Add / Remove Clip from Multi-Selection' },

  // Workspace & Panels
  { id: 'undo', category: 'Workspace & Panels', keys: ['⌘/Ctrl', 'Z'], action: 'Undo Edit' },
  { id: 'redo', category: 'Workspace & Panels', keys: ['⌘/Ctrl', 'Shift', 'Z'], action: 'Redo Edit' },
  {
    id: 'cmd-palette',
    category: 'Workspace & Panels',
    keys: ['⌘/Ctrl', 'K'],
    action: 'Open Command & MCP Palette',
    actionId: 'open-command-palette',
  },
  { id: 'find-clip', category: 'Workspace & Panels', keys: ['⌘/Ctrl', 'F'], action: 'Find & Jump to Clip on Timeline' },
  { id: 'toggle-term', category: 'Workspace & Panels', keys: ['⌘/Ctrl', '`'], action: 'Toggle Global Shell Terminal' },
  {
    id: 'open-settings',
    category: 'Workspace & Panels',
    keys: ['⌘/Ctrl', ','],
    action: 'Open Studio Preferences & Themes',
    actionId: 'open-settings',
  },
  { id: 'open-shortcuts', category: 'Workspace & Panels', keys: ['?'], action: 'Show Keyboard Shortcuts Studio' },
];

export function filterShortcutCatalog(
  entries: ShortcutEntry[],
  query: string,
  category: 'All' | ShortcutCategory = 'All',
): ShortcutEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (category !== 'All' && entry.category !== category) return false;
    if (!q) return true;
    const keyText = entry.keys.join(' ').toLowerCase();
    const compactKey = entry.keys.join('+').toLowerCase();
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q) ||
      keyText.includes(q) ||
      compactKey.includes(q) ||
      (entry.detail?.toLowerCase().includes(q) ?? false)
    );
  });
}

export function groupShortcutsByCategory(
  entries: ShortcutEntry[],
): Array<{ category: ShortcutCategory; items: ShortcutEntry[] }> {
  const order: ShortcutCategory[] = [
    'Transport',
    'Timeline',
    'Monitor & QA',
    'Markers & Range',
    'Workspace & Panels',
  ];
  const map = new Map<ShortcutCategory, ShortcutEntry[]>();
  for (const cat of order) map.set(cat, []);
  for (const entry of entries) {
    const bucket = map.get(entry.category);
    if (bucket) bucket.push(entry);
  }
  return order
    .map((category) => ({ category, items: map.get(category) ?? [] }))
    .filter((group) => group.items.length > 0);
}

export function findAdjacentMarkerTimeSec(
  markers: Array<{ timeSec: number }>,
  currentTimeSec: number,
  direction: 'prev' | 'next',
  epsilonSec = 0.08,
): number | null {
  if (!markers || markers.length === 0) return null;
  const sorted = [...markers]
    .map((m) => m.timeSec)
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);
  if (sorted.length === 0) return null;

  if (direction === 'prev') {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i] < currentTimeSec - epsilonSec) {
        return sorted[i];
      }
    }
    return sorted[0];
  }

  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] > currentTimeSec + epsilonSec) {
      return sorted[i];
    }
  }
  return sorted[sorted.length - 1];
}

export function formatShortcutCheatsheetText(entries: ShortcutEntry[]): string {
  const groups = groupShortcutsByCategory(entries);
  return groups
    .map((g) => {
      const lines = g.items.map(
        (item) => `  ${item.keys.join(` ${item.keyJoin ?? '+'} `)}  —  ${item.action}`,
      );
      return `${g.category}\n${lines.join('\n')}`;
    })
    .join('\n\n');
}
