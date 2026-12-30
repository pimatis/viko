/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	closeClipGaps,
	insertGapAtPlayhead,
	MAX_GAP_DURATION,
	MIN_GAP_DURATION,
	sanitizeGapDuration,
	type GapClip,
	type GapTrack
} from './clip-gaps';

function clip(id: string, startTime: number, duration: number): GapClip {
	return { id, startTime, duration };
}

function track(id: string, clips: GapClip[], locked = false): GapTrack {
	return { id, locked, clips };
}

function positions(result: { tracks: GapTrack[] }, trackId: string): number[] {
	const found = result.tracks.find((candidate) => candidate.id === trackId);
	return (found?.clips ?? []).map((candidate) => candidate.startTime);
}

describe('clip gap planning', () => {
	test('closes the gap between two clips and keeps the first clip in place', () => {
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 3.5, 1)])];

		const result = closeClipGaps(tracks, ['a', 'b'], 30);

		expect(result.changed).toBe(true);
		expect(result.gapsClosed).toBe(1);
		expect(result.secondsSaved).toBeCloseTo(1.5, 5);
		expect(positions(result, 'v1')).toEqual([0, 2]);
		expect(result.changedClipIds).toEqual(['b']);
		// input is not mutated
		expect(tracks[0].clips[1].startTime).toBe(3.5);
	});

	test('closes every gap across three clips and reports the total saved', () => {
		const tracks = [
			track('v1', [clip('a', 0, 2), clip('b', 3, 1), clip('c', 5, 1.5)])
		];

		const result = closeClipGaps(tracks, [], 30);

		expect(result.changed).toBe(true);
		expect(result.gapsClosed).toBe(2);
		expect(result.secondsSaved).toBeCloseTo(2, 5);
		expect(positions(result, 'v1')).toEqual([0, 2, 3]);
	});

	test('sorts unsorted clips before closing gaps', () => {
		const tracks = [
			track('v1', [clip('c', 5, 1), clip('a', 0, 2), clip('b', 3, 1)])
		];

		const result = closeClipGaps(tracks, [], 30);

		expect(result.changed).toBe(true);
		expect(result.gapsClosed).toBe(2);
		expect(positions(result, 'v1')).toEqual([0, 2, 3]);
		expect(result.tracks[0].clips.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
	});

	test('reports no change when clips already touch', () => {
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 2, 1)])];

		const result = closeClipGaps(tracks, [], 30);

		expect(result).toEqual({
			tracks,
			changed: false,
			gapsClosed: 0,
			secondsSaved: 0,
			changedClipIds: []
		});
		expect(result.tracks).toBe(tracks);
	});

	test('skips locked tracks', () => {
		const locked = track('locked', [clip('a', 0, 2), clip('b', 4, 1)], true);
		const free = track('free', [clip('c', 0, 1), clip('d', 3, 1)]);
		const tracks = [locked, free];

		const result = closeClipGaps(tracks, [], 30);

		expect(result.gapsClosed).toBe(1);
		expect(result.tracks[0]).toBe(locked);
		expect(positions(result, 'locked')).toEqual([0, 4]);
		expect(positions(result, 'free')).toEqual([0, 1]);
	});

	test('closes gaps only on tracks holding a selected clip', () => {
		const tracks = [
			track('v1', [clip('a', 0, 2), clip('b', 4, 1)]),
			track('v2', [clip('c', 0, 1), clip('d', 2, 1)])
		];

		const result = closeClipGaps(tracks, ['c'], 30);

		expect(result.gapsClosed).toBe(1);
		expect(positions(result, 'v1')).toEqual([0, 4]);
		expect(positions(result, 'v2')).toEqual([0, 1]);
	});

	test('applies to every unlocked track when nothing is selected', () => {
		const tracks = [
			track('v1', [clip('a', 0, 2), clip('b', 4, 1)]),
			track('v2', [clip('c', 0, 1), clip('d', 2, 1)]),
			track('locked', [clip('e', 0, 1), clip('f', 2, 1)], true)
		];

		const result = closeClipGaps(tracks, [], 30);

		expect(result.gapsClosed).toBe(2);
		expect(positions(result, 'v1')).toEqual([0, 2]);
		expect(positions(result, 'v2')).toEqual([0, 1]);
		expect(positions(result, 'locked')).toEqual([0, 2]);
	});

	test('snaps the closed start to the frame boundary', () => {
		// the first clip ends at 1.01, which snaps to frame 30 (1.0) at 30 fps
		const tracks = [track('v1', [clip('a', 0, 1.01), clip('b', 3.5, 1)])];

		const result = closeClipGaps(tracks, [], 30);

		expect(result.changed).toBe(true);
		expect(positions(result, 'v1')[1]).toBeCloseTo(1, 10);
	});
});

