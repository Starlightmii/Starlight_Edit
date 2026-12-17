import {
  dispatchMcpTool,
  type McpToolDispatchResult,
  type ProjectHistoryStore,
} from '../src/mcp/mcpTools';
import { SHADER_PRESETS } from '../src/engine/shaders';
import { MOTION_TEMPLATES } from '../src/engine/templates';
import { TRANSITION_PRESETS } from '../src/engine/transitions';
import { SCENE3D_PRESETS } from '../src/engine/scene3d';
import {
  AiProviderError,
  assertSafeResolvedEndpoint,
  resolveProviderEndpoint,
  type AiProviderRequestConfig,
} from './aiProviderProxy';

export type CliProfile = 'claude' | 'opencode' | 'gemini' | 'codex' | 'shell';

export interface AgentToolTrace {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  mutated: boolean;
  summary: string;
}

export interface AgentPromptResult {
  ok: boolean;
  cliProfile: CliProfile;
  reply: string;
  toolCalls: AgentToolTrace[];
  mutated: boolean;
  uiAction?: McpToolDispatchResult['uiAction'];
  error?: string;
}

interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, { type: string; description: string }>;
      required?: string[];
    };
  };
}

const AGENT_TOOLS: OpenAiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'project_get_summary',
      description: 'Return current project metadata, track/clip counts, FPS, BPM, and validation status.',
      parameters: {
        type: 'object',
        properties: {
          verbose: { type: 'boolean', description: 'Include full summary.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'project_update_settings',
      description: 'Update project title, dimensions (width/height), fps (24/30/60/120), durationSec, or bpm.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Project display title' },
          width: { type: 'number', description: 'Width in pixels (e.g. 1920 or 1080)' },
          height: { type: 'number', description: 'Height in pixels (e.g. 1080 or 1920)' },
          fps: { type: 'number', description: 'Frame rate: 24, 30, 60, or 120' },
          durationSec: { type: 'number', description: 'Total duration in seconds' },
          bpm: { type: 'number', description: 'Project tempo in BPM (40-240)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'project_undo',
      description: 'Undo the last transactional project mutation.',
      parameters: {
        type: 'object',
        properties: {
          confirm: { type: 'boolean', description: 'Set true to undo.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'project_redo',
      description: 'Redo the last undone project mutation.',
      parameters: {
        type: 'object',
        properties: {
          confirm: { type: 'boolean', description: 'Set true to redo.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'timeline_validate',
      description: 'Validate zero-gap seams, overlaps, and bounds; optionally auto-fix gaps.',
      parameters: {
        type: 'object',
        properties: {
          autoFixGaps: { type: 'boolean', description: 'Automatically snap-close primary track gaps.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clip_add',
      description:
        'Add a new shader, template, scene3d, or audio clip onto a track. Pass clipJson as a JSON string representing the clip object ({id, name, kind, startSec, durationSec, preset/templateId/scene3dPreset, props, uniforms}).',
      parameters: {
        type: 'object',
        properties: {
          trackId: {
            type: 'string',
            description: 'Target track ID (track_bg, track_3d, track_mograph, track_sfx, track_bgm, track_vo).',
          },
          clipJson: {
            type: 'string',
            description: 'Valid JSON string for the clip object.',
          },
        },
        required: ['trackId', 'clipJson'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clip_update',
      description:
        'Patch an existing clip by clipId. Pass patchJson as a JSON string with fields to update (name, startSec, durationSec, preset, templateId, props, uniforms, transform, gainDb).',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Existing clip ID to update.' },
          patchJson: { type: 'string', description: 'JSON string with patch properties.' },
        },
        required: ['clipId', 'patchJson'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clip_delete',
      description: 'Delete a clip from the timeline by clipId.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Clip ID to delete.' },
        },
        required: ['clipId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clip_split',
      description: 'Split a clip into two contiguous clips at splitTimeSec.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Clip ID to split.' },
          splitTimeSec: { type: 'number', description: 'Exact timestamp in seconds to split at.' },
        },
        required: ['clipId', 'splitTimeSec'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'transition_set',
      description: 'Attach or update a centered cross-scene bridge transition on a shader clip cut seam.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Shader clip ID.' },
          type: {
            type: 'string',
            description:
              'Transition ID: liquid_prism_sweep, neural_warp_tunnel, aurora_eclipse_bloom, crt_glitch_degauss, crt_beam_to_prism, starlight_supernova_iris, whip_pan_blur.',
          },
          durationSec: { type: 'number', description: 'Duration in seconds (0.2 to 2.0).' },
        },
        required: ['clipId', 'type', 'durationSec'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'keyframe_set',
      description: 'Set a seconds-based keyframe with easing or spring physics on a clip property.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Clip ID.' },
          property: {
            type: 'string',
            description: 'Property path: transform.scale, transform.opacity, transform.x, transform.y, transform.rotationDeg.',
          },
          timeSec: { type: 'number', description: 'Local time in seconds within clip.' },
          value: { type: 'number', description: 'Target numeric value.' },
          easing: {
            type: 'string',
            description: 'linear, expo_out, cubic_in_out, spring(240, 18), or spring(150, 14).',
          },
        },
        required: ['clipId', 'property', 'timeSec', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'effect_add',
      description: 'Add a post-FX node to a visual clip.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'Clip ID.' },
          effectType: {
            type: 'string',
            description: 'optical_bloom, chromatic_glitch, crt_phosphor, film_grain, dual_kawase_blur, bayer_dither.',
          },
          intensity: { type: 'number', description: 'Effect intensity (0.1 to 2.0).' },
        },
        required: ['clipId', 'effectType'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'color_grade_set',
      description: 'Update master DaVinci color grade parameters and optional 3D LUT.',
      parameters: {
        type: 'object',
        properties: {
          exposure: { type: 'number', description: 'Exposure EV (-1.5 to 1.5).' },
          contrast: { type: 'number', description: 'Contrast (0.6 to 1.6).' },
          saturation: { type: 'number', description: 'Saturation (0.0 to 1.9).' },
          vignette: { type: 'number', description: 'Vignette amount (0.0 to 0.85).' },
          lutAssetId: { type: 'string', description: 'cinematic_lut or empty string to clear.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'audio_generate_sfx',
      description: 'Synthesize a procedural SFX clip (whoosh, sub_drop, ui_tick, glitch_riser) onto the SFX track.',
      parameters: {
        type: 'object',
        properties: {
          preset: { type: 'string', description: 'whoosh, sub_drop, ui_tick, or glitch_riser.' },
          startSec: { type: 'number', description: 'Start timestamp in seconds.' },
          durationSec: { type: 'number', description: 'Duration in seconds (0.3 to 2.0).' },
          gainDb: { type: 'number', description: 'Gain in dB (-24 to 6).' },
        },
        required: ['preset', 'startSec'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_contact_sheet',
      description: 'Open and render a visual QA contact sheet grid across the project timeline.',
      parameters: {
        type: 'object',
        properties: {
          cols: { type: 'number', description: 'Columns (2 to 4).' },
          rows: { type: 'number', description: 'Rows (2 to 3).' },
        },
      },
    },
  },
];

function buildStudioContextPrompt(store: ProjectHistoryStore, cliProfile: CliProfile): string {
  const p = store.project;
  const trackSummary = p.tracks
    .map((t) => {
      const clips = t.clips
        .map(
          (c) =>
            `${c.id}[${c.kind}${c.preset ? `:${c.preset}` : ''}${c.templateId ? `:${c.templateId}` : ''}${c.scene3dPreset ? `:${c.scene3dPreset}` : ''} ${c.startSec}s-${(c.startSec + c.durationSec).toFixed(1)}s]`,
        )
        .join(', ');
      return `  - ${t.id} (${t.kind}): ${clips || '(empty)'}`;
    })
    .join('\n');

  return `You are an expert AI video director running inside the integrated StarEdit Studio v2.0 CLI Terminal (${cliProfile} session), auto-connected live to the StarEdit MCP server.
You directly edit the live .staredit.json project by calling the registered StarEdit MCP tools.

Current Live Project:
- Title: "${p.project.title}" (${p.project.width}x${p.project.height} @ ${p.project.fps}fps, ${p.project.durationSec}s, ${p.project.bpm} BPM)
- Tracks & Clips:
${trackSummary}

Available Presets:
- Shaders: ${SHADER_PRESETS.map((s) => s.id).join(', ')}
- Motion Templates: ${MOTION_TEMPLATES.map((t) => t.id).join(', ')}
- 3D Stage Presets: ${SCENE3D_PRESETS.map((o) => o.id).join(', ')}
- Bridge Transitions: ${TRANSITION_PRESETS.map((tr) => tr.id).join(', ')}
- Procedural SFX: whoosh, sub_drop, ui_tick, glitch_riser
- 3D LUT Assets: cinematic_lut

Rules:
1. Always execute real tool calls to satisfy edit/create requests—never just describe changes without calling tools.
2. When modifying existing titles/scenes, patch the exact clipId (e.g. hero_title has props: eyebrow, line1, line2, slamAtSec, accentColor).
3. When building new scenes or clips, pick unique clean lowercase snake_case clip IDs and finish with timeline_validate(autoFixGaps: true) if you modified primary backdrop clips.
4. Keep your final terminal reply crisp, concise (2-4 short lines), and developer-friendly.`;
}

function normalizeToolCallArgs(
  toolName: string,
  rawArgs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const args = rawArgs ?? {};
  if (toolName === 'clip_add' && typeof args.clipJson === 'string') {
    try {
      return { trackId: args.trackId, clip: JSON.parse(args.clipJson) };
    } catch {
      return { trackId: args.trackId, clip: {} };
    }
  }
  if (toolName === 'clip_update' && typeof args.patchJson === 'string') {
    try {
      return { clipId: args.clipId, patch: JSON.parse(args.patchJson) };
    } catch {
      return { clipId: args.clipId, patch: {} };
    }
  }
  if (toolName === 'effect_add' && typeof args.effectType === 'string') {
    return {
      clipId: args.clipId,
      effect: {
        type: args.effectType,
        intensity: typeof args.intensity === 'number' ? args.intensity : 0.6,
        enabled: true,
      },
    };
  }
  if (toolName === 'color_grade_set' && args.lutAssetId === '') {
    return { ...args, lutAssetId: null };
  }
  return args;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

export async function runLiveAgentPrompt(
  store: ProjectHistoryStore,
  prompt: string,
  cliProfile: CliProfile,
  onToolExecuted?: (result: McpToolDispatchResult) => void,
  provider?: AiProviderRequestConfig,
): Promise<AgentPromptResult> {
  const apiKey = provider?.apiKey?.trim();
  if (!apiKey) {
    return {
      ok: false,
      cliProfile,
      reply: '',
      toolCalls: [],
      mutated: false,
      error:
        'Configure your AI provider URL and API key in Settings → AI Providers, or run direct MCP commands like `mcp tools` and `mcp call <tool> <json>`.',
    };
  }

  let endpoint: URL;
  try {
    endpoint = resolveProviderEndpoint(provider ?? {}, '/chat/completions');
    await assertSafeResolvedEndpoint(endpoint);
  } catch (err) {
    return {
      ok: false,
      cliProfile,
      reply: '',
      toolCalls: [],
      mutated: false,
      error:
        err instanceof AiProviderError
          ? err.message
          : 'Configure a valid public AI provider URL in Settings → AI Providers.',
    };
  }

  const model = provider?.model?.trim() || 'gpt-4o-mini';
  const messages: ChatMessage[] = [
    { role: 'system', content: buildStudioContextPrompt(store, cliProfile) },
    { role: 'user', content: prompt },
  ];
  const toolCalls: AgentToolTrace[] = [];
  let anyMutated = false;
  let lastUiAction: McpToolDispatchResult['uiAction'] | undefined;

  for (let step = 0; step < 6; step++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    let resp: Response;
    try {
      resp = await fetch(endpoint.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          tools: AGENT_TOOLS,
          tool_choice: 'auto',
          temperature: 0.2,
        }),
      });
    } catch (err) {
      return {
        ok: false,
        cliProfile,
        reply: '',
        toolCalls,
        mutated: anyMutated,
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'AI provider request timed out.'
            : err instanceof Error
              ? err.message
              : 'Unable to reach AI provider.',
      };
    } finally {
      clearTimeout(timeout);
    }

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        ok: false,
        cliProfile,
        reply: '',
        toolCalls,
        mutated: anyMutated,
        error: `AI provider returned HTTP ${resp.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`,
      };
    }

    const json = (await resp.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            type: 'function';
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    const assistantMsg = json.choices?.[0]?.message;
    const calls = assistantMsg?.tool_calls;

    if (!calls || calls.length === 0) {
      return {
        ok: true,
        cliProfile,
        reply: (assistantMsg?.content ?? 'Completed studio edits via live MCP.').trim(),
        toolCalls,
        mutated: anyMutated,
        uiAction: lastUiAction,
      };
    }

    messages.push({
      role: 'assistant',
      content: assistantMsg?.content ?? null,
      tool_calls: calls,
    });

    for (const call of calls) {
      const toolName = call.function?.name ?? '';
      let parsedRawArgs: Record<string, unknown> = {};
      try {
        parsedRawArgs = call.function?.arguments
          ? (JSON.parse(call.function.arguments) as Record<string, unknown>)
          : {};
      } catch {
        parsedRawArgs = {};
      }
      const mappedArgs = normalizeToolCallArgs(toolName, parsedRawArgs);
      const res = dispatchMcpTool(store, toolName, mappedArgs);
      if (res.mutated) anyMutated = true;
      if (res.uiAction) lastUiAction = res.uiAction;

      toolCalls.push({
        tool: toolName,
        args: mappedArgs,
        ok: res.ok,
        mutated: res.mutated,
        summary: res.summary,
      });

      onToolExecuted?.(res);

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify({
          ok: res.ok,
          summary: res.summary,
          data: res.data,
        }),
      });
    }
  }

  return {
    ok: true,
    cliProfile,
    reply: `Executed ${toolCalls.length} live MCP tool call(s) on the active project.`,
    toolCalls,
    mutated: anyMutated,
    uiAction: lastUiAction,
  };
}
