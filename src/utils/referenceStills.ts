import type { MasterGrade, ToneCurves } from '../schema/projectSchema';

export type StillWipeMode = 'vertical' | 'horizontal' | 'difference';

export interface ReferenceStill {
  id: string;
  label: string;
  timecode: string;
  timeSec: number;
  dataUrl: string;
  gradeSnapshot: MasterGrade;
  createdAt: number;
}

export function formatStillTimecode(sec: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * Math.max(1, fps));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function cloneToneCurves(curves?: ToneCurves): ToneCurves | undefined {
  if (!curves) return undefined;
  return {
    master: curves.master ? curves.master.map((p) => ({ ...p })) : undefined,
    r: curves.r ? curves.r.map((p) => ({ ...p })) : undefined,
    g: curves.g ? curves.g.map((p) => ({ ...p })) : undefined,
    b: curves.b ? curves.b.map((p) => ({ ...p })) : undefined,
  };
}

export function cloneMasterGrade(grade: MasterGrade): MasterGrade {
  return {
    lutAssetId: grade.lutAssetId ?? null,
    exposure: grade.exposure,
    contrast: grade.contrast,
    saturation: grade.saturation,
    vignette: grade.vignette,
    lift: { ...grade.lift },
    gamma: { ...grade.gamma },
    gain: { ...grade.gain },
    curves: cloneToneCurves(grade.curves),
  };
}

export function createReferenceStill(opts: {
  id?: string;
  label?: string;
  timeSec: number;
  fps?: number;
  dataUrl: string;
  grade: MasterGrade;
  existingCount: number;
  now?: number;
}): ReferenceStill {
  const now = opts.now ?? Date.now();
  const num = opts.existingCount + 1;
  const label = opts.label?.trim() || `Still ${String(num).padStart(2, '0')}`;
  return {
    id: opts.id ?? `still_${now}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    timecode: formatStillTimecode(opts.timeSec, opts.fps ?? 30),
    timeSec: Number(Math.max(0, opts.timeSec).toFixed(3)),
    dataUrl: opts.dataUrl,
    gradeSnapshot: cloneMasterGrade(opts.grade),
    createdAt: now,
  };
}

export function addReferenceStill(
  stills: ReferenceStill[],
  still: ReferenceStill,
  maxCount = 12,
): ReferenceStill[] {
  return [still, ...stills.filter((s) => s.id !== still.id)].slice(0, Math.max(1, maxCount));
}

export function removeReferenceStill(
  stills: ReferenceStill[],
  stillId: string,
): ReferenceStill[] {
  return stills.filter((s) => s.id !== stillId);
}

export function renameReferenceStill(
  stills: ReferenceStill[],
  stillId: string,
  nextLabel: string,
): ReferenceStill[] {
  const trimmed = nextLabel.trim();
  if (!trimmed) return stills;
  return stills.map((s) => (s.id === stillId ? { ...s, label: trimmed } : s));
}

export function clampWipePct(pct: number): number {
  if (!Number.isFinite(pct)) return 50;
  return Math.max(4, Math.min(96, pct));
}

export function buildWipeClipPath(mode: StillWipeMode, splitPct: number): string {
  const pct = clampWipePct(splitPct);
  if (mode === 'horizontal') {
    return `inset(0 0 ${100 - pct}% 0)`;
  }
  if (mode === 'difference') {
    return 'inset(0 0 0 0)';
  }
  return `inset(0 ${100 - pct}% 0 0)`;
}

function wheelsDiffer(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): boolean {
  return (
    Math.abs(a.r - b.r) > 0.005 ||
    Math.abs(a.g - b.g) > 0.005 ||
    Math.abs(a.b - b.b) > 0.005
  );
}

export function summarizeGradeDelta(refGrade: MasterGrade, liveGrade: MasterGrade): {
  isMatch: boolean;
  label: string;
} {
  const diffs: string[] = [];
  if ((refGrade.lutAssetId ?? null) !== (liveGrade.lutAssetId ?? null)) diffs.push('LUT');
  if (Math.abs(refGrade.exposure - liveGrade.exposure) > 0.01) diffs.push('Exp');
  if (Math.abs(refGrade.contrast - liveGrade.contrast) > 0.01) diffs.push('Con');
  if (Math.abs(refGrade.saturation - liveGrade.saturation) > 0.01) diffs.push('Sat');
  if (Math.abs(refGrade.vignette - liveGrade.vignette) > 0.01) diffs.push('Vig');
  if (
    wheelsDiffer(refGrade.lift, liveGrade.lift) ||
    wheelsDiffer(refGrade.gamma, liveGrade.gamma) ||
    wheelsDiffer(refGrade.gain, liveGrade.gain)
  ) {
    diffs.push('Wheels');
  }
  if (JSON.stringify(refGrade.curves ?? {}) !== JSON.stringify(liveGrade.curves ?? {})) {
    diffs.push('Curves');
  }

  if (diffs.length === 0) {
    return { isMatch: true, label: 'Grade Match' };
  }
  return {
    isMatch: false,
    label: `Δ ${diffs.slice(0, 3).join(' · ')}`,
  };
}
