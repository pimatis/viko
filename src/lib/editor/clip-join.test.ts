import { describe, expect, test } from 'bun:test';
import {
	canJoinClips,
	joinAdjacentClips,
	type JoinableClip,
	type JoinableTrack
} from './clip-join';

function makeClip(overrides: Partial<JoinableClip> = {}): JoinableClip {
	return {
		id: 'clip-a',
		startTime: 0,
		duration: 2,
		assetId: 'asset-1',
		sourceStart: 0,
		...overrides
	};
}

function makeTrack(
	clips: JoinableClip[],
	options: { id?: string; locked?: boolean } = {}
): JoinableTrack {
	return { id: options.id ?? 'track-1', locked: options.locked ?? false, clips };
}

describe('joining adjacent clips', () => {
	test('joins two compatible adjacent clips into the first clip', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2, name: 'A', colorLabel: 'blue' }),
				makeClip({
					id: 'b',
					startTime: 2,
					duration: 1,
					sourceStart: 2,
					name: 'A',
					colorLabel: 'blue'
				})
			])
		];

		const result = joinAdjacentClips(tracks, ['a', 'b']);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.clip.id).toBe('a');
		expect(result.clip.startTime).toBe(0);
		expect(result.clip.duration).toBe(3);
		expect(result.clip.sourceStart).toBe(0);
		expect(result.clip.colorLabel).toBe('blue');
		expect(result.removedClipIds).toEqual(['b']);
		expect(result.tracks[0].clips).toHaveLength(1);
		expect(result.tracks[0].clips[0].id).toBe('a');
		// input is not mutated
		expect(tracks[0].clips).toHaveLength(2);
		expect(canJoinClips(tracks, ['a', 'b'])).toBe(true);
	});

	test('joins a chain of three clips in one step and keeps the first clip properties', () => {
		const transform = {
			x: 10,
			y: 20,
			scale: 1,
			rotation: 0,
			flipX: false,
			flipY: false,
			blendMode: 'normal' as const
		};
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 1,
					visualTransform: transform,
					opacity: 0.8
				}),
				makeClip({
					id: 'b',
					startTime: 1,
					duration: 2,
					sourceStart: 1,
					visualTransform: { ...transform },
					opacity: 0.8
				}),
				makeClip({
					id: 'c',
					startTime: 3,
					duration: 1.5,
					sourceStart: 3,
					visualTransform: { ...transform },
					opacity: 0.8
				})
			])
		];

		const result = joinAdjacentClips(tracks, ['c', 'a', 'b']);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.clip.id).toBe('a');
		expect(result.clip.duration).toBe(4.5);
		expect(result.clip.sourceStart).toBe(0);
		expect(result.clip.visualTransform).toEqual(transform);
		expect(result.clip.opacity).toBe(0.8);
		expect(result.removedClipIds.sort()).toEqual(['b', 'c']);
		expect(result.tracks[0].clips.map((clip) => clip.id)).toEqual(['a']);
	});

	test('keeps the last source start when joining reversed clips', () => {
		// reversed speed-1 windows are [sourceStart, sourceStart + duration]
		// a plays source 3 -> 2, b plays source 2 -> 0
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 1,
					sourceStart: 2,
					reversed: true
				}),
				makeClip({
					id: 'b',
					startTime: 1,
					duration: 2,
					sourceStart: 0,
					reversed: true
				})
			])
		];

		const result = joinAdjacentClips(tracks, ['a', 'b']);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.clip.duration).toBe(3);
		expect(result.clip.reversed).toBe(true);
		expect(result.clip.sourceStart).toBe(0);
	});

	test('joins frozen hold clips pointing at the same source frame', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 1, sourceStart: 4, frozen: true }),
				makeClip({ id: 'b', startTime: 1, duration: 2, sourceStart: 4, frozen: true })
			])
		];

		const result = joinAdjacentClips(tracks, ['a', 'b']);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.clip.duration).toBe(3);
		expect(result.clip.frozen).toBe(true);
		expect(result.clip.sourceStart).toBe(4);
	});

	test('blocks clips separated by a gap', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2 }),
				makeClip({ id: 'b', startTime: 2.5, duration: 1, sourceStart: 2 })
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({ ok: false, reason: 'gap' });
		expect(canJoinClips(tracks, ['a', 'b'])).toBe(false);
	});

	test('blocks clips from different media assets', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2 }),
				makeClip({ id: 'b', startTime: 2, duration: 1, assetId: 'asset-2', sourceStart: 2 })
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'different-asset'
		});
	});

	test('blocks clips with different speeds', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2, speed: 1 }),
				makeClip({ id: 'b', startTime: 2, duration: 1, speed: 2, sourceStart: 4 })
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'speed-mismatch'
		});
	});

	test('blocks clips that carry a speed curve', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2 }),
				makeClip({
					id: 'b',
					startTime: 2,
					duration: 1,
					sourceStart: 2,
					keyframes: [{ property: 'speed' }]
				})
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'speed-curve'
		});
	});

	test('blocks mismatched reversed or frozen state', () => {
		const reversedTracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 1 }),
				makeClip({ id: 'b', startTime: 1, duration: 1, sourceStart: -1, reversed: true })
			])
		];
		const frozenTracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 1 }),
				makeClip({ id: 'b', startTime: 1, duration: 1, sourceStart: 1, frozen: true })
			])
		];

		expect(joinAdjacentClips(reversedTracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'direction-mismatch'
		});
		expect(joinAdjacentClips(frozenTracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'direction-mismatch'
		});
	});

	test('blocks clips whose source range is not continuous', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2, sourceStart: 0 }),
				makeClip({ id: 'b', startTime: 2, duration: 1, sourceStart: 5 })
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'source-discontinuity'
		});
	});

	test('blocks clips with different transform or style', () => {
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 2,
					visualTransform: { x: 0, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false, blendMode: 'normal' }
				}),
				makeClip({
					id: 'b',
					startTime: 2,
					duration: 1,
					sourceStart: 2,
					visualTransform: { x: 50, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false, blendMode: 'normal' }
				})
			])
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'style-mismatch'
		});
	});

	test('blocks clips selected across different tracks', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'a', startTime: 0, duration: 2 })], { id: 'track-1' }),
			makeTrack([makeClip({ id: 'b', startTime: 2, duration: 1, sourceStart: 2 })], {
				id: 'track-2'
			})
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({
			ok: false,
			reason: 'different-tracks'
		});
	});

	test('blocks clips on a locked track', () => {
		const tracks = [
			makeTrack(
				[
					makeClip({ id: 'a', startTime: 0, duration: 2 }),
					makeClip({ id: 'b', startTime: 2, duration: 1, sourceStart: 2 })
				],
				{ locked: true }
			)
		];

		expect(joinAdjacentClips(tracks, ['a', 'b'])).toEqual({ ok: false, reason: 'locked' });
	});

	test('rejects empty and single-clip selections', () => {
		const tracks = [makeTrack([makeClip({ id: 'a' })])];

		expect(joinAdjacentClips(tracks, [])).toEqual({ ok: false, reason: 'no-selection' });
		expect(joinAdjacentClips(tracks, ['a'])).toEqual({ ok: false, reason: 'too-few-clips' });
		expect(joinAdjacentClips(tracks, ['missing'])).toEqual({ ok: false, reason: 'too-few-clips' });
	});
});
