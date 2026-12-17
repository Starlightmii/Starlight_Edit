import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSrt,
  parseSrtTimestamp,
  formatSrtTimestamp,
  generateDemoSrt,
  buildCaptionClipsFromSrt,
} from './srtParser';

describe('srtParser', () => {
  it('parses standard SRT and WebVTT-dot timestamps accurately', () => {
    assert.equal(parseSrtTimestamp('00:00:01,500'), 1.5);
    assert.equal(parseSrtTimestamp('01:02:03.250'), 3723.25);
    assert.equal(parseSrtTimestamp('bad-value'), null);
    assert.equal(parseSrtTimestamp('00:65:00,000'), null);
  });

  it('formats seconds back to SRT timestamps cleanly', () => {
    assert.equal(formatSrtTimestamp(0), '00:00:00,000');
    assert.equal(formatSrtTimestamp(65.432), '00:01:05,432');
  });

  it('parses multi-line SRT blocks, strips HTML tags, and skips invalid entries', () => {
    const raw = `1
00:00:00,200 --> 00:00:02,400
<i>Hello</i> <b>StarEdit</b>
Studio!

2
00:00:05,000 --> 00:00:04,000
Invalid reversed timing

3
00:00:02,500 --> 00:00:04,750
Second valid caption
`;
    const entries = parseSrt(raw);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].text, 'Hello StarEdit Studio!');
    assert.equal(entries[0].startSec, 0.2);
    assert.equal(entries[0].endSec, 2.4);
    assert.equal(entries[1].startSec, 2.5);
    assert.equal(entries[1].endSec, 4.75);
  });

  it('generates timed demo SRT and converts to capcut_captions clips', () => {
    const srt = generateDemoSrt(15);
    const entries = parseSrt(srt);
    assert.equal(entries.length, 5);
    const clips = buildCaptionClipsFromSrt(entries);
    assert.equal(clips.length, 5);
    assert.equal(clips[0].templateId, 'capcut_captions');
    assert.equal(clips[0].kind, 'template');
    assert.ok(clips[0].durationSec > 1);
    assert.ok(typeof clips[0].props?.captionText === 'string');
  });
});
