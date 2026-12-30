/// <reference types="bun" />
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { Clip, Track } from './timeline';

mock.module('$app/environment', () => ({
	browser: false,
	dev: false,
	building: false,
	version: 'test'
}));
mock.module('$lib/i18n/index.svelte', () => ({
	t: (key: string) => key,
	i18n: { locale: 'en' },
	setLocale: () => {}
}));

const { getClipRollTarget, planClipRoll } = await import('./clip-roll');
const { setProjectFrameRate } = await import('./timeline');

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
		sourceDuration: 10,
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
		muted: false,
		locked: false,
		volume: 1,
		pan: 0,
		...overrides,
		clips
	};
}

function pair(
	left: Partial<Clip> = {},
	right: Partial<Clip> = {},
	track: Partial<Track> = {}
): Track[] {
	const leftClip = makeClip({
		id: 'left',
		startTime: 0,
		duration: 2,
		sourceStart: 1,
		...left
	});
	const rightClip = makeClip({
		id: 'right',
		startTime: leftClip.startTime + leftClip.duration,
		duration: 3,
		sourceStart: 2,
		...right
	});
	return [makeTrack([leftClip, rightClip], track)];
}

function clipOf(result: { tracks: Track[] }, id: string, trackId = 'track-1'): Clip {
	const clip = result.tracks
		.find((track) => track.id === trackId)
		?.clips.find((candidate) => candidate.id === id);
	if (!clip) throw new Error(`missing clip ${id}`);
	return clip;
}

beforeEach(() => {
	setProjectFrameRate(FPS);
});

