import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { resolveConfinedPath, sanitizeFilename } from './nativeBackend';

export type AiAudioFormat = 'wav' | 'mp3';

export interface AiProviderRequestConfig {
  baseUrl?: string;
  endpointUrl?: string;
  apiKey?: string;
  model?: string;
  voice?: string;
  language?: string;
  format?: AiAudioFormat;
}

export interface SttCaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

export class AiProviderError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export const AI_VOICE_OPTIONS = [
  { id: 'alloy', label: 'Alloy · Neutral Studio' },
  { id: 'nova', label: 'Nova · Crisp Host' },
  { id: 'onyx', label: 'Onyx · Deep Cinema' },
  { id: 'shimmer', label: 'Shimmer · Bright Tech' },
  { id: 'echo', label: 'Echo · Warm Narrator' },
  { id: 'fable', label: 'Fable · Expressive Story' },
] as const;

export function isPrivateOrBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!cleaned) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(cleaned.slice(7));
  }

  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // unique local
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    return false;
  }

  return true;
}

/**
 * Strictly validates an AI provider endpoint URL to block non-HTTP(S) schemes,
 * embedded credentials, loopback/localhost, cloud metadata, and private networks.
 */
export function validateAiEndpointUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new AiProviderError(
      'MISSING_ENDPOINT',
      'AI Provider Base URL or Endpoint URL is required. Open Settings → AI Providers to configure your URL and API key.',
      400,
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AiProviderError(
      'INVALID_URL',
      'Invalid AI provider URL. Enter a full https:// endpoint URL in Settings → AI Providers.',
      400,
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AiProviderError(
      'INVALID_PROTOCOL',
      'Only https:// or http:// AI provider URLs are supported.',
      400,
    );
  }

  if (parsed.username || parsed.password) {
    throw new AiProviderError(
      'INVALID_URL',
      'Provider URL must not include embedded credentials. Use the API Key field instead.',
      400,
    );
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    /^\d+$/.test(host) ||
    /^0x/i.test(host)
  ) {
    throw new AiProviderError(
      'BLOCKED_HOST',
      'Private, loopback, and internal metadata URLs are blocked. Provide a public AI provider endpoint URL.',
      400,
    );
  }

  if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
    throw new AiProviderError(
      'BLOCKED_HOST',
      'Private or loopback IP addresses are blocked. Provide a public AI provider endpoint URL.',
      400,
    );
  }

  return parsed;
}

export async function assertSafeResolvedEndpoint(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new AiProviderError('BLOCKED_HOST', 'Blocked private IP address.', 400);
    }
    return;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new AiProviderError('DNS_FAILED', `Could not resolve AI provider host "${host}".`, 502);
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new AiProviderError(
          'BLOCKED_HOST',
          'Resolved provider address points to a private or loopback network and was blocked.',
          400,
        );
      }
    }
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError('DNS_FAILED', `Unable to reach AI provider host "${host}".`, 502);
  }
}

export function resolveProviderEndpoint(
  config: AiProviderRequestConfig,
  defaultPathSuffix: '/audio/speech' | '/audio/transcriptions' | '/chat/completions' | '/models',
): URL {
  const explicit = config.endpointUrl?.trim();
  if (explicit) {
    return validateAiEndpointUrl(explicit);
  }
  const base = config.baseUrl?.trim();
  if (!base) {
    throw new AiProviderError(
      'MISSING_ENDPOINT',
      'No AI Provider URL configured. Open Settings → AI Providers to enter your Base URL and API key.',
      400,
    );
  }
  const validatedBase = validateAiEndpointUrl(base);
  const cleanBase = validatedBase.toString().replace(/\/+$/, '');
  return validateAiEndpointUrl(`${cleanBase}${defaultPathSuffix}`);
}

