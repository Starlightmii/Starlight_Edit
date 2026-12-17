import type { Clip } from '../schema/projectSchema';

export interface SrtEntry {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

/**
 * Parses an SRT timestamp (`HH:MM:SS,mmm` or `HH:MM:SS.mmm`) into seconds.
 */
export function parseSrtTimestamp(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  const seconds = Number(m[3]);
  const msStr = m[4].padEnd(3, '0');
  const ms = Number(msStr);
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds + ms / 1000;
}

/**
 * Parses standard SubRip (.srt) subtitle text into timed entries.
 * Ignores malformed blocks gracefully and enforces `endSec > startSec`.
 */
export function parseSrt(srtText: string): SrtEntry[] {
  const normalized = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const entries: SrtEntry[] = [];

  for (let b = 0; b < blocks.length; b++) {
    const lines = blocks[b]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    // Optional sequence number on line 0
    let tsLineIdx = 0;
    let index = entries.length + 1;
    if (/^\d+$/.test(lines[0])) {
      index = Number(lines[0]);
      tsLineIdx = 1;
    }

    const tsLine = lines[tsLineIdx];
    if (!tsLine || !tsLine.includes('-->')) continue;

    const parts = tsLine.split('-->');
    if (parts.length < 2) continue;

    const startSec = parseSrtTimestamp(parts[0]);
    // Strip optional WebVTT-style positioning suffix after end timestamp
    const endToken = parts[1].trim().split(/\s+/)[0] ?? '';
    const endSec = parseSrtTimestamp(endToken);

    if (startSec === null || endSec === null || endSec <= startSec) continue;

    const captionLines = lines.slice(tsLineIdx + 1);
    if (captionLines.length === 0) continue;

    // Strip simple HTML italic/bold tags for safe canvas rendering
    const cleanText = captionLines
      .join(' ')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) continue;

    entries.push({
      index,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      text: cleanText,
    });
  }

  return entries.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Formats seconds back into an SRT timestamp (`HH:MM:SS,mmm`).
 */
export function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Generates a realistic, studio-timed SRT script spanning `durationSec`
 * so creators can 1-click populate CapCut-style kinetic captions.
 */
export function generateDemoSrt(durationSec: number): string {
  const phrases = [
    'Welcome to StarEdit Studio GPU Engine',
    'Declarative timelines built for live speed',
    'Real-time 3D LUTs and WGSL compute shaders',
    'Instant MCP control from any coding terminal',
    'Zero-gap precision from edit to master MP4',
  ];
  const safeDuration = Math.max(4, durationSec);
  const slot = safeDuration / phrases.length;

  return phrases
    .map((phrase, idx) => {
      const start = idx * slot + 0.15;
      const end = Math.min(safeDuration, (idx + 1) * slot - 0.12);
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(Math.max(start + 0.5, end))}\n${phrase}`;
    })
    .join('\n\n');
}

/**
 * Converts parsed SRT entries into declarative `capcut_captions` Clip objects
 * ready to insert onto a visual overlay track.
 */
export function buildCaptionClipsFromSrt(
  entries: SrtEntry[],
  accentColor = '#38bdf8',
  idPrefix = 'cap'
): Clip[] {
  return entries.map((entry, idx) => {
    const words = entry.text.split(/\s+/).filter(Boolean);
    const highlightIdx = Math.min(words.length - 1, Math.floor(words.length / 2));
    return {
      id: `${idPrefix}_${idx + 1}_${Math.round(entry.startSec * 100)}`,
      name: entry.text.slice(0, 26),
      kind: 'template',
      startSec: entry.startSec,
      durationSec: Math.max(0.25, Number((entry.endSec - entry.startSec).toFixed(3))),
      templateId: 'capcut_captions',
      props: {
        captionText: entry.text,
        highlightWord: words[highlightIdx] ?? '',
        accentColor,
        fontSize: 54,
        positionY: 0.82,
      },
      transform: {
        x: 0,
        y: 0,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
      },
      speed: 1,
      reversed: false,
      blendMode: 'normal',
      keyframes: {},
      effects: [],
    };
  });
}
