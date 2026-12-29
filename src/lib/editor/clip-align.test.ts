/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	alignClips,
	distributeClips,
	equalizeDurations,
	type AlignableClip,
	type AlignableTrack
} from './clip-align';

function clip(id: string, startTime: number, duration: number): AlignableClip {
	return { id, startTime, duration };
}

function track(id: string, clips: AlignableClip[], locked = false): AlignableTrack {
	return { id, locked, clips };
}

function positions(result: ReturnType<typeof alignClips>, trackId: string): number[] {
	if (!result.ok) throw new Error(`expected ok result, got ${result.reason}`);
	const found = result.tracks.find((candidate) => candidate.id === trackId);
	return (found?.clips ?? []).map((candidate) => candidate.startTime);
}

function layout(result: ReturnType<typeof alignClips>, trackId: string): AlignableClip[] {
	if (!result.ok) throw new Error(`expected ok result, got ${result.reason}`);
	return result.tracks.find((candidate) => candidate.id === trackId)?.clips ?? [];
}

describe('align clips', () => {
	test('aligns every selected clip to the earliest start across tracks', () => {
		const tracks = [
			track('v1', [clip('a', 1, 2), clip('unselected', 6, 1)]),
			track('v2', [clip('b', 4, 3)]),
			track('v3', [clip('c', 2.5, 1)])
		];

		const result = alignClips(tracks, ['a', 'b', 'c'], 'start', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changed).toBe(true);
		expect(result.changedClipIds.sort()).toEqual(['b', 'c']);
		expect(positions(result, 'v1')).toEqual([1, 6]);
		expect(positions(result, 'v2')).toEqual([1]);
		expect(positions(result, 'v3')).toEqual([1]);
		// durations stay untouched
		expect(layout(result, 'v2')[0].duration).toBe(3);
		expect(layout(result, 'v3')[0].duration).toBe(1);
	});

	test('aligns to the latest end using end minus duration', () => {
		const tracks = [
			track('v1', [clip('a', 1, 2)]),
			track('v2', [clip('b', 4, 3)]),
			track('v3', [clip('c', 0, 1)])
		];

		const result = alignClips(tracks, ['a', 'b', 'c'], 'end', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// latest end is b: 4 + 3 = 7
		expect(positions(result, 'v1')).toEqual([5]);
		expect(positions(result, 'v2')).toEqual([4]);
		expect(positions(result, 'v3')).toEqual([6]);
	});

	test('returns a no-op when clips are already aligned', () => {
		const tracks = [track('v1', [clip('a', 2, 1)]), track('v2', [clip('b', 2, 4)])];

		const start = alignClips(tracks, ['a', 'b'], 'start', 30);
		expect(start).toEqual({ ok: true, tracks, changed: false, changedClipIds: [] });

		const endTracks = [track('v1', [clip('a', 0, 2)]), track('v2', [clip('b', 1, 1)])];
		const end = alignClips(endTracks, ['a', 'b'], 'end', 30);
		expect(end).toEqual({ ok: true, tracks: endTracks, changed: false, changedClipIds: [] });
	});

	test('leaves locked tracks untouched while using them as anchors', () => {
		const locked = track('locked', [clip('a', 0, 2)], true);
		const unlocked = track('free', [clip('b', 5, 2)]);
		const result = alignClips([locked, unlocked], ['a', 'b'], 'start', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changedClipIds).toEqual(['b']);
		expect(positions(result, 'locked')).toEqual([0]);
		expect(positions(result, 'free')).toEqual([0]);
		// original locked track reference is preserved
		expect(result.tracks[0]).toBe(locked);
	});

	test('uses a locked clip end as an anchor without moving the locked clip', () => {
		const tracks = [track('locked', [clip('a', 3, 2)], true), track('free', [clip('b', 1, 2)])];
		const result = alignClips(tracks, ['a', 'b'], 'end', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changedClipIds).toEqual(['b']);
		expect(positions(result, 'locked')).toEqual([3]);
		expect(positions(result, 'free')).toEqual([3]);
		expect(result.tracks[0]).toBe(tracks[0]);
	});

	test('blocks when target positions overlap an unselected clip on the same track', () => {
		const tracks = [
			track('v1', [clip('a', 1, 2), clip('blocker', 4, 2)]),
			track('v2', [clip('b', 6, 1)])
		];
		// align end: max end = 7, a would start at 5 and overlap blocker [4,6)
		expect(alignClips(tracks, ['a', 'b'], 'end', 30)).toEqual({
			ok: false,
			reason: 'overlap'
		});
	});

	test('allows touching edges and lets selected clips on one track align together', () => {
		// align end to 6: clip a starts at 4 and touches the neighbor ending at 4
		const touching = [
			track('v1', [clip('a', 0, 2), clip('neighbor', 2, 2)]),
			track('v2', [clip('b', 5, 1)])
		];
		const result = alignClips(touching, ['a', 'b'], 'end', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(positions(result, 'v1')).toEqual([4, 2]);
		expect(positions(result, 'v2')).toEqual([5]);

		const sameTrack = alignClips(
			[track('v1', [clip('a', 1, 2), clip('b', 5, 1)])],
			['a', 'b'],
			'start',
			30
		);
		expect(sameTrack.ok).toBe(true);
		if (!sameTrack.ok) return;
		expect(positions(sameTrack, 'v1')).toEqual([1, 1]);
	});

	test('rounds target starts to frame boundaries', () => {
		const tracks = [track('v1', [clip('a', 0.02, 1)]), track('v2', [clip('b', 1.02, 1)])];
		const result = alignClips(tracks, ['a', 'b'], 'start', 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// 0.02 s rounds to one frame at 30 fps (0.0333…), so both land on it
		expect(positions(result, 'v1')).toEqual([1 / 30]);
		expect(positions(result, 'v2')).toEqual([1 / 30]);
	});

	test('rejects empty and single-clip selections', () => {
		const tracks = [track('v1', [clip('a', 1, 2)])];
		expect(alignClips(tracks, [], 'start', 30)).toEqual({ ok: false, reason: 'no-selection' });
		expect(alignClips(tracks, ['a'], 'start', 30)).toEqual({
			ok: false,
			reason: 'too-few-clips'
		});
		expect(alignClips(tracks, ['missing'], 'start', 30)).toEqual({
			ok: false,
			reason: 'no-selection'
		});
	});
});

describe('distribute clips', () => {
	test('keeps first and last in place and equalizes the gaps', () => {
		const tracks = [
			track('v1', [clip('a', 0, 2), clip('b', 4, 1)]),
			track('v2', [clip('c', 8, 1)])
		];
		const result = distributeClips(tracks, ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// occupied except last = 3, free = 8 - 3 = 5, two gaps = 2.5 each
		expect(positions(result, 'v1')).toEqual([0, 4.5]);
		expect(positions(result, 'v2')).toEqual([8]);
		const firstEnd = 2;
		const middleStart = 4.5;
		const middleEnd = 5.5;
		expect(middleStart - firstEnd).toBe(2.5);
		expect(8 - middleEnd).toBe(2.5);
	});

	test('returns unchanged when gaps are already equal or only two clips exist', () => {
		const already = [
			track('v1', [clip('a', 0, 1)]),
			track('v2', [clip('b', 3, 1)]),
			track('v3', [clip('c', 6, 1)])
		];
		const result = distributeClips(already, ['a', 'b', 'c'], 30);
		expect(result).toEqual({ ok: true, tracks: already, changed: false, changedClipIds: [] });

		const pair = [track('v1', [clip('a', 0, 1)]), track('v2', [clip('b', 7, 1)])];
		expect(distributeClips(pair, ['a', 'b'], 30)).toEqual({
			ok: true,
			tracks: pair,
			changed: false,
			changedClipIds: []
		});
	});

	test('blocks when clips overlap or there is negative gap to distribute', () => {
		const overlapping = [
			track('v1', [clip('a', 0, 4)]),
			track('v2', [clip('b', 2, 3)]),
			track('v3', [clip('c', 3, 1)])
		];
		expect(distributeClips(overlapping, ['a', 'b', 'c'], 30)).toEqual({
			ok: false,
			reason: 'does-not-fit'
		});
	});

	test('rounds intermediate starts down to whole frames without overlapping', () => {
		const tracks = [
			track('v1', [clip('a', 0, 1)]),
			track('v2', [clip('b', 2, 1)]),
			track('v3', [clip('c', 5, 1)])
		];
		const result = distributeClips(tracks, ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// gap = (5 - 2) / 2 = 1.5 s; middle starts at 1 + 1.5 = 2.5 s (frame aligned)
		expect(positions(result, 'v2')).toEqual([2.5]);
		const frameResult = distributeClips(
			[
				track('v1', [clip('a', 0, 1)]),
				track('v2', [clip('b', 2, 1)]),
				track('v3', [clip('c', 4, 1)])
			],
			['a', 'b', 'c'],
			30
		);
		expect(frameResult.ok).toBe(true);
		if (!frameResult.ok) return;
		// gap = (4 - 2) / 2 = 1 s; middle starts at 2 s
		expect(positions(frameResult, 'v2')).toEqual([2]);
	});

	test('blocks when a middle clip on a locked track would have to move', () => {
		const tracks = [
			track('v1', [clip('a', 0, 1)]),
			track('locked', [clip('b', 1.5, 1)], true),
			track('v3', [clip('c', 6, 1)])
		];
		expect(distributeClips(tracks, ['a', 'b', 'c'], 30)).toEqual({
			ok: false,
			reason: 'locked'
		});
	});

	test('uses a locked middle clip as its slot when it already matches', () => {
		const tracks = [
			track('v1', [clip('a', 0, 1)]),
			track('locked', [clip('b', 3, 1)], true),
			track('v3', [clip('c', 6, 1)])
		];
		const result = distributeClips(tracks, ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changed).toBe(false);
		expect(result.tracks[1]).toBe(tracks[1]);
	});

	test('blocks when a distributed clip would collide with an unselected clip', () => {
		const tracks = [
			track('v1', [clip('a', 0, 1)]),
			track('v2', [clip('b', 1, 1), clip('blocker', 3, 1)]),
			track('v3', [clip('c', 6, 1)])
		];
		expect(distributeClips(tracks, ['a', 'b', 'c'], 30)).toEqual({
			ok: false,
			reason: 'overlap'
		});
	});

	test('rejects empty and single-clip selections', () => {
		const tracks = [track('v1', [clip('a', 1, 2)])];
		expect(distributeClips(tracks, [], 30)).toEqual({ ok: false, reason: 'no-selection' });
		expect(distributeClips(tracks, ['a'], 30)).toEqual({
			ok: false,
			reason: 'too-few-clips'
		});
	});
});

describe('equalize clip durations', () => {
	test('shortens every unlocked selected clip to the shortest duration and keeps starts', () => {
		const tracks = [
			track('v1', [clip('a', 1, 4)]),
			track('v2', [clip('b', 3, 2)]),
			track('v3', [clip('c', 5, 6)])
		];
		const result = equalizeDurations(tracks, ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changedClipIds.sort()).toEqual(['a', 'c']);
		expect(layout(result, 'v1').map((c) => [c.startTime, c.duration])).toEqual([[1, 2]]);
		expect(layout(result, 'v2').map((c) => [c.startTime, c.duration])).toEqual([[3, 2]]);
		expect(layout(result, 'v3').map((c) => [c.startTime, c.duration])).toEqual([[5, 2]]);
	});

	test('leaves locked tracks untouched even when they are the shortest', () => {
		const locked = track('locked', [clip('a', 1, 2)], true);
		const unlocked = track('free', [clip('b', 2, 5), clip('c', 6, 4)]);
		const result = equalizeDurations([locked, unlocked], ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changedClipIds.sort()).toEqual(['b', 'c']);
		expect(result.tracks[0]).toBe(locked);
		expect(layout(result, 'locked')[0].duration).toBe(2);
		expect(layout(result, 'free').map((c) => c.duration)).toEqual([2, 2]);
	});

	test('does not extend clips when the shortest is on a locked track', () => {
		const tracks = [
			track('locked', [clip('a', 1, 1)], true),
			track('free', [clip('b', 2, 3), clip('c', 6, 5)])
		];
		const result = equalizeDurations(tracks, ['a', 'b', 'c'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(layout(result, 'locked')[0].duration).toBe(1);
		expect(layout(result, 'free').map((c) => c.duration)).toEqual([1, 1]);
	});

	test('returns a no-op when durations already match', () => {
		const tracks = [track('v1', [clip('a', 0, 2)]), track('v2', [clip('b', 4, 2)])];
		expect(equalizeDurations(tracks, ['a', 'b'], 30)).toEqual({
			ok: true,
			tracks,
			changed: false,
			changedClipIds: []
		});
	});

	test('rounds the target duration down to a whole frame', () => {
		const tracks = [track('v1', [clip('a', 0, 0.05)]), track('v2', [clip('b', 1, 2)])];
		const result = equalizeDurations(tracks, ['a', 'b'], 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// one frame at 30 fps, never longer than the shortest clip
		expect(layout(result, 'v1')[0].duration).toBe(1 / 30);
		expect(layout(result, 'v2')[0].duration).toBe(1 / 30);
	});

	test('rejects empty and single-clip selections', () => {
		const tracks = [track('v1', [clip('a', 1, 2)])];
		expect(equalizeDurations(tracks, [], 30)).toEqual({ ok: false, reason: 'no-selection' });
		expect(equalizeDurations(tracks, ['a'], 30)).toEqual({
			ok: false,
			reason: 'too-few-clips'
		});
	});
});
