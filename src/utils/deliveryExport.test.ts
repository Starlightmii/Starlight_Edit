import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectCutSheetCsv,
  buildProjectSrt,
  buildRangeAwareFfmpegCommand,
  buildYoutubeChapters,
  encodeChannelsToWavBytes,
  formatChapterTimestamp,
  formatSrtTimestamp,
  resolveEncoderSelection,
} from './deliveryExport';
import { createStarEditIntroProject } from '../presets/stareditIntroProject';

test('deliveryExport — formats SRT and YouTube chapter timestamps accurately', () => {
  assert.equal(formatSrtTimestamp(0), '00:00:00,000');
  assert.equal(formatSrtTimestamp(67.5), '00:01:07,500');
  assert.equal(formatSrtTimestamp(3661.25), '01:01:01,250');

  assert.equal(formatChapterTimestamp(0), '00:00');
  assert.equal(formatChapterTimestamp(59.4), '00:59');
  assert.equal(formatChapterTimestamp(3665, true), '1:01:05');
});

test('deliveryExport — compiles valid .srt cues and YouTube chapters from StarEdit intro project', () => {
  const proj = createStarEditIntroProject();
  const srt = buildProjectSrt(proj);
  assert.equal(srt.cueCount, 7);
  assert.ok(srt.srtText.startsWith('1\n00:00:'));
  assert.ok(srt.srtText.includes(' --> '));
  assert.ok(srt.srtText.includes('Welcome to StarEdit Studio'));

  const chapters = buildYoutubeChapters(proj);
  assert.equal(chapters.chapterCount, 7);
  const lines = chapters.text.split('\n');
  assert.equal(lines.length, 7);
  assert.ok(lines[0].startsWith('00:00 '));
  assert.ok(lines[6].startsWith('00:59 '));
});

test('deliveryExport — filters and offsets SRT, YouTube chapters, and CSV Cut Sheet inside In/Out work area', () => {
  const proj = createStarEditIntroProject();
  const range = { inSec: 8.5, outSec: 28.5 };

  const srt = buildProjectSrt(proj, range);
  assert.ok(srt.cueCount >= 2 && srt.cueCount < 7);
  assert.ok(srt.srtText.startsWith('1\n00:00:00,'));

  const chapters = buildYoutubeChapters(proj, range);
  assert.ok(chapters.chapterCount >= 1 && chapters.chapterCount < 7);
  assert.ok(chapters.text.startsWith('00:00 '));

  const cutSheet = buildProjectCutSheetCsv(proj, range);
  assert.ok(cutSheet.clipCount > 0);
  assert.ok(cutSheet.csvText.startsWith('#,Track,Bus,Kind,Clip Name,Asset ID,Rec In,Rec Out'));
  assert.equal(cutSheet.rows[0].index, 1);
});

test('deliveryExport — encodes valid stereo RIFF/WAVE header & samples and builds range-aware FFmpeg cmd', () => {
  const left = new Float32Array([0, 0.5, -0.5, 1.0]);
  const right = new Float32Array([0, -0.5, 0.5, -1.0]);
  const wav = encodeChannelsToWavBytes([left, right], 44100);
  assert.equal(wav.length, 44 + 4 * 2 * 2);
  const view = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 44100);

  const cmd = buildRangeAwareFfmpegCommand({
    projectId: 'demo',
    width: 1920,
    height: 1080,
    fps: 60,
    encoder: 'h264_nvenc',
    videoBitrateMbps: 14,
    targetLufs: -14,
    truePeakDb: -1,
    range: { inSec: 5, outSec: 17.5 },
  });
  assert.ok(cmd.includes('-ss 5.00 -t 12.50'));
  assert.ok(cmd.includes('loudnorm=I=-14:TP=-1'));
  assert.ok(cmd.includes('-preset p5'));

  assert.equal(resolveEncoderSelection('auto', null), 'libx264');
  assert.equal(resolveEncoderSelection('auto', 'h264_vaapi'), 'h264_vaapi');
  assert.equal(resolveEncoderSelection('h264_nvenc', 'libx264'), 'h264_nvenc');

  const x264Cmd = buildRangeAwareFfmpegCommand({
    projectId: 'demo',
    width: 1920,
    height: 1080,
    fps: 30,
    encoder: 'libx264',
    videoBitrateMbps: 12,
    targetLufs: -14,
    truePeakDb: -1,
  });
  assert.ok(x264Cmd.includes('-c:v libx264 -b:v 12M -preset medium'));
});

test('deliveryExport — skips muted tracks and disabled subtitle clips', () => {
  const proj = createStarEditIntroProject();
  const subTrack = proj.tracks.find((t) =>
    t.clips.some((c) => c.kind === 'template' && c.templateId === 'voice_dialog_subtitle'),
  );
  assert.ok(subTrack);
  subTrack.clips[0].disabled = true;
  assert.equal(buildProjectSrt(proj).cueCount, 6);
  subTrack.muted = true;
  assert.equal(buildProjectSrt(proj).cueCount, 0);
});
