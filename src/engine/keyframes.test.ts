import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReactiveBindings,
  computeBeatReactiveState,
  evaluateCubicBezier,
  evaluateEasing,
  evaluateKeyframes,
  evaluateSpring,
} from './keyframes';
import type { KeyframePoint } from '../schema/projectSchema';

test('evaluateEasing handles linear, expo_out, cubic_in_out, cubic-bezier, and spring boundaries', () => {
  assert.equal(evaluateEasing(0, 'linear'), 0);
  assert.equal(evaluateEasing(0.5, 'linear'), 0.5);
  assert.equal(evaluateEasing(1, 'linear'), 1);

  assert.equal(evaluateEasing(0, 'expo_out'), 0);
  assert.ok(evaluateEasing(0.3, 'expo_out') > 0.85);
  assert.equal(evaluateEasing(1, 'expo_out'), 1);

  assert.equal(evaluateEasing(0.5, 'cubic_in_out'), 0.5);
  assert.ok(evaluateCubicBezier(0.5, 0.25, 0.1, 0.25, 1.0) > 0.7);

  // Underdamped spring overshoots slightly or settles smoothly to exact 1.0
  assert.equal(evaluateSpring(0, 240, 18), 0);
  assert.equal(evaluateSpring(1, 240, 18), 1);
  const midSpring = evaluateEasing(0.35, 'spring(240, 18)');
  assert.ok(Number.isFinite(midSpring) && midSpring > 0.5);
});

test('evaluateKeyframes interpolates purely in seconds independent of FPS', () => {
  const points: KeyframePoint[] = [
    { timeSec: 0, value: 0.8, easing: 'linear' },
    { timeSec: 2, value: 1.2, easing: 'expo_out' },
    { timeSec: 4, value: 1.0, easing: 'linear' },
  ];

  assert.equal(evaluateKeyframes(points, -0.5, 99), 0.8);
  assert.ok(Math.abs(evaluateKeyframes(points, 1.0, 99) - 1.0) < 1e-6);
  assert.equal(evaluateKeyframes(points, 5.0, 99), 1.0);
  assert.equal(evaluateKeyframes([], 1.0, 42), 42);
});

test('computeBeatReactiveState and applyReactiveBindings produce deterministic beat pulses', () => {
  const bpm = 120; // 0.5s per beat
  const onBeat = computeBeatReactiveState(1.0, bpm);
  const offBeat = computeBeatReactiveState(1.25, bpm);

  assert.ok(onBeat.beatPulse > 0.95);
  assert.ok(offBeat.beatPulse < onBeat.beatPulse);
  assert.ok(onBeat.bassEnergy >= 0 && onBeat.bassEnergy <= 1);

  const modulated = applyReactiveBindings(
    1.0,
    'transform.scale',
    [{ property: 'transform.scale', source: 'audio.beatPulse', amount: 0.1 }],
    onBeat,
  );
  assert.ok(modulated > 1.09 && modulated <= 1.11);
});
