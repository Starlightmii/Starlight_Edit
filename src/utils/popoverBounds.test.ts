import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAnchoredPopoverBounds } from './popoverBounds';

test('popoverBounds clamps horizontal position cleanly on narrow mobile viewports', () => {
  const bounds = computeAnchoredPopoverBounds({
    anchorRect: { left: 290, top: 480, bottom: 508, width: 40 },
    viewportWidth: 390,
    viewportHeight: 844,
    preferredWidth: 420,
    preferredMaxHeight: 390,
    preferPlacement: 'above',
  });

  assert.equal(bounds.maxWidth, 366);
  assert.ok(bounds.left >= 12);
  assert.ok(bounds.left + bounds.maxWidth <= 390 - 12);
});

test('popoverBounds flips below anchor when scrolled timeline leaves insufficient space above', () => {
  const bounds = computeAnchoredPopoverBounds({
    anchorRect: { left: 40, top: 140, bottom: 168, width: 64 },
    viewportWidth: 390,
    viewportHeight: 844,
    preferredWidth: 390,
    preferredMaxHeight: 420,
    preferPlacement: 'above',
  });

  assert.equal(bounds.placement, 'below');
  assert.ok(typeof bounds.top === 'number' && bounds.top >= 176);
  assert.ok((bounds.top ?? 0) + bounds.maxHeight <= 844 - 12);
});

test('popoverBounds keeps above placement clamped strictly inside viewport top', () => {
  const bounds = computeAnchoredPopoverBounds({
    anchorRect: { left: 220, top: 450, bottom: 478, width: 52 },
    viewportWidth: 390,
    viewportHeight: 844,
    preferredWidth: 360,
    preferredMaxHeight: 440,
    preferPlacement: 'above',
  });

  assert.equal(bounds.placement, 'above');
  assert.ok(typeof bounds.bottom === 'number');
  const computedTop = 844 - (bounds.bottom ?? 0) - bounds.maxHeight;
  assert.ok(computedTop >= 12);
});
