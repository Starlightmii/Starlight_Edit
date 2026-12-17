import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MasterGradeSchema } from '../schema/projectSchema';
import { BUILTIN_LUTS } from '../engine/lutParser';
import { CINEMA_COLOR_LOOKS, buildResetColorGrade } from './colorLooks';

describe('colorLooks', () => {
  it('defines 6 unique calibrated cinema color grading presets matching MasterGradeSchema', () => {
    assert.equal(CINEMA_COLOR_LOOKS.length, 6);
    const ids = new Set(CINEMA_COLOR_LOOKS.map((l) => l.id));
    assert.equal(ids.size, 6);
    const validLutIds = new Set(BUILTIN_LUTS.map((l) => l.id));

    for (const look of CINEMA_COLOR_LOOKS) {
      const parsed = MasterGradeSchema.safeParse(look.grade);
      assert.equal(parsed.success, true, `Look "${look.id}" failed MasterGradeSchema validation`);
      if (look.grade.lutAssetId !== null) {
        assert.equal(
          validLutIds.has(look.grade.lutAssetId),
          true,
          `Look "${look.id}" references unknown built-in LUT "${look.grade.lutAssetId}"`,
        );
      }
      assert.ok(look.swatchGradient.includes('linear-gradient'));
    }
  });

  it('buildResetColorGrade returns a valid default neutral MasterGrade', () => {
    const reset = buildResetColorGrade();
    const parsed = MasterGradeSchema.safeParse(reset);
    assert.equal(parsed.success, true);
    assert.equal(reset.lutAssetId, null);
    assert.equal(reset.exposure, 0);
    assert.deepEqual(reset.lift, { r: 0, g: 0, b: 0 });
  });
});
