/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	blackRangeMarkerTimes,
	clampBlackThreshold,
	clampMinBlackDuration,
	DEFAULT_BLACK_THRESHOLD,
	DEFAULT_MIN_BLACK_DURATION,
	detectBlackRanges,
	detectBlackRuns,
	filterBlackRanges,
	frameLuminance,
	isBlackLuminance,
	mapSourceBlackRanges,
	mergeBlackRanges,
	MAX_BLACK_DURATION,
	MAX_BLACK_THRESHOLD,
	MIN_BLACK_DURATION,
	MIN_BLACK_THRESHOLD,
	type BlackFrameSample
} from './black-frames';

const sample = (time: number, luminance: number): BlackFrameSample => ({ time, luminance });

describe('black frame luminance and thresholds', () => {
	test('averages Rec.709 luminance from RGBA pixels', () => {
		const white = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]);
		const black = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
		const red = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]);

		expect(frameLuminance(white, 2, 1)).toBeCloseTo(1, 6);
		expect(frameLuminance(black, 2, 1)).toBeCloseTo(0, 6);
		expect(frameLuminance(red, 3, 1)).toBeCloseTo(0.2126 / 3, 6);
	});

	test('clamps threshold and minimum duration into their legal ranges', () => {
		expect(clampBlackThreshold(0)).toBe(MIN_BLACK_THRESHOLD);
		expect(clampBlackThreshold(100)).toBe(MAX_BLACK_THRESHOLD);
		expect(clampBlackThreshold(Number.NaN)).toBe(DEFAULT_BLACK_THRESHOLD);
		expect(clampBlackThreshold(0.2)).toBe(0.2);

		expect(clampMinBlackDuration(0)).toBe(MIN_BLACK_DURATION);
		expect(clampMinBlackDuration(99)).toBe(MAX_BLACK_DURATION);
		expect(clampMinBlackDuration(Number.NaN)).toBe(DEFAULT_MIN_BLACK_DURATION);
		expect(clampMinBlackDuration(1)).toBe(1);
	});

	test('treats luminance at or below the threshold as black', () => {
		expect(isBlackLuminance(0.05, 0.1)).toBe(true);
		expect(isBlackLuminance(0.1, 0.1)).toBe(true);
		expect(isBlackLuminance(0.11, 0.1)).toBe(false);
		expect(isBlackLuminance(Number.NaN, 0.1)).toBe(false);
	});
});

describe('black frame interval helpers', () => {
	test('groups consecutive black samples into runs', () => {
		const samples = [
			sample(0, 0.5),
			sample(0.1, 0.02),
			sample(0.2, 0.03),
			sample(0.3, 0.5),
			sample(0.4, 0)
		];
		expect(detectBlackRuns(samples, 0.1)).toEqual([
			{ startIndex: 1, endIndex: 2 },
			{ startIndex: 4, endIndex: 4 }
		]);
	});

	test('merges overlapping and touching ranges without mutating input', () => {
		const input = [
			{ start: 2, end: 3 },
			{ start: 0, end: 1 },
			{ start: 1, end: 2.5 }
		];
		const merged = mergeBlackRanges(input);

		expect(merged).toEqual([{ start: 0, end: 3 }]);
		expect(input).toEqual([
			{ start: 2, end: 3 },
			{ start: 0, end: 1 },
			{ start: 1, end: 2.5 }
		]);
	});

	test('merges ranges only across gaps within the tolerance', () => {
		const ranges = [
			{ start: 0, end: 1 },
			{ start: 1.4, end: 2 },
			{ start: 3, end: 4 }
		];
		expect(mergeBlackRanges(ranges, 0.5)).toEqual([
			{ start: 0, end: 2 },
			{ start: 3, end: 4 }
		]);
		expect(mergeBlackRanges(ranges)).toEqual(ranges);
	});

	test('keeps ranges that meet the minimum duration', () => {
		const ranges = [
			{ start: 0, end: 0.1 },
			{ start: 1, end: 1.25 },
			{ start: 2, end: 2.3 }
		];
		expect(filterBlackRanges(ranges, 0.25)).toEqual([
			{ start: 1, end: 1.25 },
			{ start: 2, end: 2.3 }
		]);
	});

	test('detects ranges touching clip edges and filters by minimum duration', () => {
		const samples = [
			sample(0, 0.01),
			sample(0.1, 0.02),
			sample(0.2, 0.5),
			sample(0.3, 0.6),
			sample(0.4, 0.5),
			sample(0.5, 0.7),
			sample(0.6, 0.5),
			sample(0.7, 0.02),
			sample(0.8, 0.01),
			sample(0.9, 0.03)
		];
		const options = {
			threshold: 0.1,
			minDuration: 0.15,
			windowStart: 0,
			windowEnd: 1,
			sampleInterval: 0.1
		};
		const ranges = detectBlackRanges(samples, options);

		expect(ranges).toHaveLength(2);
		expect(ranges[0].start).toBeCloseTo(0, 6);
		expect(ranges[0].end).toBeCloseTo(0.15, 6);
		expect(ranges[1].start).toBeCloseTo(0.65, 6);
		expect(ranges[1].end).toBeCloseTo(1, 6);

		const stricter = detectBlackRanges(samples, { ...options, minDuration: 0.2 });
		expect(stricter).toHaveLength(1);
		expect(stricter[0].start).toBeCloseTo(0.65, 6);
	});

	test('answers differently on both sides of the brightness threshold', () => {
		const samples = [sample(0, 0.08), sample(0.1, 0.12), sample(0.2, 0.08)];
		const low = detectBlackRanges(samples, {
			threshold: 0.1,
			minDuration: 0.05,
			windowStart: 0,
			windowEnd: 0.3,
			sampleInterval: 0.1
		});
		expect(low).toHaveLength(2);
		expect(low[0].start).toBeCloseTo(0, 6);
		expect(low[0].end).toBeCloseTo(0.05, 6);
		expect(low[1].start).toBeCloseTo(0.15, 6);
		expect(low[1].end).toBeCloseTo(0.3, 6);

		const high = detectBlackRanges(samples, {
			threshold: 0.2,
			minDuration: 0.05,
			windowStart: 0,
			windowEnd: 0.3,
			sampleInterval: 0.1
		});
		expect(high).toHaveLength(1);
		expect(high[0]).toEqual({ start: 0, end: 0.3 });
	});

	test('a single black sample covers the sampled window', () => {
		expect(
			detectBlackRanges([sample(0, 0.05)], {
				threshold: 0.1,
				minDuration: 0.2,
				windowStart: 0,
				windowEnd: 0.5
			})
		).toEqual([{ start: 0, end: 0.5 }]);
	});
});

