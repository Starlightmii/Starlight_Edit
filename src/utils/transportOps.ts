export interface WorkAreaRange {
  inSec: number;
  outSec: number;
}

export interface WorkAreaOverlayGeometry {
  active: boolean;
  leftPct: number;
  widthPct: number;
  inSec: number;
  outSec: number;
  spanSec: number;
}

export interface PlayInToOutTarget {
  hasWorkArea: boolean;
  startSec: number;
  endSec: number;
}

export interface LoopButtonMeta {
  active: boolean;
  mode: 'off' | 'sequence-loop' | 'workarea-loop';
  ariaLabel: string;
  title: string;
}

export function isValidWorkArea(
  durationSec: number,
  workArea: WorkAreaRange | null | undefined,
): workArea is WorkAreaRange {
  return Boolean(
    workArea &&
      Number.isFinite(workArea.inSec) &&
      Number.isFinite(workArea.outSec) &&
      durationSec > 0 &&
      workArea.outSec > workArea.inSec + 0.05,
  );
}

/**
 * Computes percentage geometry for rendering an In/Out Work Area bracket
 * directly inside the Cinema Monitor scrub rail.
 */
export function computeWorkAreaOverlayGeometry(
  durationSec: number,
  workArea: WorkAreaRange | null | undefined,
): WorkAreaOverlayGeometry {
  if (!isValidWorkArea(durationSec, workArea)) {
    return {
      active: false,
      leftPct: 0,
      widthPct: 0,
      inSec: 0,
      outSec: 0,
      spanSec: 0,
    };
  }
  const safeDur = Math.max(0.1, durationSec);
  const clampedIn = Math.max(0, Math.min(safeDur - 0.05, workArea.inSec));
  const clampedOut = Math.max(clampedIn + 0.05, Math.min(safeDur, workArea.outSec));
  const leftPct = Number(((clampedIn / safeDur) * 100).toFixed(3));
  const rightPct = Number(((clampedOut / safeDur) * 100).toFixed(3));
  return {
    active: true,
    leftPct,
    widthPct: Number(Math.max(0.5, rightPct - leftPct).toFixed(3)),
    inSec: Number(clampedIn.toFixed(2)),
    outSec: Number(clampedOut.toFixed(2)),
    spanSec: Number((clampedOut - clampedIn).toFixed(2)),
  };
}

/**
 * Computes target seek/end bounds for Play In-to-Out (`Shift+Space`).
 * When no Work Area is set, plays from sequence start to end.
 */
export function computePlayInToOutTarget(
  durationSec: number,
  workArea: WorkAreaRange | null | undefined,
): PlayInToOutTarget {
  const safeDur = Math.max(0.1, durationSec);
  if (!isValidWorkArea(safeDur, workArea)) {
    return {
      hasWorkArea: false,
      startSec: 0,
      endSec: safeDur,
    };
  }
  const clampedIn = Math.max(0, Math.min(safeDur - 0.05, workArea.inSec));
  const clampedOut = Math.max(clampedIn + 0.05, Math.min(safeDur, workArea.outSec));
  return {
    hasWorkArea: true,
    startSec: Number(clampedIn.toFixed(2)),
    endSec: Number(clampedOut.toFixed(2)),
  };
}

export function computeLoopButtonMeta(
  loopPlayback: boolean,
  workArea: WorkAreaRange | null | undefined,
  durationSec = 60,
): LoopButtonMeta {
  const hasRange = isValidWorkArea(durationSec, workArea);
  if (!loopPlayback) {
    return {
      active: false,
      mode: 'off',
      ariaLabel: hasRange ? 'Enable Work Area Loop Playback' : 'Enable Sequence Loop Playback',
      title: hasRange
        ? 'Loop Work Area Playback Off — click or press Alt+L to loop [In..Out]'
        : 'Loop Sequence Playback Off — click or press Alt+L to loop',
    };
  }
  if (hasRange) {
    const span = (workArea.outSec - workArea.inSec).toFixed(1);
    return {
      active: true,
      mode: 'workarea-loop',
      ariaLabel: `Work Area Loop Enabled (${span}s)`,
      title: `Looping Work Area (${workArea.inSec.toFixed(1)}s–${workArea.outSec.toFixed(1)}s) — click or press Alt+L to turn off`,
    };
  }
  return {
    active: true,
    mode: 'sequence-loop',
    ariaLabel: 'Sequence Loop Playback Enabled',
    title: 'Looping Full Sequence — click or press Alt+L to turn off',
  };
}
