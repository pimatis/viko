/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { CLIP_GAIN_MAX_DB, CLIP_VOLUME_MAX, planClipLoudnessGain } from './clip-loudness';
import { LOUDNESS_PRESETS } from './loudness';

function applied(measuredLufs: number, targetLufs: number) {
	const plan = planClipLoudnessGain(measuredLufs, targetLufs);
	expect(plan.status).toBe('ok');
	if (plan.status !== 'ok') throw new Error('expected an applied plan');
	return plan;
}

describe('clip loudness gain planning', () => {
	test('plans each target from a measured loudness to a matching clip volume', () => {
		expect(LOUDNESS_PRESETS.map((preset) => preset.targetLufs)).toEqual([-14, -16, -23]);
		for (const target of [-14, -16, -23]) {
			const plan = applied(-20, target);
			expect(plan.gainDb).toBeCloseTo(target - -20, 10);
			expect(plan.volume).toBeCloseTo(10 ** ((target + 20) / 20), 10);
			// applying the stored clip volume lands the clip on the target
			expect(-20 + 20 * Math.log10(plan.volume)).toBeCloseTo(target, 8);
		}
	});

	test('normalizes quiet and loud asymmetric inputs in both directions', () => {
		const boost = applied(-24, -14);
		expect(boost.gainDb).toBeCloseTo(10, 10);
		expect(boost.volume).toBeCloseTo(3.16227766, 6);

		const cut = applied(-8, -23);
		expect(cut.gainDb).toBeCloseTo(-15, 10);
		expect(cut.volume).toBeCloseTo(0.17782794, 6);

		const unity = applied(-14, -14);
		expect(unity.gainDb).toBe(0);
		expect(unity.volume).toBe(1);
	});

	test('keeps the maximum boost boundary exact and rejects anything quieter', () => {
		const maxMeasured = -14 - CLIP_GAIN_MAX_DB;
		const onBoundary = applied(maxMeasured, -14);
		expect(onBoundary.gainDb).toBeCloseTo(CLIP_GAIN_MAX_DB, 10);
		expect(onBoundary.volume).toBe(CLIP_VOLUME_MAX);

		const tooQuiet = planClipLoudnessGain(maxMeasured - 0.01, -14);
		expect(tooQuiet.status).toBe('too-quiet');
		if (tooQuiet.status !== 'too-quiet') throw new Error('expected too-quiet');
		expect(tooQuiet.requiredGainDb).toBeGreaterThan(CLIP_GAIN_MAX_DB);
		expect(tooQuiet.targetLufs).toBe(-14);
	});

	test('flags silence and unmeasurable measurements instead of inventing gain', () => {
		expect(planClipLoudnessGain(-Infinity, -14)).toEqual({
			status: 'silent',
			targetLufs: -14
		});
		expect(planClipLoudnessGain(Number.NaN, -16)).toEqual({
			status: 'unmeasurable',
			targetLufs: -16
		});
		expect(planClipLoudnessGain(Infinity, -23)).toEqual({
			status: 'unmeasurable',
			targetLufs: -23
		});
	});

	test('falls back to the default preset for an unsupported target', () => {
		// -18 is not one of the broadcast/streaming/podcast choices
		const plan = applied(-20, -18);
		expect(plan.targetLufs).toBe(-14);
		expect(plan.gainDb).toBeCloseTo(6, 10);
	});

	test('maps extremely hot input to silence below the slider floor', () => {
		const plan = applied(60, -14);
		expect(plan.gainDb).toBeLessThan(-60);
		expect(plan.volume).toBe(0);
	});
});
