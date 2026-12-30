/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	getMarqueeSelectedClipIds,
	normalizeMarqueeRect,
	type MarqueeGeometry,
	type MarqueeTrackLike
} from './timeline-marquee';

const geometry: MarqueeGeometry = {
	rulerHeight: 28,
	trackHeight: 44,
	pixelsPerSecond: 10
};

function track(
	clips: MarqueeTrackLike['clips'],
	extra: Partial<Omit<MarqueeTrackLike, 'clips'>> = {}
): MarqueeTrackLike {
	return { clips, ...extra };
}

function clip(id: string, startTime: number, duration: number) {
	return { id, startTime, duration };
}

describe('marquee rectangle normalization', () => {
	test('normalizes drags in every direction to the same positive rectangle', () => {
		const forward = normalizeMarqueeRect({ x: 10, y: 20 }, { x: 120, y: 140 });
		const backward = normalizeMarqueeRect({ x: 120, y: 140 }, { x: 10, y: 20 });
		const mixed = normalizeMarqueeRect({ x: 120, y: 20 }, { x: 10, y: 140 });
		expect(forward).toEqual({
			left: 10,
			top: 20,
			right: 120,
			bottom: 140,
			width: 110,
			height: 120
		});
		expect(backward).toEqual(forward);
		expect(mixed).toEqual(forward);
	});

	test('a zero-size drag and non-finite coordinates stay safe', () => {
		expect(normalizeMarqueeRect({ x: 50, y: 50 }, { x: 50, y: 50 })).toEqual({
			left: 50,
			top: 50,
			right: 50,
			bottom: 50,
			width: 0,
			height: 0
		});
		const sanitized = normalizeMarqueeRect(
			{ x: Number.NaN, y: 10 },
			{ x: 40, y: Number.POSITIVE_INFINITY }
		);
		expect(sanitized).toEqual({ left: 0, top: 0, right: 40, bottom: 10, width: 40, height: 10 });
	});
});

describe('marquee clip hit testing', () => {
	const tracks = [
		track([clip('a', 0, 2), clip('b', 5, 2)]),
		track([clip('c', 1, 3), clip('d', 8, 2)]),
		track([clip('e', 0, 10)])
	];

	test('selects every clip whose rectangle overlaps the marquee', () => {
		// covers clip a (0-20px) and the overlap of clip c (10-40px) on rows 1-2
		const rect = normalizeMarqueeRect({ x: 0, y: 30 }, { x: 35, y: 114 });
		expect(getMarqueeSelectedClipIds(tracks, rect, geometry)).toEqual(['a', 'c']);

		// restrict y to the first lane only: a and b, not c below
		const firstLane = normalizeMarqueeRect({ x: 0, y: 28 }, { x: 75, y: 72 });
		expect(getMarqueeSelectedClipIds(tracks, firstLane, geometry)).toEqual(['a', 'b']);
	});

	test('touching an edge without overlapping does not select the clip', () => {
		const rect = normalizeMarqueeRect({ x: 20, y: 28 }, { x: 50, y: 72 });
		// clip a ends at x=20 (touching), clip b starts at x=50 (touching)
		expect(getMarqueeSelectedClipIds(tracks, rect, geometry)).toEqual([]);
	});

	test('normalized backwards drags select the same clips', () => {
		// x 45-90 covers clip b (50-70px) and clip d (80-100px) on rows 1-2
		const rect = normalizeMarqueeRect({ x: 90, y: 114 }, { x: 45, y: 28 });
		expect(getMarqueeSelectedClipIds(tracks, rect, geometry)).toEqual(['b', 'd']);
	});

	test('locked tracks are skipped while their neighbors still select', () => {
		const withLocked = [track([clip('a', 0, 2)], { locked: true }), track([clip('c', 1, 3)])];
		const rect = normalizeMarqueeRect({ x: 0, y: 28 }, { x: 60, y: 120 });
		expect(getMarqueeSelectedClipIds(withLocked, rect, geometry)).toEqual(['c']);
	});

	test('additive base selection is preserved first and deduplicated', () => {
		const rect = normalizeMarqueeRect({ x: 0, y: 28 }, { x: 30, y: 72 });
		expect(getMarqueeSelectedClipIds(tracks, rect, geometry, { base: ['d', 'a'] })).toEqual([
			'd',
			'a'
		]);
		const rectWithSecond = normalizeMarqueeRect({ x: 45, y: 28 }, { x: 75, y: 72 });
		expect(getMarqueeSelectedClipIds(tracks, rectWithSecond, geometry, { base: ['a'] })).toEqual([
			'a',
			'b'
		]);
	});

	test('zoomed geometry changes which clips fall inside the rectangle', () => {
		const doubleZoom: MarqueeGeometry = { ...geometry, pixelsPerSecond: 20 };
		const lane = normalizeMarqueeRect({ x: 0, y: 28 }, { x: 70, y: 72 });
		// at 10 px/s clips a (0-20) and b (50-70) overlap; at 20 px/s b moves to 100-140
		const oneTrack = [track([clip('a', 0, 2), clip('b', 5, 2)])];
		expect(getMarqueeSelectedClipIds(oneTrack, lane, geometry)).toEqual(['a', 'b']);
		expect(getMarqueeSelectedClipIds(oneTrack, lane, doubleZoom)).toEqual(['a']);
	});

	test('invalid rectangles, geometry, clips and empty tracks never crash', () => {
		const rect = normalizeMarqueeRect({ x: 0, y: 28 }, { x: 60, y: 72 });
		expect(getMarqueeSelectedClipIds([], rect, geometry)).toEqual([]);
		expect(getMarqueeSelectedClipIds([track([])], rect, geometry)).toEqual([]);
		expect(getMarqueeSelectedClipIds([track([clip('a', 0, 0)])], rect, geometry)).toEqual([]);
		expect(getMarqueeSelectedClipIds([track([clip('a', Number.NaN, 2)])], rect, geometry)).toEqual(
			[]
		);
		expect(
			getMarqueeSelectedClipIds(
				tracks,
				normalizeMarqueeRect({ x: 5, y: 28 }, { x: 5, y: 72 }),
				geometry
			)
		).toEqual([]);
		expect(
			getMarqueeSelectedClipIds(tracks, rect, { ...geometry, pixelsPerSecond: 0 }, { base: ['x'] })
		).toEqual(['x']);
	});
});
