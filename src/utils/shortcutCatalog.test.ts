import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_SHORTCUT_CATALOG,
  filterShortcutCatalog,
  findAdjacentMarkerTimeSec,
  formatShortcutCheatsheetText,
  groupShortcutsByCategory,
} from './shortcutCatalog';

describe('shortcutCatalog', () => {
  it('filters shortcuts by action keyword, category, and key combo', () => {
    const zebra = filterShortcutCatalog(STUDIO_SHORTCUT_CATALOG, 'zebra');
    assert.equal(zebra.length, 1);
    assert.equal(zebra[0].id, 'exposure-assist');

    const shiftE = filterShortcutCatalog(STUDIO_SHORTCUT_CATALOG, 'shift+e');
    assert.equal(shiftE.length, 1);
    assert.equal(shiftE[0].id, 'exposure-assist');

    const monitorOnly = filterShortcutCatalog(STUDIO_SHORTCUT_CATALOG, '', 'Monitor & QA');
    assert.ok(monitorOnly.length >= 5);
    assert.ok(monitorOnly.every((item) => item.category === 'Monitor & QA'));
  });

  it('groups filtered entries in canonical studio order without empty sections', () => {
    const groups = groupShortcutsByCategory(STUDIO_SHORTCUT_CATALOG);
    assert.deepEqual(
      groups.map((g) => g.category),
      ['Transport', 'Timeline', 'Monitor & QA', 'Markers & Range', 'Workspace & Panels'],
    );
  });

  it('finds adjacent previous and next chapter markers accurately around playhead', () => {
    const markers = [{ timeSec: 12 }, { timeSec: 2.5 }, { timeSec: 24.4 }];
    assert.equal(findAdjacentMarkerTimeSec(markers, 12.02, 'prev'), 2.5);
    assert.equal(findAdjacentMarkerTimeSec(markers, 12.02, 'next'), 24.4);
    assert.equal(findAdjacentMarkerTimeSec(markers, 0.5, 'prev'), 2.5);
    assert.equal(findAdjacentMarkerTimeSec(markers, 30, 'next'), 24.4);
    assert.equal(findAdjacentMarkerTimeSec([], 5, 'next'), null);
  });

  it('formats a readable multi-section plain-text cheat sheet', () => {
    const sheet = formatShortcutCheatsheetText(
      filterShortcutCatalog(STUDIO_SHORTCUT_CATALOG, '', 'Monitor & QA'),
    );
    assert.ok(sheet.startsWith('Monitor & QA\n'));
    assert.ok(sheet.includes('Shift + E'));
    assert.ok(sheet.includes('Render 3×3 Visual QA Contact Sheet'));
  });
});
