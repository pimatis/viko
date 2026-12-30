/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_PREVIEW_PLAYBACK_SPEED,
	PREVIEW_PLAYBACK_SPEEDS,
	combinePreviewPlaybackRate,
	formatPreviewPlaybackSpeed,
	parsePreviewPlaybackSpeed,
	previewSpeedToRate,
	rateToPreviewSpeed
} from './preview-playback';

describe('preview playback speed options', () => {
	test('offers the transport speeds and defaults to 1x', () => {
		expect(PREVIEW_PLAYBACK_SPEEDS).toContain(0.5);
		expect(PREVIEW_PLAYBACK_SPEEDS).toContain(1);
		expect(PREVIEW_PLAYBACK_SPEEDS).toContain(1.5);
		expect(PREVIEW_PLAYBACK_SPEEDS).toContain(2);
		expect(DEFAULT_PREVIEW_PLAYBACK_SPEED).toBe(1);
	});

	test('parses selector values with plain numbers, x and × suffixes', () => {
		expect(parsePreviewPlaybackSpeed(0.5)).toBe(0.5);
		expect(parsePreviewPlaybackSpeed(1)).toBe(1);
		expect(parsePreviewPlaybackSpeed(1.5)).toBe(1.5);
		expect(parsePreviewPlaybackSpeed(2)).toBe(2);
		expect(parsePreviewPlaybackSpeed('0.5x')).toBe(0.5);
		expect(parsePreviewPlaybackSpeed(' 1.5X ')).toBe(1.5);
		expect(parsePreviewPlaybackSpeed('2×')).toBe(2);
	});

	test('rejects unsupported or malformed values', () => {
		expect(parsePreviewPlaybackSpeed(3)).toBeNull();
		expect(parsePreviewPlaybackSpeed('3x')).toBeNull();
		expect(parsePreviewPlaybackSpeed('fast')).toBeNull();
		expect(parsePreviewPlaybackSpeed('')).toBeNull();
		expect(parsePreviewPlaybackSpeed('x')).toBeNull();
		expect(parsePreviewPlaybackSpeed(Number.NaN)).toBeNull();
		expect(parsePreviewPlaybackSpeed(null)).toBeNull();
		expect(parsePreviewPlaybackSpeed(undefined)).toBeNull();
		expect(parsePreviewPlaybackSpeed({ speed: 2 })).toBeNull();
	});
});

describe('preview speed to playback ratio', () => {
	test('maps known speeds to their timeline and media ratio', () => {
		expect(previewSpeedToRate('0.5x')).toBe(0.5);
		expect(previewSpeedToRate('1x')).toBe(1);
		expect(previewSpeedToRate('1.5x')).toBe(1.5);
		expect(previewSpeedToRate('2x')).toBe(2);
		expect(previewSpeedToRate(0.25)).toBe(0.25);
	});

	test('falls back to 1x for unknown values so playback never stalls', () => {
		expect(previewSpeedToRate('0x')).toBe(1);
		expect(previewSpeedToRate('bogus')).toBe(1);
		expect(previewSpeedToRate(Number.POSITIVE_INFINITY)).toBe(1);
	});

	test('normalizes signed shuttle rates for display', () => {
		expect(rateToPreviewSpeed(-2)).toBe(2);
		expect(rateToPreviewSpeed(1.5)).toBe(1.5);
		expect(rateToPreviewSpeed(0)).toBe(1);
		expect(rateToPreviewSpeed(Number.NaN)).toBe(1);
		expect(formatPreviewPlaybackSpeed(-2)).toBe('2x');
		expect(formatPreviewPlaybackSpeed(1.5)).toBe('1.5x');
		expect(formatPreviewPlaybackSpeed(1)).toBe('1x');
	});
});

describe('effective media playback rate', () => {
	test('multiplies preview speed by clip speed without changing either input', () => {
		expect(combinePreviewPlaybackRate(2, 1)).toBe(2);
		expect(combinePreviewPlaybackRate(0.5, 0.5)).toBe(0.25);
		expect(combinePreviewPlaybackRate(2, 2)).toBe(4);
		expect(combinePreviewPlaybackRate(1.5, 0.5)).toBe(0.75);
	});

	test('keeps backward shuttle signed and defaults missing factors to 1x', () => {
		expect(combinePreviewPlaybackRate(-2, 1.5)).toBe(-3);
		expect(combinePreviewPlaybackRate(Number.NaN, 2)).toBe(2);
		expect(combinePreviewPlaybackRate(2, Number.NaN)).toBe(2);
		expect(combinePreviewPlaybackRate(2)).toBe(2);
	});
});
