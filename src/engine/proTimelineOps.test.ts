import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBatchClipMove,
  computeDragGainDb,
  computeMarqueeSelectedClipIds,
  computeRateStretch,
  computeRippleTrim,
  computeRippleTrimToPlayhead,
  findAdjacentEditPoint,
  retimeClipKeyframe,
} from './proTimelineOps';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';

describe('proTimelineOps — Pro NLE Timeline Math & Edits', () => {
  it('computeRippleTrim adjusts clip duration and shifts downstream clips cleanly', () => {
    const project = createStarEditIntroProject();
    const bgTrack = project.tracks[0]; // clips: 0-8.5, 8.5-18.0, 18.0-28.6, ...

    const trimmed = computeRippleTrim(bgTrack, bgTrack.clips[0].id, 4.0);
    assert.equal(trimmed[0].durationSec, 4.0);
    assert.equal(trimmed[1].startSec, 4.0);
    assert.equal(trimmed[2].startSec, 13.5);
    assert.equal(trimmed[3].startSec, 24.1);
  });

  it('computeRateStretch scales speed inversely with duration within [0.25x, 4.0x]', () => {
    const faster = computeRateStretch(4.0, 1.0, 2.0);
    assert.equal(faster.durationSec, 2.0);
    assert.equal(faster.speed, 2.0);

    const slower = computeRateStretch(4.0, 1.0, 8.0);
    assert.equal(slower.durationSec, 8.0);
    assert.equal(slower.speed, 0.5);

    // Clamping at 4.0x max speed
    const extreme = computeRateStretch(4.0, 1.0, 0.2);
    assert.equal(extreme.speed, 4.0);
    assert.equal(extreme.durationSec, 1.0);
  });

  it('computeRippleTrimToPlayhead supports Q (head) and W (tail) ripple trims', () => {
    const project = createStarEditIntroProject();
    const bgTrack = project.tracks[0]; // clips at 0-8.5, 8.5-18.0, 18.0-28.6

    // Q: Trim head of second clip (8.5-18.0s) at 10.5s -> clip becomes 8.5-16.0 (7.5s), downstream shifts -2.0s
    const qRes = computeRippleTrimToPlayhead(bgTrack, 10.5, 'head');
    assert.equal(qRes.mutated, true);
    assert.equal(qRes.clips[1].startSec, 8.5);
    assert.equal(qRes.clips[1].durationSec, 7.5);
    assert.equal(qRes.clips[2].startSec, 16.0);
    assert.equal(qRes.newPlayheadSec, 8.5);

    // W: Trim tail of first clip (0-8.5s) at 4.0s -> clip becomes 0-4.0, downstream shifts -4.5s
    const wRes = computeRippleTrimToPlayhead(bgTrack, 4.0, 'tail');
    assert.equal(wRes.mutated, true);
    assert.equal(wRes.clips[0].durationSec, 4.0);
    assert.equal(wRes.clips[1].startSec, 4.0);
    assert.equal(wRes.newPlayheadSec, 4.0);
  });

  it('findAdjacentEditPoint jumps accurately across clip cuts and markers', () => {
    const project = createStarEditIntroProject();
    const next1 = findAdjacentEditPoint(project, 0.4, 'next');
    assert.ok(next1 > 0.4 && next1 <= 8.5);

    const prev1 = findAdjacentEditPoint(project, 8.5, 'prev');
    assert.ok(prev1 < 8.5 && prev1 >= 0);

    assert.equal(findAdjacentEditPoint(project, 0, 'prev'), 0);
  });

  it('computeBatchClipMove shifts multi-selected clips together and clamps at 0s', () => {
    const project = createStarEditIntroProject();
    const c1 = project.tracks[0].clips[1].id; // starts at 8.5
    const c2 = project.tracks[2].clips[1].id; // starts at 8.5

    const moved = computeBatchClipMove(project.tracks, [c1, c2], 1.5);
    assert.equal(moved[0].clips.find((c) => c.id === c1)?.startSec, 10.0);
    assert.equal(moved[2].clips.find((c) => c.id === c2)?.startSec, 10.0);

    // Negative shift beyond 0s clamps group delta to -8.5s
    const clamped = computeBatchClipMove(project.tracks, [c1, c2], -15);
    assert.equal(clamped[0].clips.find((c) => c.id === c1)?.startSec, 0);
    assert.equal(clamped[2].clips.find((c) => c.id === c2)?.startSec, 0);
  });

  it('computeMarqueeSelectedClipIds selects all unlocked clips intersecting drag box', () => {
    const project = createStarEditIntroProject();
    const hits = computeMarqueeSelectedClipIds(
      project.tracks,
      { startSec: 1.0, endSec: 9.5 },
      { minIdx: 0, maxIdx: 2 },
    );
    assert.ok(hits.includes(project.tracks[0].clips[0].id));
    assert.ok(hits.includes(project.tracks[0].clips[1].id));
    assert.ok(hits.includes(project.tracks[1].clips[0].id));
    assert.ok(hits.includes(project.tracks[2].clips[0].id));
    assert.ok(!hits.includes(project.tracks[4].clips[0].id)); // outside track range
  });

  it('computeDragGainDb and retimeClipKeyframe update audio dB and keyframe timing safely', () => {
    // Dragging up increases dB, dragging down decreases dB
    assert.ok(computeDragGainDb(0, -18, 46) > 0);
    assert.ok(computeDragGainDb(0, 18, 46) < 0);
    assert.equal(computeDragGainDb(0, -999, 46), 12);
    assert.equal(computeDragGainDb(0, 999, 46), -24);

    const project = createStarEditIntroProject();
    const mograph = project.tracks.find((t) => t.id === 'track_mograph');
    assert.ok(mograph);
    const clip = mograph.clips[0]; // intro_title_1 has KF at 0, 0.45, 2.45, 3.1
    const retimed = retimeClipKeyframe(clip, 3.1, 3.4);
    assert.ok(retimed.keyframes?.['transform.scale']?.some((k) => k.timeSec === 3.4));
  });
});
