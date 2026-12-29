/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { planClipTrackMove, type TrackMoveClip, type TrackMoveTrack } from './clip-track-move';
import type { TrackVisibilityType } from './track-visibility';

function clip(
	id: string,
	startTime: number,
	duration = 2,
	extra: Partial<TrackMoveClip> = {}
): TrackMoveClip {
	return { id, startTime, duration, ...extra };
}

function track(
	id: string,
	type: TrackVisibilityType,
	clips: TrackMoveClip[] = [],
	locked = false
): TrackMoveTrack {
	return { id, type, locked, clips };
}

describe('clip track move planning', () => {
	test('moves a clip down and back up at the same time position', () => {
		const tracks = [track('top', 'video', [clip('a', 5)]), track('bottom', 'video')];

		const down = planClipTrackMove(tracks, ['a'], 1);
		expect(down).toEqual({
			ok: true,
			moves: [{ clipId: 'a', fromTrackId: 'top', toTrackId: 'bottom', startTime: 5 }]
		});

		const moved = [track('top', 'video'), track('bottom', 'video', [clip('a', 5)])];
		const up = planClipTrackMove(moved, ['a'], -1);
		expect(up).toEqual({
			ok: true,
			moves: [{ clipId: 'a', fromTrackId: 'bottom', toTrackId: 'top', startTime: 5 }]
		});
	});

	test('blocks at the top and bottom boundaries', () => {
		const tracks = [track('top', 'video', [clip('a', 0)]), track('bottom', 'video')];
		expect(planClipTrackMove(tracks, ['a'], -1)).toEqual({
			ok: false,
			reason: 'no-track-above'
		});

		const bottomTracks = [track('top', 'video'), track('bottom', 'video', [clip('b', 4)])];
		expect(planClipTrackMove(bottomTracks, ['b'], 1)).toEqual({
			ok: false,
			reason: 'no-track-below'
		});
	});

	test('blocks when the target track is locked', () => {
		const tracks = [track('top', 'video', [clip('a', 2)]), track('bottom', 'video', [], true)];
		expect(planClipTrackMove(tracks, ['a'], 1)).toEqual({
			ok: false,
			reason: 'target-locked'
		});
	});

	test('blocks when the source track is locked', () => {
		const tracks = [track('top', 'video', [clip('a', 2)], true), track('bottom', 'video')];
		expect(planClipTrackMove(tracks, ['a'], 1)).toEqual({
			ok: false,
			reason: 'source-locked'
		});
	});

	test('blocks when the target track overlaps in time and allows touching edges', () => {
		const overlapping = [
			track('top', 'video', [clip('a', 5, 2)]),
			track('bottom', 'video', [clip('blocker', 6, 1)])
		];
		expect(planClipTrackMove(overlapping, ['a'], 1)).toEqual({
			ok: false,
			reason: 'target-overlap'
		});

		const touching = [
			track('top', 'video', [clip('a', 5, 2)]),
			track('bottom', 'video', [clip('neighbor', 7, 1)])
		];
		expect(planClipTrackMove(touching, ['a'], 1)).toEqual({
			ok: true,
			moves: [{ clipId: 'a', fromTrackId: 'top', toTrackId: 'bottom', startTime: 5 }]
		});
	});

	test('moves a multi-selection one track each and keeps relative times', () => {
		const tracks = [
			track('v1', 'video', [clip('a', 1)]),
			track('v2', 'video', [clip('b', 4)]),
			track('v3', 'video')
		];
		const plan = planClipTrackMove(tracks, ['a', 'b'], 1);
		expect(plan).toEqual({
			ok: true,
			moves: [
				{ clipId: 'a', fromTrackId: 'v1', toTrackId: 'v2', startTime: 1 },
				{ clipId: 'b', fromTrackId: 'v2', toTrackId: 'v3', startTime: 4 }
			]
		});
	});

	test('blocks the entire multi-selection when one target is invalid', () => {
		const tracks = [
			track('v1', 'video', [clip('a', 1)]),
			track('v2', 'video', [clip('b', 4)]),
			track('v3', 'video', [], true)
		];
		expect(planClipTrackMove(tracks, ['a', 'b'], 1)).toEqual({
			ok: false,
			reason: 'target-locked'
		});
	});

	test('blocks visual clips from entering audio tracks and audio clips from video', () => {
		const visualToAudio = [track('v1', 'video', [clip('a', 1)]), track('a1', 'audio')];
		expect(planClipTrackMove(visualToAudio, ['a'], 1)).toEqual({
			ok: false,
			reason: 'target-incompatible'
		});

		const audioToVisual = [track('v1', 'video'), track('a1', 'audio', [clip('b', 1)])];
		expect(planClipTrackMove(audioToVisual, ['b'], -1)).toEqual({
			ok: false,
			reason: 'target-incompatible'
		});
	});

	test('moves linked video and audio partners to their own adjacent tracks', () => {
		const tracks = [
			track('v1', 'video', [clip('v', 3, 2, { sourceInstanceId: 'pair' })]),
			track('v2', 'video'),
			track('a1', 'audio', [clip('a', 3, 2, { sourceInstanceId: 'pair' })]),
			track('a2', 'audio')
		];
		expect(planClipTrackMove(tracks, ['v'], 1)).toEqual({
			ok: true,
			moves: [
				{ clipId: 'v', fromTrackId: 'v1', toTrackId: 'v2', startTime: 3 },
				{ clipId: 'a', fromTrackId: 'a1', toTrackId: 'a2', startTime: 3 }
			]
		});
	});

	test('moves every clip in a group when one member is selected', () => {
		const tracks = [
			track('v1', 'video', [clip('a', 0, 2, { groupId: 'g' })]),
			track('v2', 'video', [clip('b', 4, 2, { groupId: 'g' })]),
			track('v3', 'video')
		];
		expect(planClipTrackMove(tracks, ['a'], 1)).toEqual({
			ok: true,
			moves: [
				{ clipId: 'a', fromTrackId: 'v1', toTrackId: 'v2', startTime: 0 },
				{ clipId: 'b', fromTrackId: 'v2', toTrackId: 'v3', startTime: 4 }
			]
		});
	});

	test('returns no-selection when nothing is selected', () => {
		const tracks = [track('v1', 'video')];
		expect(planClipTrackMove(tracks, [], -1)).toEqual({
			ok: false,
			reason: 'no-selection'
		});
	});
});
