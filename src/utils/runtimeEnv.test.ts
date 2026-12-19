import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeDataUriToArrayBuffer,
  getEmbeddedAssetDataUri,
  isFileProtocol,
  isLocalServerOrigin,
  resolveBrowserAssetUrl,
} from './runtimeEnv';

test('isFileProtocol and isLocalServerOrigin classify protocols accurately', () => {
  assert.equal(isFileProtocol('file:'), true);
  assert.equal(isFileProtocol('http:'), false);
  assert.equal(isFileProtocol('https:'), false);

  assert.equal(isLocalServerOrigin('http:'), true);
  assert.equal(isLocalServerOrigin('https:'), true);
  assert.equal(isLocalServerOrigin('file:'), false);
  assert.equal(isLocalServerOrigin(''), false);
});

test('resolveBrowserAssetUrl prefers embedded assets and blocks missing root paths on file://', () => {
  const embedded = {
    '/src/assets/images/shader_obsidian_void_1796923511773.jpg': 'data:image/jpeg;base64,/9j/4AAQ',
    '/assets/aistudio/jade_horizon_52790da1.mp3': 'data:audio/mpeg;base64,SUQz',
  };

  assert.equal(
    getEmbeddedAssetDataUri('/src/assets/images/shader_obsidian_void_1796923511773.jpg', embedded),
    'data:image/jpeg;base64,/9j/4AAQ',
  );
  assert.equal(
    resolveBrowserAssetUrl(
      '/src/assets/images/shader_obsidian_void_1796923511773.jpg',
      'file:',
      embedded,
    ),
    'data:image/jpeg;base64,/9j/4AAQ',
  );
  assert.equal(
    resolveBrowserAssetUrl('/assets/aistudio/jade_horizon_52790da1.mp3', 'http:', embedded),
    'data:audio/mpeg;base64,SUQz',
  );

  assert.equal(resolveBrowserAssetUrl('/src/assets/images/missing.jpg', 'file:', embedded), null);
  assert.equal(resolveBrowserAssetUrl('/api/assets/file/123', 'file:', embedded), null);
  assert.equal(resolveBrowserAssetUrl('data:image/jpeg;base64,abc', 'file:'), 'data:image/jpeg;base64,abc');
  assert.equal(resolveBrowserAssetUrl('blob:null/uuid', 'file:'), 'blob:null/uuid');
  assert.equal(resolveBrowserAssetUrl('https://example.com/a.jpg', 'file:'), 'https://example.com/a.jpg');
  assert.equal(resolveBrowserAssetUrl('/src/assets/images/foo.jpg', 'http:'), '/src/assets/images/foo.jpg');
  assert.equal(resolveBrowserAssetUrl(null, 'file:'), null);
});

test('decodeDataUriToArrayBuffer decodes base64 embedded audio cleanly', () => {
  const buf = decodeDataUriToArrayBuffer('data:audio/mpeg;base64,SUQz');
  assert.ok(buf);
  assert.equal(Buffer.from(buf).toString('ascii'), 'ID3');
  assert.equal(decodeDataUriToArrayBuffer('not-a-data-uri'), null);
});
