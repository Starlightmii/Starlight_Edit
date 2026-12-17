import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudioUrl,
  clampWindowGeometry,
  useWindowStore,
} from './windowStore';

describe('windowStore floating panel & multi-window helpers', () => {
  it('builds clean project and solo-panel URLs', () => {
    assert.equal(buildStudioUrl('neurostar-showcase'), '/?project=neurostar-showcase');
    assert.equal(
      buildStudioUrl('vertical-reel', 'preview'),
      '/?project=vertical-reel&panel=preview',
    );
    assert.equal(buildStudioUrl('demo-1', null), '/?project=demo-1');
  });

  it('clamps floating panel coordinates and dimensions within viewport bounds', () => {
    const clamped = clampWindowGeometry(
      'inspector',
      { x: -120, y: 12, width: 100, height: 150 },
      1440,
      900,
    );
    assert.ok(clamped.x >= 8);
    assert.ok(clamped.y >= 52);
    assert.ok(clamped.width >= 292);
    assert.ok(clamped.height >= 340);

    const overflow = clampWindowGeometry(
      'preview',
      { x: 1800, y: 1200, width: 2200, height: 1400 },
      1440,
      900,
    );
    assert.ok(overflow.width <= 1440 - 24);
    assert.ok(overflow.height <= 900 - 64);
    assert.ok(overflow.x + overflow.width <= 1440 - 8);
    assert.ok(overflow.y + overflow.height <= 900 - 12);

    const mobileClamped = clampWindowGeometry(
      'timeline',
      { x: 900, y: 700, width: 820, height: 420 },
      390,
      844,
    );
    assert.ok(mobileClamped.width <= 390 - 24);
    assert.ok(mobileClamped.height <= 844 - 64);
    assert.ok(mobileClamped.x >= 8 && mobileClamped.x + mobileClamped.width <= 390 - 8);
    assert.ok(mobileClamped.y >= 52 && mobileClamped.y + mobileClamped.height <= 844 - 12);
  });

  it('ejects, stacks, minimizes, moves, resizes, and docks panels cleanly', () => {
    const store = useWindowStore.getState();
    store.dockAllPanels();
    assert.equal(useWindowStore.getState().windows.inspector.detached, false);

    store.ejectPanel('inspector');
    store.ejectPanel('terminal');
    let state = useWindowStore.getState();
    assert.equal(state.windows.inspector.detached, true);
    assert.equal(state.windows.terminal.detached, true);
    assert.ok(state.windows.terminal.zIndex > state.windows.inspector.zIndex);

    store.bringToFront('inspector');
    state = useWindowStore.getState();
    assert.ok(state.windows.inspector.zIndex > state.windows.terminal.zIndex);

    store.moveWindow('inspector', 320, 120);
    store.resizeWindow('inspector', 420, 520);
    store.toggleMinimizeWindow('inspector');
    state = useWindowStore.getState();
    assert.equal(state.windows.inspector.x, 320);
    assert.equal(state.windows.inspector.y, 120);
    assert.equal(state.windows.inspector.width, 420);
    assert.equal(state.windows.inspector.height, 520);
    assert.equal(state.windows.inspector.minimized, true);

    store.dockPanel('inspector');
    assert.equal(useWindowStore.getState().windows.inspector.detached, false);

    store.dockAllPanels();
    assert.equal(useWindowStore.getState().windows.terminal.detached, false);
  });
});
