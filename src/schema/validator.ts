import {
  type StarEditProject,
  type Track,
  inferAspectRatio,
  SAFE_ZONE_INSETS,
  StarEditProjectSchema,
} from './projectSchema';

export type ValidationSeverity = 'error' | 'warning';

export interface TimelineIssue {
  code:
    | 'SCHEMA_INVALID'
    | 'PRIMARY_GAP'
    | 'PRIMARY_OVERLAP'
    | 'LEADING_GAP'
    | 'TRAILING_GAP'
    | 'MISSING_ASSET'
    | 'DUPLICATE_CLIP_ID'
    | 'SAFE_ZONE_RISK'
    | 'TRANSITION_EXCEEDS_CLIP';
  severity: ValidationSeverity;
  trackId?: string;
  clipId?: string;
  startSec?: number;
  endSec?: number;
  message: string;
}

export interface TimelineValidationReport {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  gapCount: number;
  overlapCount: number;
  primaryTrackId: string | null;
  issues: TimelineIssue[];
}

export function findPrimaryVisualTrack(project: StarEditProject): Track | null {
  const visualTracks = project.tracks
    .filter((t) => t.kind === 'visual')
    .sort((a, b) => a.zIndex - b.zIndex);
  if (visualTracks.length === 0) return null;
  return visualTracks.find((t) => t.id === 'track_bg') ?? visualTracks[0];
}

