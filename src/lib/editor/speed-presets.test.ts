/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	clampSpeedPreset,
	getConstantClipSpeed,
	isSpeedPresetActive,
	MAX_RAMP_SPEED,
	MIN_RAMP_SPEED,
	QUICK_SPEED_PRESETS
} from './speed-presets';
import type { Clip, Keyframe } from './timeline';

function speedKeyframe(time: number, value: number): Keyframe {
	return { id: `speed-${time}-${value}`, time, property: 'speed', value, easing: 'linear' };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 0,
		duration: 10,
		...overrides
	};
}

describe('quick speed presets', () => {
	test('lists the five single-click presets in order', () => {
		expect(QUICK_SPEED_PRESETS).toEqual([0.25, 0.5, 1, 2, 4]);
		for (const preset of QUICK_SPEED_PRESETS) {
			expect(preset).toBeGreaterThanOrEqual(MIN_RAMP_SPEED);
			expect(preset).toBeLessThanOrEqual(MAX_RAMP_SPEED);
		}
	});

	test('clamps speeds to the editor range and rejects non-finite input', () => {
		expect(clampSpeedPreset(0.01)).toBe(MIN_RAMP_SPEED);
		expect(clampSpeedPreset(20)).toBe(MAX_RAMP_SPEED);
		expect(clampSpeedPreset(Number.NaN)).toBe(1);
		expect(clampSpeedPreset(0.25)).toBe(0.25);
		expect(clampSpeedPreset(8)).toBe(8);
	});

	test('detects the active preset with a small tolerance', () => {
		expect(isSpeedPresetActive(2, 2)).toBe(true);
		expect(isSpeedPresetActive(2.004, 2)).toBe(true);
		expect(isSpeedPresetActive(2.01, 2)).toBe(false);
		expect(isSpeedPresetActive(0.25, 0.25)).toBe(true);
		expect(isSpeedPresetActive(null, 1)).toBe(false);
		expect(isSpeedPresetActive(undefined, 1)).toBe(false);
		expect(isSpeedPresetActive(Number.NaN, 1)).toBe(false);
	});

	test('only reports a constant speed for curve-free or flat-curve clips', () => {
		expect(getConstantClipSpeed(makeClip())).toBe(1);
		expect(getConstantClipSpeed(makeClip({ speed: 2 }))).toBe(2);
		expect(
			getConstantClipSpeed(
				makeClip({
					keyframes: [speedKeyframe(0, 0.5), speedKeyframe(10, 0.5)]
				})
			)
		).toBe(0.5);
		expect(
			getConstantClipSpeed(
				makeClip({
					keyframes: [speedKeyframe(0, 0.5), speedKeyframe(10, 1.5)]
				})
			)
		).toBeNull();
	});
});
