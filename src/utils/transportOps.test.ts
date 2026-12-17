import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLoopButtonMeta,
  computePlayInToOutTarget,
  computeWorkAreaOverlayGeometry,
} from './transportOps';

describe('transportOps', () => {
  it('computes clamped scrub-rail overlay percentages for a valid work area', () => {
    const geo = computeWorkAreaOverlayGeometry(60, { inSec: 12, outSec: 27 });
    assert.equal(geo.active, true);
    assert.equal(geo.leftPct, 20);
    assert.equal(geo.widthPct, 25);
    assert.equal(geo.spanSec, 15);

    const inactive = computeWorkAreaOverlayGeometry(60, null);
    assert.equal(inactive.active, false);
    assert.equal(inactive.widthPct, 0);
  });

  it('computes Play In-to-Out start and end bounds cleanly with or without work area', () => {
    const ranged = computePlayInToOutTarget(67.5, { inSec: 8.5, outSec: 19.2 });
    assert.equal(ranged.hasWorkArea, true);
    assert.equal(ranged.startSec, 8.5);
    assert.equal(ranged.endSec, 19.2);

    const full = computePlayInToOutTarget(67.5, null);
    assert.equal(full.hasWorkArea, false);
    assert.equal(full.startSec, 0);
    assert.equal(full.endSec, 67.5);
  });

  it('produces work-area-aware loop button metadata and titles', () => {
    const off = computeLoopButtonMeta(false, { inSec: 5, outSec: 12 }, 60);
    assert.equal(off.active, false);
    assert.equal(off.mode, 'off');
    assert.ok(off.title.includes('Alt+L'));

    const waLoop = computeLoopButtonMeta(true, { inSec: 5, outSec: 12 }, 60);
    assert.equal(waLoop.active, true);
    assert.equal(waLoop.mode, 'workarea-loop');
    assert.ok(waLoop.ariaLabel.includes('7.0s'));

    const seqLoop = computeLoopButtonMeta(true, null, 60);
    assert.equal(seqLoop.active, true);
    assert.equal(seqLoop.mode, 'sequence-loop');
  });
});
