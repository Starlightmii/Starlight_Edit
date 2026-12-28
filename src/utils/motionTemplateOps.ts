import type { MotionTemplateMeta } from '../engine/templates';
import type { StarEditProject } from '../schema/projectSchema';

export type MotionCategoryFilter =
  | 'all'
  | 'Typography'
  | 'Glass & UI'
  | 'Data & 3D'
  | 'Audio & Captions'
  | 'Framing';

export const MOTION_DURATION_OPTIONS = [3, 5, 8, 10] as const;

export const MOTION_ACCENT_SWATCHES = [
  '#38BDF8',
  '#F59E0B',
  '#34D399',
  '#A855F7',
  '#F43F5E',
  '#E4E4E7',
] as const;

export interface MotionFilterSummary {
  counts: Record<MotionCategoryFilter, number>;
  templates: MotionTemplateMeta[];
}

export function filterMotionTemplates(
  templates: MotionTemplateMeta[],
  category: MotionCategoryFilter = 'all',
  rawQuery = '',
): MotionFilterSummary {
  const counts: Record<MotionCategoryFilter, number> = {
    all: templates.length,
    Typography: 0,
    'Glass & UI': 0,
    'Data & 3D': 0,
    'Audio & Captions': 0,
    Framing: 0,
  };

  const query = rawQuery.trim().toLowerCase();
  const filtered: MotionTemplateMeta[] = [];

  for (const tpl of templates) {
    counts[tpl.category] = (counts[tpl.category] ?? 0) + 1;
    if (category !== 'all' && tpl.category !== category) continue;
    if (query) {
      const hay = `${tpl.name} ${tpl.id} ${tpl.category} ${tpl.description}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    filtered.push(tpl);
  }

  return { counts, templates: filtered };
}

export function buildCustomizedTemplateProps(
  template: MotionTemplateMeta,
  opts: {
    headlineOverride?: string;
    accentColor?: string;
  },
): Record<string, unknown> {
  const next = structuredClone(template.defaultProps) as Record<string, unknown>;
  const headline = opts.headlineOverride?.trim();

  if (headline) {
    if ('line1' in next) {
      next.line1 = headline;
    } else if ('headline' in next) {
      next.headline = headline;
    } else if ('chapterLabel' in next) {
      next.chapterLabel = headline;
    } else if ('captionText' in next) {
      next.captionText = headline;
    } else if ('title' in next) {
      next.title = headline;
    } else if ('text' in next) {
      next.text = headline;
    } else if ('speaker' in next) {
      next.speaker = headline;
    } else {
      next.title = headline;
    }
  }

  if (opts.accentColor && /^#[0-9a-fA-F]{6}$/.test(opts.accentColor.trim())) {
    next.accentColor = opts.accentColor.trim().toUpperCase();
  }

  return next;
}

export interface MotionInsertResult {
  project: StarEditProject;
  clipId: string;
  trackId: string;
  startSec: number;
  durationSec: number;
}

export function buildMotionTemplateClipPlacement(
  project: StarEditProject,
  template: MotionTemplateMeta,
  opts: {
    durationSec: number;
    mode: 'playhead' | 'append';
    atTimeSec: number;
    headlineOverride?: string;
    accentColor?: string;
    idSuffix?: string;
  },
): MotionInsertResult | null {
  const next = structuredClone(project);
  const isCaptionTpl =
    template.id === 'capcut_captions' || template.id === 'voice_dialog_subtitle';
  const track =
    (isCaptionTpl
      ? next.tracks.find((t) => t.id === 'track_captions')
      : undefined) ??
    next.tracks.find((t) => t.id === 'track_mograph') ??
    next.tracks.find((t) => t.kind === 'visual');

  if (!track) return null;

  const dur = Math.max(0.5, Number((opts.durationSec || 5).toFixed(2)));
  const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
  const startSec = Number(
    Math.max(0, opts.mode === 'append' ? endSec : opts.atTimeSec).toFixed(3),
  );
  const clipId = `mo_${opts.idSuffix ?? `${Date.now().toString(36).slice(-5)}_${Math.random().toString(36).slice(2, 5)}`}`;
  const headline = opts.headlineOverride?.trim();

  track.clips.push({
    id: clipId,
    name: headline ? `${template.name} · ${headline}` : template.name,
    kind: 'template',
    templateId: template.id,
    startSec,
    durationSec: dur,
    props: buildCustomizedTemplateProps(template, {
      headlineOverride: headline,
      accentColor: opts.accentColor,
    }),
    transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
  });

  next.project.durationSec = Number(
    Math.max(next.project.durationSec, startSec + dur).toFixed(3),
  );

  return {
    project: next,
    clipId,
    trackId: track.id,
    startSec,
    durationSec: dur,
  };
}
