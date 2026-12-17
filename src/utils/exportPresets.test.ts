import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';
import { buildExportDeliveryPresets, computeExportEstimate } from './exportPresets';

test('exportPresets — builds 5 delivery targets and estimates file size & frame count accurately', () => {
  const project = createStarEditIntroProject();
  const presets = buildExportDeliveryPresets(project);

  assert.equal(presets.length, 5);
  assert.equal(presets[0].id, 'project_native');
  assert.equal(presets[0].width, 1920);
  assert.equal(presets[0].height, 1080);

  const yt = presets.find((p) => p.id === 'youtube_1080p60')!;
  const uhd = presets.find((p) => p.id === 'uhd_4k_master')!;
  const cinema = presets.find((p) => p.id === 'cinema_24fps')!;

  const ytEst = computeExportEstimate(yt, 67.5);
  const uhdEst = computeExportEstimate(uhd, 67.5);
  const shortEst = computeExportEstimate(cinema, 10.0);

  assert.equal(ytEst.totalFrames, 4050);
  assert.ok(uhdEst.estimatedBytes > ytEst.estimatedBytes * 2);
  assert.match(ytEst.estimatedSizeLabel, /MB$/);
  assert.equal(shortEst.totalFrames, 240);
  assert.equal(shortEst.targetLufs, -23);
});
