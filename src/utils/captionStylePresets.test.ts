import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import {
  CAPTION_ACCENT_SWATCHES,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLE_PRESETS,
  applyCaptionLookToProject,
  detectActiveCaptionStyle,
  exportTimelineCaptionsToSrt,
} from './captionStylePresets';

test('captionStylePresets — detects default style and batch-applies look, accent, offset, & scale across all subtitle clips', () => {
  const project = createStarEditIntroProject();

  const initial = detectActiveCaptionStyle(project);
  assert.equal(initial.styleId, 'apple_glass');
  assert.equal(initial.accentColor, '#E5A952');
  assert.equal(initial.offsetY, 0);
  assert.equal(initial.scale, 1);
  assert.equal(initial.clipCount, 7);

  assert.equal(CAPTION_STYLE_PRESETS.length, 4);
  assert.equal(CAPTION_ACCENT_SWATCHES.length, 5);
  assert.equal(CAPTION_POSITION_PRESETS.length, 3);

  const styled = applyCaptionLookToProject(project, {
    styleId: 'kinetic_bold',
    accentColor: '#38BDF8',
    offsetY: -240,
    scale: 1.15,
  });
  assert.equal(styled.updatedCount, 7);

  const after = detectActiveCaptionStyle(styled.project);
  assert.equal(after.styleId, 'kinetic_bold');
  assert.equal(after.accentColor, '#38BDF8');
  assert.equal(after.offsetY, -240);
  assert.equal(after.scale, 1.15);

  // Original project remains untouched (immutable)
  assert.equal(detectActiveCaptionStyle(project).styleId, 'apple_glass');
  assert.equal(detectActiveCaptionStyle(project).offsetY, 0);
});

test('exportTimelineCaptionsToSrt formats chronological SRT cue blocks cleanly', () => {
  const project = createStarEditIntroProject();
  const srt = exportTimelineCaptionsToSrt(project);
  assert.ok(srt.includes('1\n00:00:00,'));
  assert.ok(srt.includes(' --> '));
  assert.ok(srt.includes('StarEdit Studio'));
});