describe('insert gap at playhead', () => {
	test('shifts clips starting at the playhead at the start of the timeline', () => {
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 2, 1)])];

		const result = insertGapAtPlayhead(tracks, [], 0, 1, 30);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changed).toBe(true);
		expect(result.shiftedCount).toBe(2);
		expect(result.duration).toBe(1);
		expect(positions(result, 'v1')).toEqual([1, 3]);
	});

	test('shifts only clips at or after a playhead in the middle of a track', () => {
		// clip a spans 0..2 with the playhead at 1: it stays untouched and unclipped
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 2, 1), clip('c', 4, 1)])];

		const result = insertGapAtPlayhead(tracks, [], 1, 1, 30);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.shiftedCount).toBe(2);
		expect(positions(result, 'v1')).toEqual([0, 3, 5]);
		expect(result.tracks[0].clips[0]).toBe(tracks[0].clips[0]);
	});

	test('does not shift a clip ending exactly at the playhead', () => {
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 2, 1)])];

		const result = insertGapAtPlayhead(tracks, [], 2, 0.5, 30);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.shiftedCount).toBe(1);
		expect(positions(result, 'v1')).toEqual([0, 2.5]);
	});

	test('reports no change when the playhead is at the end of the timeline', () => {
		const tracks = [track('v1', [clip('a', 0, 2), clip('b', 2, 1)])];

		const result = insertGapAtPlayhead(tracks, [], 3, 1, 30);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changed).toBe(false);
		expect(result.shiftedCount).toBe(0);
		expect(result.tracks).toBe(tracks);
	});

	test('skips locked tracks and respects the selection scope', () => {
		const tracks = [
			track('v1', [clip('a', 0, 1), clip('b', 2, 1)]),
			track('v2', [clip('c', 0, 1), clip('d', 2, 1)]),
			track('locked', [clip('e', 0, 1), clip('f', 2, 1)], true)
		];

		const scoped = insertGapAtPlayhead(tracks, ['c'], 0, 1, 30);
		expect(scoped.ok).toBe(true);
		if (!scoped.ok) return;
		expect(positions(scoped, 'v1')).toEqual([0, 2]);
		expect(positions(scoped, 'v2')).toEqual([1, 3]);
		expect(positions(scoped, 'locked')).toEqual([0, 2]);

		const all = insertGapAtPlayhead(tracks, [], 0, 1, 30);
		expect(all.ok).toBe(true);
		if (!all.ok) return;
		expect(positions(all, 'v1')).toEqual([1, 3]);
		expect(positions(all, 'v2')).toEqual([1, 3]);
		expect(positions(all, 'locked')).toEqual([0, 2]);
	});

	test('rounds the inserted gap duration and shifted starts to frames', () => {
		const tracks = [track('v1', [clip('a', 0.01, 1), clip('b', 2.01, 1)])];

		const result = insertGapAtPlayhead(tracks, [], 0, 0.11, 30);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		// 0.11 s at 30 fps rounds to 3 frames (0.1 s); 0.01 s snaps to 0
		expect(result.duration).toBeCloseTo(3 / 30, 10);
		expect(positions(result, 'v1')[0]).toBeCloseTo(0.1, 10);
		expect(positions(result, 'v1')[1]).toBeCloseTo(2.1, 10);
	});

	test('rejects zero, negative and non-finite durations', () => {
		const tracks = [track('v1', [clip('a', 0, 1)])];

		expect(insertGapAtPlayhead(tracks, [], 0, 0, 30)).toEqual({
			ok: false,
			reason: 'invalid-duration'
		});
		expect(insertGapAtPlayhead(tracks, [], 0, -1, 30)).toEqual({
			ok: false,
			reason: 'invalid-duration'
		});
		expect(insertGapAtPlayhead(tracks, [], 0, Number.NaN, 30)).toEqual({
			ok: false,
			reason: 'invalid-duration'
		});
		expect(insertGapAtPlayhead(tracks, [], 0, Number.POSITIVE_INFINITY, 30)).toEqual({
			ok: false,
			reason: 'invalid-duration'
		});
	});

	test('clamps very large and very small positive durations', () => {
		expect(sanitizeGapDuration(999)).toBe(MAX_GAP_DURATION);
		expect(sanitizeGapDuration(0.01)).toBe(MIN_GAP_DURATION);
		expect(sanitizeGapDuration(0.5)).toBe(0.5);
		expect(sanitizeGapDuration(0)).toBeNull();
		expect(sanitizeGapDuration(-0.5)).toBeNull();

		const tracks = [track('v1', [clip('a', 0, 1)])];
		const result = insertGapAtPlayhead(tracks, [], 0, 999, 30);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.duration).toBe(MAX_GAP_DURATION);
		expect(positions(result, 'v1')).toEqual([MAX_GAP_DURATION]);
	});
});
