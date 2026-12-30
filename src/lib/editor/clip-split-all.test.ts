/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { Clip, Track } from './timeline';
import { planSplitAllAtPlayhead } from './clip-split-all';
import { KEYMAP, SHORTCUT_PROFILES, profileShortcutSpec } from './keymap';

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 0,
		duration: 4,
		assetId: 'asset',
		sourceStart: 0,
		sourceDuration: 20,
		speed: 1,
		...overrides
	};
}

function makeTrack(clips: Clip[], overrides: Partial<Track> = {}): Track {
	return {
		id: 'track-1',
		name: 'Track 1',
		type: 'video',
		color: 'blue',
		clips,
		muted: false,
		locked: false,
		volume: 1,
		pan: 0,
		...overrides
	};
}

describe('split all at playhead planning', () => {
	test('collects every clip straddling the playhead across unlocked track types', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'v1' }), makeClip({ id: 'v2', startTime: 5, duration: 2 })], {
				id: 'video'
			}),
			makeTrack([makeClip({ id: 'a1', startTime: 1, duration: 3 })], {
				id: 'audio',
				type: 'audio'
			}),
			makeTrack([makeClip({ id: 's1', startTime: 0.5, duration: 3 })], {
				id: 'subtitle',
				type: 'subtitle'
			}),
			makeTrack([makeClip({ id: 'x1', startTime: 0, duration: 6 })], {
				id: 'adjustment',
				type: 'adjustment'
			})
		];

		const plan = planSplitAllAtPlayhead(tracks, 2, 30);

		expect(plan.time).toBe(2);
		expect(plan.clipCount).toBe(4);
		expect(plan.trackCount).toBe(4);
		expect(plan.splits.map((split) => split.clipId)).toEqual(['v1', 'a1', 's1', 'x1']);
		expect(plan.splits.map((split) => split.trackId)).toEqual([
			'video',
			'audio',
			'subtitle',
			'adjustment'
		]);
		for (const split of plan.splits) expect(split.time).toBe(2);
	});

	test('skips locked tracks, clip boundaries and clips elsewhere on the timeline', () => {
		const tracks = [
			makeTrack(
				[
					makeClip({ id: 'before', startTime: 0, duration: 2 }),
					makeClip({ id: 'after', startTime: 2, duration: 2 }),
					makeClip({ id: 'crossing', startTime: 1.5, duration: 1 })
				],
				{ id: 'video' }
			),
			makeTrack([makeClip({ id: 'locked', startTime: 0, duration: 4 })], {
				id: 'locked-track',
				locked: true
			})
		];

		const plan = planSplitAllAtPlayhead(tracks, 2, 30);

		expect(plan.clipCount).toBe(1);
		expect(plan.trackCount).toBe(1);
		expect(plan.splits).toEqual([{ clipId: 'crossing', trackId: 'video', time: 2 }]);
		expect(planSplitAllAtPlayhead(tracks, 0, 30).splits).toEqual([]);
		expect(planSplitAllAtPlayhead(tracks, 4, 30).splits).toEqual([]);
	});

	test('rounds the playhead to the nearest frame and ignores boundary hits after rounding', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 4 }),
				makeClip({ id: 'b', startTime: 1, duration: 2 })
			])
		];

		const at30 = planSplitAllAtPlayhead(tracks, 1.02, 30);
		expect(at30.time).toBeCloseTo(31 / 30, 10);
		expect(at30.splits.map((split) => split.clipId)).toEqual(['a', 'b']);

		const at24 = planSplitAllAtPlayhead(tracks, 1.02, 24);
		expect(at24.time).toBe(1);
		expect(at24.splits.map((split) => split.clipId)).toEqual(['a']);

		const nearStart = planSplitAllAtPlayhead(tracks, 1.01, 30);
		expect(nearStart.time).toBe(1);
		expect(nearStart.splits.map((split) => split.clipId)).toEqual(['a']);
	});

	test('returns an empty plan for empty, invalid or non-positive geometry', () => {
		expect(planSplitAllAtPlayhead([], 2).splits).toEqual([]);
		expect(planSplitAllAtPlayhead([makeTrack([])], 2).splits).toEqual([]);
		expect(planSplitAllAtPlayhead([], Number.NaN).splits).toEqual([]);
		expect(planSplitAllAtPlayhead([], Number.POSITIVE_INFINITY).splits).toEqual([]);

		const badGeom = [
			makeTrack([
				makeClip({ id: 'zero', duration: 0 }),
				makeClip({ id: 'negative', startTime: 0, duration: -1 }),
				makeClip({ id: 'nan', startTime: Number.NaN })
			])
		];
		expect(planSplitAllAtPlayhead(badGeom, 1).splits).toEqual([]);
		// invalid frame rates fall back to 30 fps rather than collapsing the plan
		expect(planSplitAllAtPlayhead([makeTrack([makeClip()])], 2, 0).time).toBe(2);
	});
});

describe('split all shortcuts', () => {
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

	test('Shift+S split all is bound conflict-free in all four profiles', () => {
		for (const profile of SHORTCUT_PROFILES) {
			expect(profileShortcutSpec(profile.id, 'split-all-at-playhead')).toEqual({
				key: 's',
				shift: true
			});

			const seen = new Set<string>();
			for (const entry of KEYMAP) {
				const current = signature(profileShortcutSpec(profile.id, entry.id));
				expect(seen.has(current)).toBe(false);
				seen.add(current);
			}
			expect(profileShortcutSpec(profile.id, 'split-all-at-playhead')).not.toEqual(
				profileShortcutSpec(profile.id, 'split')
			);
		}
	});
});