export function parseAudioDurationSec(buffer: Buffer, format: AiAudioFormat): number {
  if (format === 'wav' && buffer.length >= 44 && buffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    const sampleRate = buffer.readUInt32LE(24) || 24000;
    const channels = buffer.readUInt16LE(22) || 1;
    const bitsPerSample = buffer.readUInt16LE(34) || 16;
    const bytesPerSec = Math.max(1, sampleRate * channels * (bitsPerSample / 8));
    let offset = 12;
    while (offset + 8 <= buffer.length) {
      const chunkId = buffer.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = buffer.readUInt32LE(offset + 4);
      if (chunkId === 'data' && chunkSize > 0) {
        return Number(Math.max(0.5, chunkSize / bytesPerSec).toFixed(2));
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return Number(Math.max(0.5, (buffer.length - 44) / bytesPerSec).toFixed(2));
  }
  // Approximate MP3 duration at ~128kbps (16,000 bytes/sec)
  return Number(Math.max(1.2, buffer.length / 16000).toFixed(2));
}

export async function saveAiAudioToProject(
  projectsRoot: string,
  projectId: string,
  stemHint: string,
  buffer: Buffer,
  format: AiAudioFormat,
): Promise<{
  assetId: string;
  filename: string;
  publicUrl: string;
  hash: string;
  durationSec: number;
}> {
  const safeProject = sanitizeFilename(projectId);
  const safeStem = sanitizeFilename(stemHint).replace(/\.[^.]+$/, '');
  const ext = format === 'mp3' ? 'mp3' : 'wav';
  const filename = `${safeStem}_${Date.now().toString(36)}.${ext}`;
  const assetsDir = resolveConfinedPath(projectsRoot, safeProject, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });
  const targetPath = resolveConfinedPath(projectsRoot, safeProject, 'assets', filename);
  await fs.writeFile(targetPath, buffer);

  const hash = `sha256:${crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16)}`;
  const assetId = `ai_tts_${safeStem}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const durationSec = parseAudioDurationSec(buffer, format);

  return {
    assetId,
    filename,
    publicUrl: `/api/assets/file/${encodeURIComponent(safeProject)}/${encodeURIComponent(filename)}`,
    hash,
    durationSec,
  };
}

/**
 * Splits plain transcript text into clean, timed subtitle cues when an STT provider
 * returns text without word/segment timestamps.
 */
export function buildTimedCuesFromSttResponse(
  payload: unknown,
  fallbackDurationSec = 8,
): { fullText: string; cues: SttCaptionCue[] } {
  if (payload && typeof payload === 'object') {
    const obj = payload as {
      text?: unknown;
      segments?: Array<{ start?: unknown; end?: unknown; text?: unknown }>;
    };

    if (Array.isArray(obj.segments) && obj.segments.length > 0) {
      const cues: SttCaptionCue[] = [];
      for (const seg of obj.segments) {
        const text = typeof seg.text === 'string' ? seg.text.trim() : '';
        if (!text) continue;
        const startSec = Number(Math.max(0, Number(seg.start ?? 0)).toFixed(2));
        const rawEnd = Number(seg.end ?? startSec + 2.5);
        const endSec = Number(Math.max(startSec + 0.4, rawEnd).toFixed(2));
        cues.push({ startSec, endSec, text });
      }
      if (cues.length > 0) {
        const fullText =
          typeof obj.text === 'string' && obj.text.trim()
            ? obj.text.trim()
            : cues.map((c) => c.text).join(' ');
        return { fullText, cues };
      }
    }

    if (typeof obj.text === 'string' && obj.text.trim()) {
      const fullText = obj.text.trim();
      const chunks = fullText
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parts = chunks.length > 0 ? chunks : [fullText];
      const totalChars = Math.max(1, parts.reduce((acc, s) => acc + s.length, 0));
      const totalDur = Math.max(2, fallbackDurationSec);
      let cursor = 0;
      const cues: SttCaptionCue[] = parts.map((part) => {
        const segDur = Math.max(1.2, Number(((part.length / totalChars) * totalDur).toFixed(2)));
        const startSec = Number(cursor.toFixed(2));
        const endSec = Number((cursor + segDur).toFixed(2));
        cursor = endSec + 0.05;
        return { startSec, endSec, text: part };
      });
      return { fullText, cues };
    }
  }

  throw new AiProviderError(
    'EMPTY_TRANSCRIPT',
    'AI STT provider returned an empty transcript.',
    502,
  );
}

/**
 * Calls the user's configured OpenAI-compatible TTS endpoint via server proxy.
 */
export async function synthesizeAiSpeechBuffer(opts: {
  text: string;
  provider: AiProviderRequestConfig;
  style?: string;
}): Promise<{ buffer: Buffer; format: AiAudioFormat; voice: string; model: string }> {
  const cleanText = opts.text.trim();
  if (!cleanText) {
    throw new AiProviderError('INVALID_INPUT', 'Speech text cannot be empty.', 400);
  }
  const apiKey = opts.provider.apiKey?.trim();
  if (!apiKey) {
    throw new AiProviderError(
      'MISSING_API_KEY',
      'AI API Key is required. Open Settings → AI Providers to enter your URL and API key.',
      400,
    );
  }

  const endpoint = resolveProviderEndpoint(opts.provider, '/audio/speech');
  await assertSafeResolvedEndpoint(endpoint);

  const model = opts.provider.model?.trim() || 'tts-1';
  const voice = opts.provider.voice?.trim() || 'alloy';
  const format: AiAudioFormat = opts.provider.format === 'mp3' ? 'mp3' : 'wav';

  const body: Record<string, unknown> = {
    model,
    input: cleanText,
    voice,
    response_format: format,
  };
  if (opts.style?.trim()) {
    body.instructions = opts.style.trim();
  }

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
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errText = (await resp.text().catch(() => '')).slice(0, 260);
      throw new AiProviderError(
        resp.status === 401 || resp.status === 403 ? 'AUTH_FAILED' : 'UPSTREAM_ERROR',
        `AI TTS provider returned ${resp.status}${errText ? `: ${errText}` : ''}`,
        resp.status === 401 || resp.status === 403 ? 401 : 502,
      );
    }

    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length < 64) {
      throw new AiProviderError('EMPTY_AUDIO', 'AI TTS provider returned empty audio data.', 502);
    }
    return { buffer, format, voice, model };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiProviderError('TIMEOUT', 'AI TTS provider request timed out after 30s.', 504);
    }
    throw new AiProviderError(
      'UPSTREAM_ERROR',
      err instanceof Error ? err.message : 'Unable to reach AI TTS provider.',
      502,
    );
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Calls the user's configured OpenAI-compatible STT endpoint via server proxy.
 */
export async function transcribeAiAudioBuffer(opts: {
  audioBuffer: Buffer;
  filename: string;
  mimeType: string;
  fallbackDurationSec?: number;
  provider: AiProviderRequestConfig;
}): Promise<{ fullText: string; cues: SttCaptionCue[]; model: string }> {
  const apiKey = opts.provider.apiKey?.trim();
  if (!apiKey) {
    throw new AiProviderError(
      'MISSING_API_KEY',
      'AI API Key is required. Open Settings → AI Providers to enter your URL and API key.',
      400,
    );
  }
  if (!opts.audioBuffer || opts.audioBuffer.length < 64) {
    throw new AiProviderError('INVALID_INPUT', 'Audio file is empty or too short to transcribe.', 400);
  }

  const endpoint = resolveProviderEndpoint(opts.provider, '/audio/transcriptions');
  await assertSafeResolvedEndpoint(endpoint);

  const model = opts.provider.model?.trim() || 'whisper-1';
  const form = new FormData();
  const safeName = sanitizeFilename(opts.filename || 'audio.mp3');
  form.append('file', new Blob([new Uint8Array(opts.audioBuffer)], { type: opts.mimeType || 'audio/mpeg' }), safeName);
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  if (opts.provider.language?.trim() && opts.provider.language !== 'auto') {
    form.append('language', opts.provider.language.trim());
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });

    if (!resp.ok) {
      const errText = (await resp.text().catch(() => '')).slice(0, 260);
      throw new AiProviderError(
        resp.status === 401 || resp.status === 403 ? 'AUTH_FAILED' : 'UPSTREAM_ERROR',
        `AI STT provider returned ${resp.status}${errText ? `: ${errText}` : ''}`,
        resp.status === 401 || resp.status === 403 ? 401 : 502,
      );
    }

    const contentType = resp.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await resp.json()
      : { text: await resp.text() };

    const { fullText, cues } = buildTimedCuesFromSttResponse(payload, opts.fallbackDurationSec ?? 8);
    return { fullText, cues, model };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiProviderError('TIMEOUT', 'AI STT provider request timed out after 45s.', 504);
    }
    throw new AiProviderError(
      'UPSTREAM_ERROR',
      err instanceof Error ? err.message : 'Unable to reach AI STT provider.',
      502,
    );
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Tests reachability & auth of the user's configured AI provider URL via GET <baseUrl>/models.
 */
export async function testAiProviderConnection(
  provider: AiProviderRequestConfig,
): Promise<{ ok: boolean; status: number; modelCount?: number; message: string }> {
  const apiKey = provider.apiKey?.trim();
  if (!apiKey) {
    throw new AiProviderError('MISSING_API_KEY', 'Enter your API key first to test the connection.', 400);
  }
  const endpoint = resolveProviderEndpoint({ baseUrl: provider.baseUrl }, '/models');
  await assertSafeResolvedEndpoint(endpoint);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const resp = await fetch(endpoint.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        message: `Provider responded with HTTP ${resp.status}. Verify your Base URL and API key.`,
      };
    }
    const json = (await resp.json().catch(() => null)) as { data?: unknown[] } | null;
    const modelCount = Array.isArray(json?.data) ? json.data.length : undefined;
    return {
      ok: true,
      status: resp.status,
      modelCount,
      message: modelCount
        ? `Connected! Found ${modelCount} models at ${endpoint.host}.`
        : `Connected successfully to ${endpoint.host}.`,
    };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    return {
      ok: false,
      status: 502,
      message: err instanceof Error ? err.message : 'Connection failed.',
    };
  } finally {
    clearTimeout(timeout);
  }
}
