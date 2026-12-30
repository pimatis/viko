/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	clampWhiteBalanceValue,
	getActiveWhiteBalancePresetId,
	getWhiteBalancePreset,
	WHITE_BALANCE_PRESETS,
	WHITE_BALANCE_PRESET_TOLERANCE,
	whiteBalancePresetMatches,
	type WhiteBalancePresetId
} from './white-balance';

describe('white balance presets', () => {
	test('lists the five presets in a stable order with labels', () => {
		expect(WHITE_BALANCE_PRESETS.map((preset) => preset.id)).toEqual([
			'daylight',
			'cloudy',
			'tungsten',
			'fluorescent',
			'shade'
		]);
		expect(new Set(WHITE_BALANCE_PRESETS.map((preset) => preset.labelKey)).size).toBe(5);
		for (const id of ['daylight', 'cloudy', 'tungsten', 'fluorescent', 'shade'] as const) {
			expect(getWhiteBalancePreset(id)?.id).toBe(id);
			expect(getActiveWhiteBalancePresetId(getWhiteBalancePreset(id)!)).toBe(id);
		}
		expect(getWhiteBalancePreset('unknown')).toBeNull();
	});

	test('every preset keeps temperature and tint inside the slider range', () => {
		for (const preset of WHITE_BALANCE_PRESETS) {
			expect(preset.temperature).toBeGreaterThanOrEqual(-100);
			expect(preset.temperature).toBeLessThanOrEqual(100);
			expect(preset.tint).toBeGreaterThanOrEqual(-100);
			expect(preset.tint).toBeLessThanOrEqual(100);
		}
	});

	test('presets express the intended colour temperature and tint', () => {
		const daylight = getWhiteBalancePreset('daylight')!;
		const cloudy = getWhiteBalancePreset('cloudy')!;
		const tungsten = getWhiteBalancePreset('tungsten')!;
		const fluorescent = getWhiteBalancePreset('fluorescent')!;
		const shade = getWhiteBalancePreset('shade')!;

		expect(daylight.temperature).toBe(0);
		expect(daylight.tint).toBe(0);
		// Cloudy and shade need warmth; shade is the warmest.
		expect(cloudy.temperature).toBeGreaterThan(daylight.temperature);
		expect(shade.temperature).toBeGreaterThan(cloudy.temperature);
		// Tungsten needs the strongest cool correction.
		expect(tungsten.temperature).toBeLessThan(0);
		expect(tungsten.temperature).toBeLessThan(fluorescent.temperature);
		// Fluorescent needs the strongest magenta tint to cancel a green cast.
		expect(fluorescent.tint).toBeGreaterThan(0);
		expect(fluorescent.tint).toBeGreaterThan(cloudy.tint);
		expect(shade.tint).toBeGreaterThan(tungsten.tint);
	});

	test('every preset is distinct on the temperature and tint pair', () => {
		const signatures = new Set(
			WHITE_BALANCE_PRESETS.map((preset) => `${preset.temperature}:${preset.tint}`)
		);
		expect(signatures.size).toBe(WHITE_BALANCE_PRESETS.length);
	});

	test('clamps non-finite and out-of-range values to the slider range', () => {
		expect(clampWhiteBalanceValue(140)).toBe(100);
		expect(clampWhiteBalanceValue(-140)).toBe(-100);
		expect(clampWhiteBalanceValue(Number.NaN)).toBe(0);
		expect(clampWhiteBalanceValue(undefined)).toBe(0);
		expect(clampWhiteBalanceValue(-38)).toBe(-38);
	});

	test('matches each preset within tolerance and rejects slider-sized edits', () => {
		for (const preset of WHITE_BALANCE_PRESETS) {
			expect(whiteBalancePresetMatches(preset, preset)).toBe(true);
			expect(
				whiteBalancePresetMatches(preset, {
					temperature: preset.temperature + WHITE_BALANCE_PRESET_TOLERANCE * 0.8,
					tint: preset.tint - WHITE_BALANCE_PRESET_TOLERANCE * 0.8
				})
			).toBe(true);
			// A single slider step moves away from the preset.
			expect(
				getActiveWhiteBalancePresetId({
					temperature: preset.temperature + 1,
					tint: preset.tint
				})
			).not.toBe(preset.id);
			expect(
				getActiveWhiteBalancePresetId({
					temperature: preset.temperature,
					tint: preset.tint + 1
				})
			).not.toBe(preset.id);
		}
		expect(
			whiteBalancePresetMatches(getWhiteBalancePreset('cloudy')!, {
				temperature: 18 + WHITE_BALANCE_PRESET_TOLERANCE * 2,
				tint: 4
			})
		).toBe(false);
	});

	test('reports the active preset for saved values and custom values select none', () => {
		expect(getActiveWhiteBalancePresetId(undefined)).toBe('daylight');
		expect(getActiveWhiteBalancePresetId({ temperature: 0, tint: 0 })).toBe('daylight');
		expect(getActiveWhiteBalancePresetId({ temperature: -38, tint: 2 })).toBe('tungsten');
		expect(getActiveWhiteBalancePresetId({ temperature: -14, tint: 22 })).toBe('fluorescent');
		expect(getActiveWhiteBalancePresetId({ temperature: 30, tint: 8 })).toBe('shade');

		// A pair between presets is custom rather than a false match.
		expect(getActiveWhiteBalancePresetId({ temperature: 5, tint: 14 })).toBeNull();
		// Only temperature without tint is not a preset unless it matches one.
		expect(getActiveWhiteBalancePresetId({ temperature: 18 })).toBeNull();
		// Non-finite values fall back to neutral, matching daylight.
		expect(
			getActiveWhiteBalancePresetId({
				temperature: Number.NaN,
				tint: Number.POSITIVE_INFINITY
			})
		).toBe('daylight');
	});

	test('unknown preset ids never match an active preset', () => {
		const ids: WhiteBalancePresetId[] = ['daylight', 'cloudy', 'tungsten', 'fluorescent', 'shade'];
		for (const id of ids) expect(getWhiteBalancePreset(id)).not.toBeNull();
		expect(getWhiteBalancePreset('')).toBeNull();
		expect(getWhiteBalancePreset('tungsten ')).toBeNull();
	});
});
