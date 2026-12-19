import test from 'node:test';
import assert from 'node:assert/strict';
import { clampContextMenuCoords, shouldDismissClipContextMenu } from './contextMenuUtils';

test('clampContextMenuCoords keeps context menu strictly inside viewport bounds', () => {
  const bottomRight = clampContextMenuCoords({
    x: 1260,
    y: 780,
    menuWidth: 236,
    menuHeight: 420,
    viewportWidth: 1280,
    viewportHeight: 800,
    pad: 8,
  });
  assert.equal(bottomRight.left, 1280 - 236 - 8);
  assert.equal(bottomRight.top, 800 - 420 - 8);

  const negative = clampContextMenuCoords({
    x: -20,
    y: -10,
    menuWidth: 236,
    menuHeight: 420,
    viewportWidth: 1280,
    viewportHeight: 800,
    pad: 8,
  });
  assert.deepEqual(negative, { left: 8, top: 8 });
});

test('shouldDismissClipContextMenu ignores clicks inside the menu and same-gesture secondary clicks', () => {
  assert.equal(
    shouldDismissClipContextMenu({
      isInsideMenu: true,
      button: 0,
      eventType: 'pointerdown',
      elapsedSinceOpenMs: 500,
    }),
    false,
  );

  // Late right-click / opening-gesture pointerdown during grace window must NOT dismiss
  assert.equal(
    shouldDismissClipContextMenu({
      isInsideMenu: false,
      button: 2,
      eventType: 'pointerdown',
      elapsedSinceOpenMs: 25,
    }),
    false,
  );
  assert.equal(
    shouldDismissClipContextMenu({
      isInsideMenu: false,
      button: 0,
      eventType: 'mousedown',
      elapsedSinceOpenMs: 40,
    }),
    false,
  );

  // Genuine outside click after grace window dismisses cleanly
  assert.equal(
    shouldDismissClipContextMenu({
      isInsideMenu: false,
      button: 0,
      eventType: 'pointerdown',
      elapsedSinceOpenMs: 250,
    }),
    true,
  );
});