describe('black frame timeline mapping', () => {
	test('maps source ranges to both ends of a linear clip window', () => {
		const mapped = mapSourceBlackRanges(
			[
				{ start: 0, end: 1 },
				{ start: 4, end: 5 }
			],
			{ startTime: 10, duration: 5 },
			(time) => time,
			{ frameRate: 30 }
		);
		expect(mapped).toEqual([
			{ start: 10, end: 11 },
			{ start: 14, end: 15 }
		]);
	});

	test('accounts for sourceStart and speed', () => {
		const mapped = mapSourceBlackRanges(
			[{ start: 1, end: 2 }],
			{ startTime: 4, duration: 4 },
			(clipTime) => 0.5 + clipTime * 2,
			{ frameRate: 20 }
		);
		expect(mapped).toEqual([{ start: 4.25, end: 4.75 }]);
	});

	test('maps reversed playback onto the mirrored timeline range', () => {
		const mapped = mapSourceBlackRanges(
			[
				{ start: 0, end: 1 },
				{ start: 3, end: 4 }
			],
			{ startTime: 10, duration: 4 },
			(clipTime) => 4 - clipTime,
			{ frameRate: 25 }
		);
		expect(mapped).toEqual([
			{ start: 10, end: 11 },
			{ start: 13, end: 14 }
		]);
	});

	test('clamps ranges crossing the window and drops ranges outside it', () => {
		const mapped = mapSourceBlackRanges(
			[
				{ start: -1, end: 0.5 },
				{ start: 6, end: 7 }
			],
			{ startTime: 3, duration: 5 },
			(time) => time,
			{ frameRate: 30 }
		);
		expect(mapped).toEqual([{ start: 3, end: 3.5 }]);
	});

	test('rounds boundaries to frames and merges ranges that overlap', () => {
		const rounded = mapSourceBlackRanges(
			[
				{ start: 0.04, end: 0.16 },
				{ start: 0.04, end: 0.16 }
			],
			{ startTime: 0, duration: 1 },
			(time) => time,
			{ frameRate: 10 }
		);
		expect(rounded).toEqual([{ start: 0, end: 0.2 }]);

		const merged = mapSourceBlackRanges(
			[
				{ start: 0, end: 2 },
				{ start: 1, end: 3 }
			],
			{ startTime: 0, duration: 3 },
			(time) => time,
			{ frameRate: 30 }
		);
		expect(merged).toEqual([{ start: 0, end: 3 }]);
	});

	test('produces unique sorted frame-aligned marker times, keeping zero', () => {
		const times = blackRangeMarkerTimes(
			[
				{ start: 1, end: 2.5 },
				{ start: 0, end: 1 }
			],
			30
		);
		expect(times).toEqual([0, 1, 2.5]);

		const rounded = blackRangeMarkerTimes([{ start: -0.1, end: 1.01 }], 30);
		expect(rounded).toEqual([0, 1]);
	});
});
