import type { McpLogEntry } from '../store/editorStore';
import type { McpToolCategory, McpToolDefinition } from '../mcp/mcpTools';

export const MCP_CATEGORIES: Array<'All' | McpToolCategory> = [
  'All',
  'Project',
  'Timeline',
  'Video & Clips',
  'Motion, 3D & FX',
  'Color & Assets',
  'Audio & Captions',
  'Macros & QA',
];

export interface McpStudioMacro {
  id: string;
  label: string;
  tool: string;
  primary?: boolean;
  args: Record<string, unknown>;
}

export const MCP_STUDIO_MACROS: McpStudioMacro[] = [
  {
    id: 'three_scene_reel',
    label: '3-Scene Reel',
    tool: 'scene_build_sequence',
    primary: true,
    args: {
      replaceExisting: true,
      lutId: 'builtin_kodak_2383',
      autoCaptions: true,
      scenes: [
        {
          eyebrow: 'SCENE 01 · LOCAL AGENT',
          title: 'LOCAL AGENT.',
          subtitle: 'ZERO-GAP GPU TIMELINE',
          shaderPreset: 'obsidian_void',
          durationSec: 4,
          transitionOut: 'liquid_prism_sweep',
          scene3dPreset: 'orbital_torus',
          sfx: 'sub_drop',
        },
        {
          eyebrow: 'SCENE 02 · AUDIO & SRT',
          title: 'LIVE AUDIO MIX.',
          subtitle: 'EBU R128 + CAPCUT SRT',
          shaderPreset: 'neural_synapse',
          durationSec: 4,
          transitionOut: 'aurora_eclipse_bloom',
          sfx: 'whoosh',
        },
        {
          eyebrow: 'SCENE 03 · 44 MCP TOOLS',
          title: 'SHIP FASTER.',
          subtitle: '44 MCP STUDIO TOOLS',
          shaderPreset: 'aurora_veil',
          durationSec: 4,
          sfx: 'glitch_riser',
        },
      ],
    },
  },
  {
    id: 'auto_captions',
    label: 'Auto Captions',
    tool: 'captions_import_srt',
    args: {
      autoGenerate: true,
      accentColor: '#38BDF8',
    },
  },
  {
    id: 'cinema_lut',
    label: 'Cinema LUT',
    tool: 'color_apply_lut',
    args: {
      lutId: 'builtin_kodak_2383',
    },
  },
  {
    id: 'audio_lufs',
    label: 'Audio -14 LUFS',
    tool: 'audio_mix_set',
    args: {
      targetLufs: -14,
      truePeakDb: -1,
      sidechainEnabled: true,
      duckDb: -9,
    },
  },
  {
    id: 'validate_fix',
    label: 'Validate & Fix',
    tool: 'timeline_validate',
    args: {
      autoFixGaps: true,
    },
  },
  {
    id: 'contact_sheet',
    label: 'Contact Sheet',
    tool: 'render_contact_sheet',
    args: {
      cols: 3,
      rows: 3,
    },
  },
];

export interface McpQuickField {
  key: string;
  kind: 'enum' | 'boolean' | 'number' | 'string';
  required: boolean;
  enumValues?: Array<string | number>;
  defaultValue?: unknown;
}

export function filterMcpTools(
  tools: McpToolDefinition[],
  category: 'All' | McpToolCategory,
  searchQuery: string,
): McpToolDefinition[] {
  const q = searchQuery.trim().toLowerCase();
  return tools.filter((t) => {
    if (category !== 'All' && t.category !== category) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  });
}

export function extractSchemaFields(tool: McpToolDefinition, maxFields = 5): McpQuickField[] {
  const schema = tool.inputSchema as {
    required?: unknown;
    properties?: Record<string, Record<string, unknown>>;
  };
  const props = schema?.properties;
  if (!props || typeof props !== 'object') return [];
  const requiredSet = new Set(
    Array.isArray(schema.required) ? schema.required.map((v) => String(v)) : [],
  );

  const fields: McpQuickField[] = [];
  for (const [key, def] of Object.entries(props)) {
    if (!def || typeof def !== 'object') continue;
    const rawType = typeof def.type === 'string' ? def.type : 'string';
    const rawEnum = Array.isArray(def.enum) ? def.enum : undefined;
    if (rawType === 'object' || rawType === 'array') continue;

    let kind: McpQuickField['kind'] = 'string';
    if (rawEnum && rawEnum.length > 0) {
      kind = 'enum';
    } else if (rawType === 'boolean') {
      kind = 'boolean';
    } else if (rawType === 'number' || rawType === 'integer') {
      kind = 'number';
    }

    fields.push({
      key,
      kind,
      required: requiredSet.has(key),
      enumValues: rawEnum as Array<string | number> | undefined,
      defaultValue: def.default ?? tool.sampleArgs[key],
    });
    if (fields.length >= maxFields) break;
  }
  return fields;
}

export function safeParseArgsObject(rawJson: string): {
  ok: boolean;
  args: Record<string, unknown>;
} {
  const trimmed = rawJson.trim();
  if (!trimmed) return { ok: true, args: {} };
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, args: parsed as Record<string, unknown> };
    }
    return { ok: false, args: {} };
  } catch {
    return { ok: false, args: {} };
  }
}

export function parseAndPatchArgsJson(
  rawJson: string,
  key: string,
  value: unknown,
): string {
  const { ok, args } = safeParseArgsObject(rawJson);
  const next: Record<string, unknown> = ok ? { ...args } : {};
  if (value === undefined || value === '') {
    delete next[key];
  } else {
    next[key] = value;
  }
  return JSON.stringify(next, null, 2);
}

export function buildMcpConnectSnippet(origin: string, projectId: string): {
  mcpUrl: string;
  cliCommand: string;
} {
  const cleanOrigin = origin.replace(/\/+$/, '') || 'http://localhost:3000';
  const mcpUrl = `${cleanOrigin}/mcp?project=${encodeURIComponent(projectId)}`;
  return {
    mcpUrl,
    cliCommand: `claude mcp add staredit --transport http ${mcpUrl}`,
  };
}

export function filterMcpLogs(
  logs: McpLogEntry[],
  mode: 'all' | 'ok' | 'errors',
): McpLogEntry[] {
  if (mode === 'ok') return logs.filter((l) => l.ok);
  if (mode === 'errors') return logs.filter((l) => !l.ok);
  return logs;
}
