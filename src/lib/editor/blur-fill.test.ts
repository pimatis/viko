/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_BLUR_FILL_SETTINGS,
	BLUR_FILL_DARKEN_ALPHA,
	BLUR_FILL_DEFAULT_STRENGTH,
	BLUR_FILL_OVERSCAN,
	BLUR_FILL_RADIUS_RATIO,
	clampBlurFillStrength,
	getBlurFillBlurRadius,
	getBlurFillCoverRect,
	getBlurFillSettings
} from './blur-fill';

describe('blur fill settings', () => {
	test('defaults to disabled with a usable strength', () => {
		expect(DEFAULT_BLUR_FILL_SETTINGS).toEqual({
			enabled: false,
			strength: BLUR_FILL_DEFAULT_STRENGTH
		});
		expect(BLUR_FILL_DARKEN_ALPHA).toBeGreaterThan(0);
		expect(BLUR_FILL_DARKEN_ALPHA).toBeLessThan(1);
	});

	test('reads stored project fields and defaults older projects to disabled', () => {
		expect(getBlurFillSettings(undefined)).toEqual({
			enabled: false,
			strength: BLUR_FILL_DEFAULT_STRENGTH
		});
		expect(getBlurFillSettings({})).toEqual({ enabled: false, strength: BLUR_FILL_DEFAULT_STRENGTH });
		expect(getBlurFillSettings({ blurFillEnabled: true, blurFillStrength: 80 })).toEqual({
			enabled: true,
			strength: 80
		});
		expect(getBlurFillSettings({ blurFillEnabled: true, blurFillStrength: 500 })).toEqual({
			enabled: true,
			strength: 100
		});
		expect(getBlurFillSettings({ blurFillEnabled: false, blurFillStrength: -5 })).toEqual({
			enabled: false,
			strength: 0
		});
	});

	test('clamps strength into 0..100 and falls back for invalid input', () => {
		expect(clampBlurFillStrength(-20)).toBe(0);
		expect(clampBlurFillStrength(150)).toBe(100);
		expect(clampBlurFillStrength(37.5)).toBe(37.5);
		expect(clampBlurFillStrength(undefined)).toBe(BLUR_FILL_DEFAULT_STRENGTH);
		expect(clampBlurFillStrength(Number.NaN)).toBe(BLUR_FILL_DEFAULT_STRENGTH);
		expect(clampBlurFillStrength('60')).toBe(BLUR_FILL_DEFAULT_STRENGTH);
		expect(clampBlurFillStrength(undefined, 25)).toBe(25);
	});
});

describe('blur fill blur radius scaling', () => {
	test('scales linearly with strength and is zero at zero strength', () => {
		expect(getBlurFillBlurRadius(0, 1080, 1920)).toBe(0);
		expect(getBlurFillBlurRadius(25, 1080, 1920)).toBeCloseTo(
			getBlurFillBlurRadius(50, 1080, 1920) / 2,
			5
		);
		expect(getBlurFillBlurRadius(100, 1080, 1920)).toBeCloseTo(
			getBlurFillBlurRadius(50, 1080, 1920) * 2,
			5
		);
	});

	test('uses the frame short edge, so portrait and landscape match', () => {
		expect(getBlurFillBlurRadius(50, 1080, 1920)).toBeCloseTo(1080 * BLUR_FILL_RADIUS_RATIO * 0.5, 5);
		expect(getBlurFillBlurRadius(50, 1920, 1080)).toBeCloseTo(1080 * BLUR_FILL_RADIUS_RATIO * 0.5, 5);
	});

	test('scales with output resolution so preview and export look alike', () => {
		const preview = getBlurFillBlurRadius(50, 360, 640);
		const export1080 = getBlurFillBlurRadius(50, 1080, 1920);
		const export4k = getBlurFillBlurRadius(50, 2160, 3840);
		expect(export1080).toBeCloseTo(preview * 3, 5);
		expect(export4k).toBeCloseTo(export1080 * 2, 5);
	});

	test('returns zero for degenerate frames and clamps out-of-range strength', () => {
		expect(getBlurFillBlurRadius(50, 0, 0)).toBe(0);
		expect(getBlurFillBlurRadius(50, -100, 200)).toBe(0);
		expect(getBlurFillBlurRadius(50, Number.NaN, 200)).toBe(0);
		expect(getBlurFillBlurRadius(250, 1000, 1000)).toBeCloseTo(
			getBlurFillBlurRadius(100, 1000, 1000),
			5
		);
	});
});

describe('blur fill cover rect', () => {
	test('letterboxes a 16:9 image into a 9:16 frame by covering and cropping', () => {
		const rect = getBlurFillCoverRect(1920, 1080, 1080, 1920);
		expect(rect.width / rect.height).toBeCloseTo(1920 / 1080, 5);
		expect(rect.x).toBeLessThanOrEqual(0);
		expect(rect.y).toBeLessThanOrEqual(0);
		expect(rect.x + rect.width).toBeGreaterThanOrEqual(1080);
		expect(rect.y + rect.height).toBeGreaterThanOrEqual(1920);
		expect(rect.x + rect.width / 2).toBeCloseTo(540, 5);
		expect(rect.y + rect.height / 2).toBeCloseTo(960, 5);
	});

	test('covers with the requested overscan margin on both axes', () => {
		const exact = getBlurFillCoverRect(1920, 1080, 1920, 1080, 1);
		expect(exact).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
		const grown = getBlurFillCoverRect(1920, 1080, 1920, 1080);
		expect(grown.width).toBeCloseTo(1920 * BLUR_FILL_OVERSCAN, 5);
		expect(grown.height).toBeCloseTo(1080 * BLUR_FILL_OVERSCAN, 5);
		expect(grown.x).toBeLessThan(0);
		expect(grown.y).toBeLessThan(0);
	});

	test('landscape frame with portrait media also covers the full frame', () => {
		const rect = getBlurFillCoverRect(1080, 1920, 1920, 1080);
		expect(rect.width).toBeGreaterThanOrEqual(1920);
		expect(rect.height).toBeGreaterThanOrEqual(1080);
		expect(rect.x).toBeLessThanOrEqual(0);
		expect(rect.y).toBeLessThanOrEqual(0);
	});

	test('keeps a square frame centred and falls back safely on bad input', () => {
		const square = getBlurFillCoverRect(800, 800, 1000, 1000);
		expect(square.width).toBeCloseTo(1000 * BLUR_FILL_OVERSCAN, 5);
		expect(square.x).toBeCloseTo((1000 - square.width) / 2, 5);
		expect(getBlurFillCoverRect(0, 0, 500, 500)).toMatchObject({
			width: 500 * BLUR_FILL_OVERSCAN,
			height: 500 * BLUR_FILL_OVERSCAN
		});
		expect(getBlurFillCoverRect(100, 100, 0, 500)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
		const fallback = getBlurFillCoverRect(100, 100, 500, 500, 0.5);
		expect(fallback.width).toBeCloseTo(500 * BLUR_FILL_OVERSCAN, 5);
	});
});
