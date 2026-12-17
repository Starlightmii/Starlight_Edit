import test from 'node:test';
import assert from 'node:assert/strict';
import type { Clip } from '../schema/projectSchema';
import { applyClipAttributes, extractClipAttributes } from './clipAttributes';

test('clipAttributes — extracts and pastes transform, crop, blendMode, and VFX without mutating identity or timing', () => {
  const source: Clip = {
    id: 'clip_src',
    name: 'Source Hero',
    kind: 'template',
    templateId: 'kinetic_headline_slam',
    startSec: 0,
    durationSec: 5,
    blendMode: 'screen',
    transform: { x: 40, y: -20, scale: 1.15, rotationDeg: 4, opacity: 0.9 },
    crop: { top: 0.05, bottom: 0.05, left: 0, right: 0, radius: 0.08 },
    effects: [{ type: 'optical_bloom', intensity: 0.6, enabled: true }],
    props: { line1: 'Keep Source Text' },
  };

  const target: Clip = {
    id: 'clip_dst',
    name: 'Target Plate',
    kind: 'video',
    assetId: 'asset_1',
    startSec: 8.5,
    durationSec: 9.5,
    blendMode: 'normal',
    transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 },
  };

  const copied = extractClipAttributes(source);
  assert.ok(copied);
  assert.equal(copied.sourceClipName, 'Source Hero');

  const pasted = applyClipAttributes(target, copied);
  assert.equal(pasted.id, 'clip_dst');
  assert.equal(pasted.startSec, 8.5);
  assert.equal(pasted.assetId, 'asset_1');
  assert.equal(pasted.blendMode, 'screen');
  assert.equal(pasted.transform?.scale, 1.15);
  assert.equal(pasted.crop?.radius, 0.08);
  assert.equal(pasted.effects?.length, 1);
  assert.equal(pasted.effects?.[0].type, 'optical_bloom');

  // Audio clips return null and stay unchanged
  const audioClip: Clip = {
    id: 'a1',
    kind: 'audio',
    startSec: 0,
    durationSec: 3,
  };
  assert.equal(extractClipAttributes(audioClip), null);
  assert.equal(applyClipAttributes(audioClip, copied), audioClip);
});
