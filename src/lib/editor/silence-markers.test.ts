/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { SilenceRange } from './silence';
import { planSilenceMarkers } from './silence-markers';

describe('silence marker planning', () => {
	test('marks both boundaries of each silence on the timeline', () => {
		const ranges: SilenceRange[] = [
			{ start: 0.5, end: 1.2 },
			{ start: 2, end: 2.8 }
		];
		const plan = planSilenceMarkers(ranges, { startTime: 10, duration: 5 }, 30);

		expect(plan.rangeCount).toBe(2);
		expect(plan.markerCount).toBe(4);
		expect(plan.times).toEqual([10.5, 11.2, 12, 12.8]);
	});

	test('accounts for sourceStart and speed when mapping to timeline time', () => {
		const ranges: SilenceRange[] = [{ start: 1, end: 2 }];
		const plan = planSilenceMarkers(
			ranges,
			{ startTime: 4, duration: 4, sourceStart: 0.5, speed: 2 },
			20
		);

		// (1 - 0.5) / 2 = 0.25 after clip start, (2 - 0.5) / 2 = 0.75 after clip start
		expect(plan.times).toEqual([4.25, 4.75]);
	});

	test('clamps ranges that cross clip edges and skips ranges outside the clip', () => {
		const ranges: SilenceRange[] = [
			{ start: 0, end: 0.5 },
			{ start: 1, end: 5 },
			{ start: 6, end: 7 }
		];
		const plan = planSilenceMarkers(
			ranges,
			{ startTime: 5, duration: 3, sourceStart: 0.4 },
			30
		);

		// first becomes 5..5.1, middle starts at 5.6 and ends at the clip end 8, last is outside
		expect(plan.times).toEqual([5, 5.1, 5.6, 8]);
		expect(plan.rangeCount).toBe(2);
	});

	test('rounds boundaries to frames and deduplicates coincident markers', () => {
		const ranges: SilenceRange[] = [
			{ start: 0.01, end: 0.02 },
			{ start: 0.02, end: 1 }
		];
		const plan = planSilenceMarkers(ranges, { startTime: 0, duration: 2 }, 100);

		// both ranges meet at 0.02; the shared boundary appears once
		expect(plan.times).toEqual([0.01, 0.02, 1]);
		expect(plan.markerCount).toBe(3);
	});

	test('drops silences shorter than one frame after rounding', () => {
		const ranges: SilenceRange[] = [{ start: 0.5, end: 0.505 }];
		const plan = planSilenceMarkers(ranges, { startTime: 0, duration: 2 }, 30);

		expect(plan.times).toEqual([]);
		expect(plan.rangeCount).toBe(0);
		expect(plan.markerCount).toBe(0);
	});

	test('returns no markers for an empty scan and leaves input intact', () => {
		const ranges: SilenceRange[] = [];
		const plan = planSilenceMarkers(ranges, { startTime: 2, duration: 3 }, 24);

		expect(plan).toEqual({ times: [], rangeCount: 0, markerCount: 0 });
	});

});