describe('roll edit planning', () => {
	test('moves the cut one frame forward and backward while keeping the pair total fixed', () => {
		const tracks = pair();

		const forward = planClipRoll(tracks, ['left'], 'forward', 'frame');
		expect(forward.changed).toBe(true);
		expect(forward.changedClipIds).toEqual(['left', 'right']);
		const forwardLeft = clipOf(forward, 'left');
		const forwardRight = clipOf(forward, 'right');
		expect(forwardLeft.duration).toBeCloseTo(2 + FRAME, 8);
		expect(forwardLeft.startTime).toBe(0);
		expect(forwardLeft.sourceStart).toBe(1);
		expect(forwardRight.startTime).toBeCloseTo(2 + FRAME, 8);
		expect(forwardRight.duration).toBeCloseTo(3 - FRAME, 8);
		expect(forwardRight.sourceStart).toBeCloseTo(2 + FRAME, 8);
		expect(forwardLeft.duration + forwardRight.duration).toBeCloseTo(5, 8);

		const backward = planClipRoll(tracks, ['right'], 'backward', 'frame');
		expect(backward.changed).toBe(true);
		const backwardLeft = clipOf(backward, 'left');
		const backwardRight = clipOf(backward, 'right');
		expect(backwardLeft.duration).toBeCloseTo(2 - FRAME, 8);
		expect(backwardRight.startTime).toBeCloseTo(2 - FRAME, 8);
		expect(backwardRight.duration).toBeCloseTo(3 + FRAME, 8);
		expect(backwardRight.sourceStart).toBeCloseTo(2 - FRAME, 8);
		expect(backwardLeft.duration + backwardRight.duration).toBeCloseTo(5, 8);
		expect(tracks[0].clips[0].duration).toBe(2);
	});

	test('moves the cut by one second in both directions', () => {
		const tracks = pair(
			{ startTime: 0, duration: 3 },
			{ startTime: 3, duration: 3, sourceStart: 3 }
		);

		const forward = planClipRoll(tracks, ['left'], 'forward', 'second');
		expect(clipOf(forward, 'left').duration).toBe(4);
		expect(clipOf(forward, 'right').startTime).toBe(4);
		expect(clipOf(forward, 'right').duration).toBe(2);
		expect(clipOf(forward, 'right').sourceStart).toBe(4);
		expect(clipOf(forward, 'left').duration + clipOf(forward, 'right').duration).toBe(6);

		const backward = planClipRoll(tracks, ['left'], 'backward', 'second');
		expect(clipOf(backward, 'left').duration).toBe(2);
		expect(clipOf(backward, 'right').startTime).toBe(2);
		expect(clipOf(backward, 'right').duration).toBe(4);
		expect(clipOf(backward, 'right').sourceStart).toBe(2);
	});

	test('prefers the outgoing cut and falls back to the incoming cut', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 2 }),
				makeClip({ id: 'b', startTime: 2, duration: 2 }),
				makeClip({ id: 'c', startTime: 4, duration: 2 })
			])
		];
		expect(getClipRollTarget(tracks, 'a')?.boundary).toBe(2);
		expect(getClipRollTarget(tracks, 'b')?.boundary).toBe(4);
		expect(getClipRollTarget(tracks, 'b')?.leftClipId).toBe('b');
		expect(getClipRollTarget(tracks, 'b')?.rightClipId).toBe('c');
		expect(getClipRollTarget(tracks, 'c')?.boundary).toBe(4);
		expect(getClipRollTarget(tracks, 'c')?.leftClipId).toBe('b');
	});

	test('rolls a pair once even when both clips are selected', () => {
		const tracks = pair();

		const result = planClipRoll(tracks, ['left', 'right'], 'forward', 'frame');
		expect(result.changedClipIds).toEqual(['left', 'right']);
		expect(clipOf(result, 'left').duration).toBeCloseTo(2 + FRAME, 8);
		expect(clipOf(result, 'right').duration).toBeCloseTo(3 - FRAME, 8);
		expect(clipOf(result, 'left').duration + clipOf(result, 'right').duration).toBeCloseTo(5, 8);
	});

	test('bounds the left clip at its remaining source', () => {
		const tracks = pair(
			{ startTime: 0, duration: 2, sourceStart: 0, sourceDuration: 4 },
			{ startTime: 2, duration: 4, sourceStart: 2, sourceDuration: 10 }
		);

		const first = planClipRoll(tracks, ['left'], 'forward', 'second');
		expect(clipOf(first, 'left').duration).toBe(3);
		const second = planClipRoll(first.tracks, ['left'], 'forward', 'second');
		expect(clipOf(second, 'left').duration).toBe(4);
		const third = planClipRoll(second.tracks, ['left'], 'forward', 'second');
		expect(third.changed).toBe(false);
		expect(third.tracks).toBe(second.tracks);
	});

	test('bounds the right clip at its source start when rolling backward', () => {
		const tracks = pair(
			{ startTime: 0, duration: 3 },
			{ startTime: 3, duration: 2, sourceStart: 0.5, sourceDuration: 10 }
		);

		const result = planClipRoll(tracks, ['left'], 'backward', 'second');
		expect(result.changed).toBe(true);
		expect(clipOf(result, 'left').duration).toBeCloseTo(2.5, 8);
		expect(clipOf(result, 'right').startTime).toBeCloseTo(2.5, 8);
		expect(clipOf(result, 'right').duration).toBeCloseTo(2.5, 8);
		expect(clipOf(result, 'right').sourceStart).toBeCloseTo(0, 8);
		expect(clipOf(result, 'left').duration + clipOf(result, 'right').duration).toBeCloseTo(5, 8);

		const edge = planClipRoll(result.tracks, ['left'], 'backward', 'frame');
		expect(edge.changed).toBe(false);
	});

	test('respects speed when converting timeline steps to source limits', () => {
		const tracks = pair(
			{
				startTime: 0,
				duration: 2,
				speed: 2,
				sourceStart: 0,
				sourceDuration: 5
			},
			{
				startTime: 2,
				duration: 2,
				speed: 0.5,
				sourceStart: 0.5,
				sourceDuration: 10
			}
		);

		const forward = planClipRoll(tracks, ['left'], 'forward', 'second');
		expect(clipOf(forward, 'left').duration).toBeCloseTo(2.5, 8);
		expect(clipOf(forward, 'right').sourceStart).toBeCloseTo(23 / FPS, 8);
		expect(clipOf(forward, 'right').duration).toBeCloseTo(1.5, 8);
		expect(clipOf(forward, 'left').duration + clipOf(forward, 'right').duration).toBeCloseTo(4, 8);

		const backward = planClipRoll(tracks, ['left'], 'backward', 'second');
		expect(clipOf(backward, 'left').duration).toBe(1);
		expect(clipOf(backward, 'right').startTime).toBe(1);
		expect(clipOf(backward, 'right').duration).toBe(3);
		expect(clipOf(backward, 'right').sourceStart).toBe(0);
		expect(clipOf(backward, 'left').duration + clipOf(backward, 'right').duration).toBe(4);
	});

	test('keeps at least one frame in both clips', () => {
		const leftAtMinimum = [
			makeTrack([
				makeClip({ id: 'left', startTime: 0, duration: FRAME, sourceStart: 1 }),
				makeClip({ id: 'right', startTime: FRAME, duration: 2, sourceStart: 1 })
			])
		];
		const shrinkLeft = planClipRoll(leftAtMinimum, ['left'], 'backward', 'frame');
		expect(shrinkLeft.changed).toBe(false);
		expect(shrinkLeft.tracks).toBe(leftAtMinimum);

		const rightAtMinimum = [
			makeTrack([
				makeClip({ id: 'left', startTime: 0, duration: 2, sourceStart: 0 }),
				makeClip({ id: 'right', startTime: 2, duration: FRAME, sourceStart: 1 })
			])
		];
		const shrinkRight = planClipRoll(rightAtMinimum, ['left'], 'forward', 'frame');
		expect(shrinkRight.changed).toBe(false);
		expect(shrinkRight.tracks).toBe(rightAtMinimum);
	});

	test('skips locked tracks and leaves the cut untouched', () => {
		const tracks = pair({}, {}, { locked: true });
		expect(getClipRollTarget(tracks, 'left')?.locked).toBe(true);
		const result = planClipRoll(tracks, ['left'], 'forward', 'second');
		expect(result).toEqual({ tracks, changed: false, changedClipIds: [] });
		expect(result.tracks).toBe(tracks);
	});

	test('ignores gaps, different tracks and empty selections', () => {
		const gapped = [
			makeTrack([
				makeClip({ id: 'left', startTime: 0, duration: 2 }),
				makeClip({ id: 'right', startTime: 2.5, duration: 2 })
			])
		];
		expect(getClipRollTarget(gapped, 'left')).toBeNull();
		expect(planClipRoll(gapped, ['left'], 'forward', 'frame').changed).toBe(false);

		const splitTracks = [
			makeTrack([makeClip({ id: 'left', startTime: 0, duration: 2 })]),
			makeTrack([makeClip({ id: 'right', startTime: 2, duration: 2 })], { id: 'track-2' })
		];
		expect(getClipRollTarget(splitTracks, 'left')).toBeNull();
		expect(planClipRoll(splitTracks, ['left', 'right'], 'forward', 'frame').changed).toBe(false);

		const empty = planClipRoll(gapped, [], 'forward', 'frame');
		expect(empty).toEqual({ tracks: gapped, changed: false, changedClipIds: [] });
	});

	test('rolls frozen and reversed clips within their source bounds', () => {
		const tracks = pair(
			{ startTime: 0, duration: 2, frozen: true, sourceStart: 5, sourceDuration: 5 },
			{
				startTime: 2,
				duration: 2,
				reversed: true,
				sourceStart: 1,
				sourceDuration: 4
			}
		);
		const forward = planClipRoll(tracks, ['left'], 'forward', 'second');
		expect(clipOf(forward, 'left').duration).toBe(3);
		expect(clipOf(forward, 'right').startTime).toBe(3);
		expect(clipOf(forward, 'right').duration).toBe(1);
		expect(clipOf(forward, 'right').sourceStart).toBe(1);
		expect(clipOf(forward, 'left').duration + clipOf(forward, 'right').duration).toBe(4);

		const backward = planClipRoll(tracks, ['left'], 'backward', 'second');
		expect(clipOf(backward, 'left').duration).toBe(1);
		expect(clipOf(backward, 'right').startTime).toBe(1);
		expect(clipOf(backward, 'right').duration).toBe(3);
		expect(clipOf(backward, 'right').sourceStart).toBe(1);
		expect(clipOf(backward, 'left').duration + clipOf(backward, 'right').duration).toBe(4);
		const edge = planClipRoll(backward.tracks, ['left'], 'backward', 'frame');
		expect(edge.changed).toBe(false);
	});

	test('keeps the pair total exact when the outer edge is not frame aligned', () => {
		const tracks = pair(
			{ startTime: 0, duration: 2 },
			{ startTime: 2, duration: 3.926759, sourceStart: 2 }
		);
		const result = planClipRoll(tracks, ['left'], 'forward', 'second');
		const left = clipOf(result, 'left');
		const right = clipOf(result, 'right');
		expect(left.duration).toBe(3);
		expect(right.duration).toBeCloseTo(2.926759, 8);
		expect(left.duration + right.duration).toBeCloseTo(5.926759, 8);
	});

	test('uses the live project frame rate for one-frame rolls', () => {
		setProjectFrameRate(24);
		const tracks = pair(
			{ startTime: 0, duration: 2 },
			{ startTime: 2, duration: 3, sourceStart: 2 }
		);
		const result = planClipRoll(tracks, ['left'], 'forward', 'frame');
		expect(clipOf(result, 'left').duration).toBeCloseTo(2 + 1 / 24, 8);
		expect(clipOf(result, 'right').duration).toBeCloseTo(3 - 1 / 24, 8);
	});
});
