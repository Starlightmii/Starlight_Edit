import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTimedCuesFromSttResponse,
  isPrivateOrBlockedIp,
  parseAudioDurationSec,
  resolveProviderEndpoint,
  validateAiEndpointUrl,
} from './aiProviderProxy';

test('aiProviderProxy — blocks loopback, private RFC1918, cloud metadata, and non-HTTP URLs', () => {
  const blockedUrls = [
    'http://127.0.0.1:8080/v1',
    'http://localhost:11434/v1',
    'http://169.254.169.254/latest/meta-data',
    'http://metadata.google.internal/computeMetadata/v1',
    'http://10.0.0.5/v1',
    'http://192.168.1.10/v1',
    'http://172.16.0.1/v1',
    'http://[::1]:3000/v1',
    'file:///etc/passwd',
    'https://user:pass@api.openai.com/v1',
  ];

  for (const raw of blockedUrls) {
    assert.throws(() => validateAiEndpointUrl(raw), `Expected blocked URL to throw: ${raw}`);
  }

  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:10.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);
});

test('aiProviderProxy — resolves valid public HTTPS endpoints for TTS, STT, and Chat', () => {
  const tts = resolveProviderEndpoint({ baseUrl: 'https://api.openai.com/v1/' }, '/audio/speech');
  assert.equal(tts.toString(), 'https://api.openai.com/v1/audio/speech');

  const stt = resolveProviderEndpoint({ baseUrl: 'https://api.groq.com/openai/v1' }, '/audio/transcriptions');
  assert.equal(stt.toString(), 'https://api.groq.com/openai/v1/audio/transcriptions');

  const custom = resolveProviderEndpoint(
    {
      baseUrl: 'https://api.openai.com/v1',
      endpointUrl: 'https://custom.provider.example/v2/speech',
    },
    '/audio/speech',
  );
  assert.equal(custom.toString(), 'https://custom.provider.example/v2/speech');
});

test('aiProviderProxy — parses verbose STT segments and falls back cleanly for plain text STT', () => {
  const segmented = buildTimedCuesFromSttResponse({
    text: 'Welcome to StarEdit. Let us edit.',
    segments: [
      { start: 0.2, end: 2.4, text: ' Welcome to StarEdit. ' },
      { start: 2.6, end: 4.1, text: 'Let us edit.' },
    ],
  });
  assert.equal(segmented.cues.length, 2);
  assert.equal(segmented.cues[0].startSec, 0.2);
  assert.equal(segmented.cues[0].endSec, 2.4);
  assert.equal(segmented.cues[0].text, 'Welcome to StarEdit.');

  const plain = buildTimedCuesFromSttResponse(
    { text: 'First sentence here. Second sentence follows.' },
    6,
  );
  assert.equal(plain.cues.length, 2);
  assert.ok(plain.cues[1].startSec > plain.cues[0].startSec);
});

test('aiProviderProxy — computes WAV duration from RIFF header accurately', () => {
  const wav = Buffer.alloc(44 + 48000); // 1 second @ 24kHz mono 16-bit
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + 48000, 4);
  wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(48000, 40);
  assert.equal(parseAudioDurationSec(wav, 'wav'), 1);
});
