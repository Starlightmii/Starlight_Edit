import { type StarEditProject, quantizeSecondsToFrame } from './projectSchema';

interface OtioRationalTime {
  OTIO_SCHEMA: 'RationalTime.1';
  rate: number;
  value: number;
}

interface OtioTimeRange {
  OTIO_SCHEMA: 'TimeRange.1';
  start_time: OtioRationalTime;
  duration: OtioRationalTime;
}

function makeTime(sec: number, fps: number): OtioRationalTime {
  return {
    OTIO_SCHEMA: 'RationalTime.1',
    rate: fps,
    value: quantizeSecondsToFrame(sec, fps),
  };
}

function makeRange(startSec: number, durationSec: number, fps: number): OtioTimeRange {
  return {
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: makeTime(startSec, fps),
    duration: makeTime(durationSec, fps),
  };
}

/**
 * Exports a StarEdit v2.0 project to valid OpenTimelineIO (.otio) JSON
 * for Premiere Pro / DaVinci Resolve / Nuke handoff.
 */
export function exportToOtio(project: StarEditProject): Record<string, unknown> {
  const fps = project.project.fps;
  const assetMap = new Map(project.assets.map((a) => [a.id, a]));

  const otioTracks = project.tracks.map((track) => {
    const sortedClips = [...track.clips].sort((a, b) => a.startSec - b.startSec);
    const children: Record<string, unknown>[] = [];
    let cursorSec = 0;

    for (const clip of sortedClips) {
      if (clip.startSec > cursorSec + 1 / fps) {
        children.push({
          OTIO_SCHEMA: 'Gap.1',
          name: 'Gap',
          source_range: makeRange(0, clip.startSec - cursorSec, fps),
        });
      }

      const asset = clip.assetId ? assetMap.get(clip.assetId) : undefined;
      children.push({
        OTIO_SCHEMA: 'Clip.2',
        name: clip.name || clip.id,
        metadata: {
          staredit: {
            id: clip.id,
            kind: clip.kind,
            preset: clip.preset,
            templateId: clip.templateId,
            scene3dPreset: clip.scene3dPreset,
          },
        },
        media_reference: asset
          ? {
              OTIO_SCHEMA: 'ExternalReference.1',
              name: asset.id,
              target_url: asset.path,
            }
          : {
              OTIO_SCHEMA: 'GeneratorReference.1',
              name: clip.preset || clip.templateId || clip.scene3dPreset || clip.kind,
              generator_kind: `staredit.${clip.kind}`,
              parameters: clip.props ?? clip.uniforms ?? {},
            },
        source_range: makeRange(0, clip.durationSec, fps),
      });

      if (clip.transitionOut) {
        const halfDur = clip.transitionOut.durationSec / 2;
        children.push({
          OTIO_SCHEMA: 'Transition.1',
          name: clip.transitionOut.type,
          transition_type: 'SMPTE_Dissolve',
          in_offset: makeTime(halfDur, fps),
          out_offset: makeTime(halfDur, fps),
          metadata: {
            stareditTransition: clip.transitionOut.type,
          },
        });
      }

      cursorSec = Math.max(cursorSec, clip.startSec + clip.durationSec);
    }

    return {
      OTIO_SCHEMA: 'Track.1',
      name: track.name || track.id,
      kind: track.kind === 'audio' ? 'Audio' : 'Video',
      metadata: {
        staredit: {
          id: track.id,
          zIndex: track.zIndex,
          muted: track.muted,
          locked: track.locked,
          bus: track.bus,
        },
      },
      children,
    };
  });

  return {
    OTIO_SCHEMA: 'Timeline.1',
    name: project.project.title || project.project.id,
    global_start_time: makeTime(0, fps),
    metadata: {
      stareditSchemaVersion: project.schemaVersion,
      width: project.project.width,
      height: project.project.height,
      fps,
      bpm: project.project.bpm,
      colorSpace: project.project.colorSpace,
    },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'tracks',
      children: otioTracks,
    },
  };
}
