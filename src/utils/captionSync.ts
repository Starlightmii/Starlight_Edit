export interface SpokenPhraseSpec {
  text: string;
  startSec: number;
  endSec: number;
}

/**
 * Estimates relative spoken weight of a token so punctuation/dashes don't steal
 * timing slots and multi-syllable technical words hold highlight longer than short articles.
 */
export function estimateWordSpokenWeight(word: string): number {
  const cleaned = word.replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) {
    // Pure punctuation like "—" gets minimal dwell weight so it never stalls karaoke sync
    return 0.15;
  }
  // Approximate vowel-group syllable count blended with character length
  const vowelGroups = cleaned.toLowerCase().match(/[aeiouy]+/g)?.length ?? 1;
  const digitBonus = /\d/.test(cleaned) ? 1.2 : 0;
  const punctuationPause = /[,;:]$/.test(word) ? 0.55 : /[.!?]$/.test(word) ? 0.85 : 0;
  return Math.max(0.65, vowelGroups * 0.7 + cleaned.length * 0.14 + digitBonus + punctuationPause);
}

/**
 * Builds exact per-word start timestamps (seconds from clip start) from measured
 * spoken phrase intervals extracted from real MP3 voiceover waveforms.
 */
export function buildPhraseSyncedWordTimings(phrases: SpokenPhraseSpec[]): {
  text: string;
  wordTimings: number[];
} {
  const allWords: string[] = [];
  const timings: number[] = [];

  for (const phrase of phrases) {
    const words = phrase.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    const span = Math.max(0.05, phrase.endSec - phrase.startSec);
    const weights = words.map((w) => estimateWordSpokenWeight(w));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

    let acc = 0;
    for (let i = 0; i < words.length; i++) {
      const start = phrase.startSec + (acc / totalWeight) * span;
      allWords.push(words[i]);
      timings.push(Number(start.toFixed(3)));
      acc += weights[i];
    }
  }

  return {
    text: allWords.join(' '),
    wordTimings: timings,
  };
}

/**
 * Resolves the active spoken word index for `voice_dialog_subtitle` at `localTimeSec`.
 * Prefers exact `wordTimings` when supplied; otherwise uses syllable/punctuation-weighted
 * distribution instead of naive equal-width word slicing.
 */
export function resolveActiveCaptionWordIndex(
  words: string[],
  localTimeSec: number,
  durationSec: number,
  wordTimings?: unknown,
): number {
  if (words.length <= 1) return 0;
  const t = Math.max(0, localTimeSec);

  if (Array.isArray(wordTimings) && wordTimings.length === words.length) {
    let active = 0;
    for (let i = 0; i < wordTimings.length; i++) {
      const stamp = Number(wordTimings[i]);
      if (Number.isFinite(stamp) && t + 0.04 >= stamp) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }

  // Fallback: weighted spoken distribution across the active speech window (leaving brief tail)
  const effectiveDur = Math.max(0.25, durationSec * 0.94);
  const weights = words.map((w) => estimateWordSpokenWeight(w));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const targetWeight = (Math.min(t, effectiveDur) / effectiveDur) * totalWeight;

  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    acc += weights[i];
    if (targetWeight < acc) return i;
  }
  return words.length - 1;
}

export interface BroadcastCaptionLayout {
  lines: number[][];
  lineWidths: number[];
  fitRatio: number;
}

/**
 * Splits spoken caption words into either 1 crisp line or 2 visually balanced broadcast lines
 * so long voiceover sentences remain large, legible, and free of awkward single-word orphans.
 */
export function layoutBroadcastCaptionLines(
  wordWidths: number[],
  spaceW: number,
  maxLineWidth: number,
): BroadcastCaptionLayout {
  const count = wordWidths.length;
  if (count === 0) {
    return { lines: [], lineWidths: [], fitRatio: 1 };
  }

  const measureRange = (start: number, endExclusive: number): number => {
    let w = 0;
    for (let i = start; i < endExclusive; i++) {
      w += wordWidths[i];
      if (i > start) w += spaceW;
    }
    return w;
  };

  const singleWidth = measureRange(0, count);
  if (singleWidth <= maxLineWidth || count <= 3) {
    const fitRatio = singleWidth > maxLineWidth ? maxLineWidth / Math.max(1, singleWidth) : 1;
    return {
      lines: [Array.from({ length: count }, (_, i) => i)],
      lineWidths: [singleWidth * fitRatio],
      fitRatio,
    };
  }

  // Pick the 2-line split that minimizes width imbalance while avoiding 1-word orphans
  let bestSplit = Math.ceil(count / 2);
  let bestScore = Number.POSITIVE_INFINITY;

  for (let split = 2; split <= count - 2; split++) {
    const w1 = measureRange(0, split);
    const w2 = measureRange(split, count);
    const widest = Math.max(w1, w2);
    const imbalance = Math.abs(w1 - w2);
    const overflowPenalty = widest > maxLineWidth ? (widest - maxLineWidth) * 6 : 0;
    const score = imbalance + overflowPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestSplit = split;
    }
  }

  const rawW1 = measureRange(0, bestSplit);
  const rawW2 = measureRange(bestSplit, count);
  const widest = Math.max(rawW1, rawW2);
  const fitRatio = widest > maxLineWidth ? maxLineWidth / Math.max(1, widest) : 1;

  return {
    lines: [
      Array.from({ length: bestSplit }, (_, i) => i),
      Array.from({ length: count - bestSplit }, (_, i) => bestSplit + i),
    ],
    lineWidths: [rawW1 * fitRatio, rawW2 * fitRatio],
    fitRatio,
  };
}

export interface TimelineChapterMarker {
  id: string;
  timeSec: number;
  label: string;
  color: string;
}

export function resolveActiveMarkerChapter(
  markers: TimelineChapterMarker[],
  currentTimeSec: number,
): { index: number; marker: TimelineChapterMarker | null } {
  if (!markers || markers.length === 0) {
    return { index: -1, marker: null };
  }
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
  let idx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (currentTimeSec + 0.05 >= sorted[i].timeSec) {
      idx = i;
    } else {
      break;
    }
  }
  return { index: idx, marker: sorted[idx] ?? null };
}

export function getStepChapterTarget(
  markers: TimelineChapterMarker[],
  currentTimeSec: number,
  direction: 'prev' | 'next',
): TimelineChapterMarker | null {
  if (!markers || markers.length === 0) return null;
  const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);

  if (direction === 'next') {
    const next = sorted.find((m) => m.timeSec > currentTimeSec + 0.15);
    return next ?? sorted[0];
  }

  // Previous: if more than 0.6s into current chapter, jump to start of current; else jump to prior
  let prev: TimelineChapterMarker | null = null;
  for (const m of sorted) {
    if (m.timeSec < currentTimeSec - 0.6) {
      prev = m;
    } else {
      break;
    }
  }
  return prev ?? sorted[sorted.length - 1];
}

