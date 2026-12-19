import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildNativeFfmpegArgs,
  probeNativeCapabilities,
  resolveAssetTypeFromFilename,
  resolveConfinedPath,
  sanitizeFilename,
  saveUploadedProjectAsset,
  selectEncoder,
} from './nativeBackend';

describe('server/nativeBackend', () => {
  it('selects optimal hardware encoder or falls back cleanly to libx264', () => {
    assert.equal(selectEncoder('auto', ['libx264', 'h264_nvenc']), 'h264_nvenc');
    assert.equal(selectEncoder('auto', ['h264_vaapi', 'libx264']), 'h264_vaapi');
    assert.equal(selectEncoder('auto', ['libx264']), 'libx264');
    assert.equal(selectEncoder('h264_nvenc', ['libx264']), 'libx264');
    assert.equal(selectEncoder('libx264', ['h264_nvenc', 'libx264']), 'libx264');
  });

  it('builds safe FFmpeg arg arrays without shell metacharacters', () => {
    const args = buildNativeFfmpegArgs(
      {
        projectId: 'demo-proj',
        width: 1920,
        height: 1080,
        fps: 60,
        durationSec: 5.5,
        encoder: 'h264_nvenc',
        targetLufs: -14,
      },
      'h264_nvenc',
      '/tmp/out.mp4',
    );
    assert.ok(args.includes('h264_nvenc'));
    assert.ok(args.includes('testsrc2=size=1920x1080:rate=60:duration=5.50'));
    assert.ok(args.some((a) => a.includes('loudnorm=I=-14.0')));
    assert.equal(args[args.length - 1], '/tmp/out.mp4');
  });

  it('prevents path traversal outside confined workspace root', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'staredit-sec-'));
    try {
      const okPath = resolveConfinedPath(tmpRoot, 'proj1', 'assets', 'hero.png');
      assert.ok(okPath.startsWith(tmpRoot));

      assert.throws(() => {
        resolveConfinedPath(tmpRoot, '..', '..', 'etc', 'passwd');
      }, /Path traversal/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('sanitizes filenames and validates allowlisted media & LUT extensions across OSes', () => {
    assert.equal(sanitizeFilename('../../my cool lut!.cube'), 'my_cool_lut_.cube');
    assert.equal(sanitizeFilename('C:\\fakepath\\CON.wav'), 'file_CON.wav');
    assert.equal(sanitizeFilename('nul.'), 'file_nul');
    assert.equal(sanitizeFilename('com1.mp3'), 'file_com1.mp3');
    assert.equal(sanitizeFilename('hero clip.. '), 'hero_clip');
    assert.equal(resolveAssetTypeFromFilename('kodak.cube'), 'lut3d');
    assert.equal(resolveAssetTypeFromFilename('hero.glb'), 'gltf');
    assert.equal(resolveAssetTypeFromFilename('clip.mp4'), 'video');
    assert.equal(resolveAssetTypeFromFilename('malware.sh'), null);
  });

  it('saves uploaded .cube 3D LUT inside project assets directory', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'staredit-upload-'));
    try {
      const cubeText = 'TITLE "Test LUT"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
      const result = saveUploadedProjectAsset(tmpRoot, {
        projectId: 'test-proj',
        filename: 'cinema_grade.cube',
        dataBase64: Buffer.from(cubeText, 'utf8').toString('base64'),
      });
      assert.equal(result.type, 'lut3d');
      assert.equal(result.filename, 'cinema_grade.cube');
      assert.ok(result.textContent?.includes('LUT_3D_SIZE 2'));
      assert.ok(fs.existsSync(path.join(tmpRoot, 'test-proj', 'assets', 'cinema_grade.cube')));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('verifies native capabilities and filters non-functional hardware encoders cleanly', async () => {
    const caps = await probeNativeCapabilities(process.cwd());
    assert.equal(typeof caps.ffmpegAvailable, 'boolean');
    assert.ok(Array.isArray(caps.availableEncoders));
    if (caps.ffmpegAvailable) {
      assert.ok(caps.availableEncoders.includes(caps.recommendedEncoder) || caps.recommendedEncoder === 'libx264');
    }
  });
});