export function validateTimeline(project: StarEditProject): TimelineValidationReport {
  const issues: TimelineIssue[] = [];

  const schemaCheck = StarEditProjectSchema.safeParse(project);
  if (!schemaCheck.success) {
    for (const issue of schemaCheck.error.issues) {
      issues.push({
        code: 'SCHEMA_INVALID',
        severity: 'error',
        message: `${issue.path.join('.') || 'root'}: ${issue.message}`,
      });
    }
  }

  const fps = Math.max(1, project.project.fps);
  const frameTolerance = 1 / fps - 1e-5;
  const assetIds = new Set(project.assets.map((a) => a.id));
  const seenClipIds = new Set<string>();

  if (
    project.masterGrade.lutAssetId &&
    !project.masterGrade.lutAssetId.startsWith('builtin_') &&
    !assetIds.has(project.masterGrade.lutAssetId)
  ) {
    issues.push({
      code: 'MISSING_ASSET',
      severity: 'error',
      message: `Master grade references missing LUT asset "${project.masterGrade.lutAssetId}".`,
    });
  }

  const aspect = inferAspectRatio(project.project.width, project.project.height);
  const safe = SAFE_ZONE_INSETS[aspect];

  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (seenClipIds.has(clip.id)) {
        issues.push({
          code: 'DUPLICATE_CLIP_ID',
          severity: 'error',
          trackId: track.id,
          clipId: clip.id,
          message: `Duplicate clip ID "${clip.id}" on track "${track.id}".`,
        });
      }
      seenClipIds.add(clip.id);

      if (clip.assetId && !assetIds.has(clip.assetId)) {
        issues.push({
          code: 'MISSING_ASSET',
          severity: 'error',
          trackId: track.id,
          clipId: clip.id,
          message: `Clip "${clip.id}" references missing asset "${clip.assetId}".`,
        });
      }

      if (clip.transitionOut && clip.transitionOut.durationSec > clip.durationSec * 0.8) {
        issues.push({
          code: 'TRANSITION_EXCEEDS_CLIP',
          severity: 'warning',
          trackId: track.id,
          clipId: clip.id,
          message: `Transition out (${clip.transitionOut.durationSec.toFixed(2)}s) exceeds 80% of clip "${clip.id}" duration.`,
        });
      }

      if (clip.transform) {
        const maxOffsetX = (0.5 - safe.left) * project.project.width;
        const maxOffsetY = (0.5 - safe.top) * project.project.height;
        if (Math.abs(clip.transform.x) > maxOffsetX || Math.abs(clip.transform.y) > maxOffsetY) {
          issues.push({
            code: 'SAFE_ZONE_RISK',
            severity: 'warning',
            trackId: track.id,
            clipId: clip.id,
            message: `Clip "${clip.id}" transform offset (${clip.transform.x}, ${clip.transform.y}) pushes content outside ${aspect} safe-zone bounds.`,
          });
        }
      }
    }
  }

  let gapCount = 0;
  let overlapCount = 0;
  const primary = findPrimaryVisualTrack(project);

  if (primary) {
    const sorted = [...primary.clips].sort((a, b) => a.startSec - b.startSec);
    if (sorted.length > 0 && sorted[0].startSec >= frameTolerance) {
      gapCount++;
      issues.push({
        code: 'LEADING_GAP',
        severity: 'error',
        trackId: primary.id,
        clipId: sorted[0].id,
        startSec: 0,
        endSec: sorted[0].startSec,
        message: `Silent leading gap from 0.00s to ${sorted[0].startSec.toFixed(3)}s on primary visual track "${primary.id}".`,
      });
    }

    for (let i = 0; i < sorted.length - 1; i++) {
      const curr = sorted[i];
      const next = sorted[i + 1];
      const currEnd = curr.startSec + curr.durationSec;
      const delta = next.startSec - currEnd;

      if (delta >= frameTolerance) {
        gapCount++;
        issues.push({
          code: 'PRIMARY_GAP',
          severity: 'error',
          trackId: primary.id,
          clipId: next.id,
          startSec: currEnd,
          endSec: next.startSec,
          message: `Gap of ${delta.toFixed(3)}s between "${curr.id}" (ends ${currEnd.toFixed(2)}s) and "${next.id}" (starts ${next.startSec.toFixed(2)}s).`,
        });
      } else if (delta <= -frameTolerance) {
        overlapCount++;
        issues.push({
          code: 'PRIMARY_OVERLAP',
          severity: 'error',
          trackId: primary.id,
          clipId: next.id,
          startSec: next.startSec,
          endSec: currEnd,
          message: `Unintended overlap of ${Math.abs(delta).toFixed(3)}s between "${curr.id}" and "${next.id}" on primary visual track.`,
        });
      }
    }

    if (sorted.length > 0) {
      const last = sorted[sorted.length - 1];
      const lastEnd = last.startSec + last.durationSec;
      const trailingGap = project.project.durationSec - lastEnd;
      if (trailingGap >= frameTolerance) {
        gapCount++;
        issues.push({
          code: 'TRAILING_GAP',
          severity: 'error',
          trackId: primary.id,
          clipId: last.id,
          startSec: lastEnd,
          endSec: project.project.durationSec,
          message: `Trailing silent gap of ${trailingGap.toFixed(3)}s after "${last.id}" before project end (${project.project.durationSec.toFixed(2)}s).`,
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    errorCount,
    warningCount,
    gapCount,
    overlapCount,
    primaryTrackId: primary?.id ?? null,
    issues,
  };
}

/**
 * Pure transactional repair: snaps clips on the primary visual track end-to-end
 * starting at 0.00s and aligns project.durationSec to eliminate all silent gaps and overlaps.
 */
export function snapCloseGaps(project: StarEditProject): StarEditProject {
  const primary = findPrimaryVisualTrack(project);
  if (!primary || primary.clips.length === 0) return project;

  const cloned: StarEditProject = structuredClone(project);
  const targetTrack = cloned.tracks.find((t) => t.id === primary.id);
  if (!targetTrack) return cloned;

  targetTrack.clips.sort((a, b) => a.startSec - b.startSec);
  let cursor = 0;
  for (const clip of targetTrack.clips) {
    clip.startSec = Number(cursor.toFixed(4));
    cursor += clip.durationSec;
  }

  cloned.project.durationSec = Number(Math.max(0.5, cursor).toFixed(4));
  return cloned;
}
