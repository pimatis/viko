/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { Clip } from './timeline';
import { collectCutTimes, findCutTarget } from './cut-navigation';
import { KEYMAP, SHORTCUT_PROFILES, profileShortcutSpec } from './keymap';

const FPS = 30;
const FRAME = 1 / FPS;

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 0,
		duration: 2,
		assetId: 'asset',
		sourceStart: 0,
		sourceDuration: 20,
		speed: 1,
		...overrides
	};
}

function makeTrack(clips: Clip[], id = 'track-1') {
	return { id, clips };
}

describe('cut edge collection', () => {
	test('collects sorted unique start and end edges across every track', () => {
		const tracks = [
			makeTrack(
				[
					makeClip({ id: 'v1', startTime: 0, duration: 2 }),
					makeClip({ id: 'v2', startTime: 2, duration: 1.5 })
				],
				'video'
			),
			makeTrack([makeClip({ id: 'a1', startTime: 4, duration: 1 })], 'audio')
		];

		expect(collectCutTimes(tracks)).toEqual([0, 2, 3.5, 4, 5]);
	});

	test('merges edges that land on the same cut from different tracks', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'v1', startTime: 0.1, duration: 0.2 })]),
			makeTrack([
				makeClip({ id: 'a1', startTime: 0.30000000000000004, duration: 1 })
			], 'audio')
		];

		const cuts = collectCutTimes(tracks);
		expect(cuts).toHaveLength(3);
		expect(cuts[0]).toBeCloseTo(0.1, 6);
		expect(cuts[1]).toBeCloseTo(0.3, 6);
		expect(cuts[2]).toBeCloseTo(1.3, 6);
	});

	test('keeps cuts one frame apart distinct', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: FRAME }),
				makeClip({ id: 'b', startTime: FRAME, duration: FRAME })
			])
		];

		const cuts = collectCutTimes(tracks);
		expect(cuts).toHaveLength(3);
		expect(cuts[0]).toBeCloseTo(0, 6);
		expect(cuts[1]).toBeCloseTo(FRAME, 6);
		expect(cuts[2]).toBeCloseTo(FRAME * 2, 6);
	});
});

describe('cut navigation targets', () => {
	const tracks = [
		makeTrack([
			makeClip({ id: 'a', startTime: 0, duration: 2 }),
			makeClip({ id: 'b', startTime: 2, duration: 3 }),
			makeClip({ id: 'c', startTime: 5, duration: 4 })
		])
	];

	test('moves to the nearest edge before and after the playhead', () => {
		expect(findCutTarget(tracks, 4, 'previous')).toBe(2);
		expect(findCutTarget(tracks, 4, 'next')).toBe(5);
		expect(findCutTarget(tracks, 0.75, 'previous')).toBe(0);
		expect(findCutTarget(tracks, 0.75, 'next')).toBe(2);
	});

	test('from an exact cut moves to the adjacent cut, never staying put', () => {
		expect(findCutTarget(tracks, 2, 'previous')).toBe(0);
		expect(findCutTarget(tracks, 2, 'next')).toBe(5);
		expect(findCutTarget(tracks, 9, 'previous')).toBe(5);
	});

	test('stays put at the first and last cut', () => {
		expect(findCutTarget(tracks, 0, 'previous')).toBeNull();
		expect(findCutTarget(tracks, 9, 'next')).toBeNull();
		expect(findCutTarget(tracks, 0, 'next')).toBe(2);
		expect(findCutTarget(tracks, 9, 'previous')).toBe(5);
	});

	test('returns no target on an empty timeline', () => {
		expect(findCutTarget([], 1, 'previous')).toBeNull();
		expect(findCutTarget([], 1, 'next')).toBeNull();
		expect(findCutTarget([makeTrack([])], 1, 'previous')).toBeNull();
		expect(findCutTarget([makeTrack([])], 1, 'next')).toBeNull();
	});

	test('jumps across tracks in time order', () => {
		const multiTrack = [
			makeTrack([makeClip({ id: 'v', startTime: 0, duration: 2 })], 'video'),
			makeTrack([makeClip({ id: 'a', startTime: 1, duration: 3 })], 'audio')
		];

		expect(collectCutTimes(multiTrack)).toEqual([0, 1, 2, 4]);
		expect(findCutTarget(multiTrack, 0.5, 'next')).toBe(1);
		expect(findCutTarget(multiTrack, 3, 'previous')).toBe(2);
		expect(findCutTarget(multiTrack, 3, 'next')).toBe(4);
	});

	test('treats a playhead a hair off a cut as sitting on that cut', () => {
		expect(findCutTarget(tracks, 2 + 1e-6, 'previous')).toBe(0);
		expect(findCutTarget(tracks, 2 - 1e-6, 'next')).toBe(5);
		expect(findCutTarget(tracks, 2 - 1e-3, 'next')).toBe(2);
	});
});

describe('cut navigation shortcuts', () => {
	function signature(spec: ReturnType<typeof profileShortcutSpec>): string {
		const ctrl = spec.ctrl === true || spec.ctrlOrMeta === true;
		const meta = spec.meta === true;
		const keys = spec.keys && spec.keys.length > 0 ? spec.keys : [spec.key];
		return keys
			.map(
				(key) =>
					`${ctrl ? 1 : 0}${meta ? 1 : 0}${spec.alt ? 1 : 0}${spec.shift ? 1 : 0}:${key.toLowerCase()}`
			)
			.join('|');
	}

	test('previous/next cut use ArrowUp/ArrowDown conflict-free in all four profiles', () => {
		for (const profile of SHORTCUT_PROFILES) {
			expect(profileShortcutSpec(profile.id, 'previous-cut')).toEqual({ key: 'ArrowUp' });
			expect(profileShortcutSpec(profile.id, 'next-cut')).toEqual({ key: 'ArrowDown' });

			const seen = new Set<string>();
			for (const entry of KEYMAP) {
				const current = signature(profileShortcutSpec(profile.id, entry.id));
				expect(seen.has(current)).toBe(false);
				seen.add(current);
			}
		}
	});
});
