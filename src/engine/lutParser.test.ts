import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_LUTS, getBuiltInLut, parseCubeLut, sampleLut3D } from './lutParser';
import { DEFAULT_CUSTOM_WGSL, validateWgslSyntax } from './webgpuRenderer';

describe('src/engine/lutParser & webgpuRenderer', () => {
  it('parses valid Adobe .cube 3D LUT and interpolates accurately', () => {
    const identityCube = [
      'TITLE "Identity 2x2x2"',
      'LUT_3D_SIZE 2',
      '0.0 0.0 0.0',
      '1.0 0.0 0.0',
      '0.0 1.0 0.0',
      '1.0 1.0 0.0',
      '0.0 0.0 1.0',
      '1.0 0.0 1.0',
      '0.0 1.0 1.0',
      '1.0 1.0 1.0',
    ].join('\n');

    const parsed = parseCubeLut(identityCube);
    assert.equal(parsed.title, 'Identity 2x2x2');
    assert.equal(parsed.size, 2);

    const [r, g, b] = sampleLut3D(parsed, 0.25, 0.5, 0.75);
    assert.ok(Math.abs(r - 0.25) < 1e-4);
    assert.ok(Math.abs(g - 0.5) < 1e-4);
    assert.ok(Math.abs(b - 0.75) < 1e-4);
  });

  it('loads all 4 built-in studio 3D LUT presets cleanly', () => {
    assert.equal(BUILTIN_LUTS.length, 4);
    for (const preset of BUILTIN_LUTS) {
      const lut = getBuiltInLut(preset.id);
      assert.ok(lut);
      const [r, g, b] = sampleLut3D(lut, 0.6, 0.4, 0.3);
      assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
    }
  });

  it('validates default WGSL shader and reports exact line/column for invalid WGSL', () => {
    const ok = validateWgslSyntax(DEFAULT_CUSTOM_WGSL);
    assert.equal(ok.ok, true);
    assert.equal(ok.errors.length, 0);

    const broken = validateWgslSyntax('@fragment\nfn fs_main() {\n  let c = vec3(1.0, 0.0, 0.0);\n');
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((e) => e.line === 3 && e.message.includes('GLSL token')));
    assert.ok(broken.errors.some((e) => e.message.includes('Unclosed delimiter')));
  });
});
