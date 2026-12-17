import type { StarEditProject } from '../src/schema/projectSchema';
import {
  extractTranscriptLines,
  type AiDirectorPlan,
} from '../src/engine/aiEditingSkills';
import {
  AiProviderError,
  assertSafeResolvedEndpoint,
  resolveProviderEndpoint,
  type AiProviderRequestConfig,
} from './aiProviderProxy';

export class AiDirectorError extends Error {
  code: string;
  httpStatus: number;

  constructor(code: string, message: string, httpStatus = 500) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export async function generateAiDirectorPlan(
  project: StarEditProject,
  instruction: string,
  provider?: AiProviderRequestConfig,
): Promise<{ plan: AiDirectorPlan; model: string }> {
  const apiKey = provider?.apiKey?.trim();
  if (!apiKey) {
    throw new AiDirectorError(
      'MISSING_API_KEY',
      'AI Provider URL and API Key are required. Open Settings → AI Providers to configure your endpoint, or use the instant local Pro Skills.',
      400,
    );
  }

  let endpoint: URL;
  try {
    endpoint = resolveProviderEndpoint(provider ?? {}, '/chat/completions');
    await assertSafeResolvedEndpoint(endpoint);
  } catch (err) {
    if (err instanceof AiProviderError) {
      throw new AiDirectorError(err.code, err.message, err.httpStatus);
    }
    throw err;
  }

  const transcript = extractTranscriptLines(project).map((l) => ({
    clipId: l.clipId,
    speaker: l.speaker,
    startSec: l.startSec,
    text: l.text,
  }));

  const titleClip = project.tracks
    .flatMap((t) => t.clips)
    .find((c) => c.kind === 'template' && c.templateId === 'kinetic_headline_slam');

  const compactContext = {
    title: project.project.title,
    resolution: `${project.project.width}x${project.project.height}`,
    fps: project.project.fps,
    durationSec: project.project.durationSec,
    bpm: project.project.bpm,
    openingTitleProps: titleClip?.props ?? null,
    markers: (project.project.markers ?? []).map((m) => ({
      timeSec: m.timeSec,
      label: m.label,
    })),
    transcript,
  };

  const model = provider?.model?.trim() || 'gpt-4o-mini';
  const systemPrompt =
    'You are StarEdit AI Director, a senior post-production editor and colorist. Return ONLY a valid JSON object matching this schema: { "summary": string, "reframeAspect"?: "16:9"|"9:16"|"1:1"|"21:9", "gradePreset"?: "jade_cinema"|"teal_amber"|"obsidian_noir"|"daylight_porcelain"|"anamorphic_gold", "audioProfile"?: "streaming_broadcast"|"podcast_voice"|"social_punch", "bpm"?: number, "syncTransitionsToBeat"?: boolean, "healGaps"?: boolean, "headlineUpdate"?: { "eyebrow"?: string, "line1"?: string, "line2"?: string, "subtitle"?: string }, "addMarkers"?: [{ "timeSec": number, "label": string, "color"?: string }], "transcriptUpdates"?: [{ "clipId": string, "text": string }] }. Only include fields relevant to the request.';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Current StarEdit project context:\n${JSON.stringify(compactContext, null, 2)}\n\nEditor instruction:\n"${instruction.trim()}"`,
          },
        ],
      }),
    });

    if (!resp.ok) {
      const errText = (await resp.text().catch(() => '')).slice(0, 240);
      throw new AiDirectorError(
        resp.status === 401 || resp.status === 403 ? 'AUTH_FAILED' : 'UPSTREAM_ERROR',
        `AI Director provider returned ${resp.status}${errText ? `: ${errText}` : ''}`,
        resp.status === 401 || resp.status === 403 ? 401 : 502,
      );
    }

    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = (json.choices?.[0]?.message?.content ?? '').trim();
    if (!rawText) {
      throw new AiDirectorError('EMPTY_RESPONSE', 'AI Director provider returned an empty plan.', 502);
    }

    const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleanedJson) as AiDirectorPlan;
    if (!parsed || typeof parsed.summary !== 'string') {
      throw new AiDirectorError('INVALID_PLAN', 'AI Director response did not match edit plan JSON.', 502);
    }
    return { plan: parsed, model };
  } catch (err) {
    if (err instanceof AiDirectorError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiDirectorError('TIMEOUT', 'AI Director request timed out after 30s.', 504);
    }
    const msg = err instanceof Error ? err.message : 'AI Director request failed.';
    throw new AiDirectorError('UPSTREAM_ERROR', msg, 502);
  } finally {
    clearTimeout(timeout);
  }
}
