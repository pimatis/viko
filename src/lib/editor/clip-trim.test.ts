/// <reference types="bun" />
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { Clip, Keyframe, Track } from './timeline';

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

const { planClipTrim } = await import('./clip-trim');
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

function makeTrack(clips: Clip[], overrides: Partial<Track> & { id?: string } = {}): Track {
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

function clipOf(result: { tracks: Track[] }, id: string, trackId = 'track-1'): Clip {
	const clip = result.tracks
		.find((track) => track.id === trackId)
		?.clips.find((candidate) => candidate.id === id);
	if (!clip) throw new Error(`missing clip ${id}`);
	return clip;
}

function speedKeyframe(time: number, value: number): Keyframe {
	return { id: `speed-${time}-${value}`, time, property: 'speed', value, easing: 'linear' };
}

beforeEach(() => {
	setProjectFrameRate(FPS);
});

describe('keyboard clip trimming', () => {
	test('trims the clip start inward by one frame and one second', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 1, duration: 3, sourceStart: 2 })])];

		const frame = planClipTrim(tracks, ['a'], 'start', 'inward', false, 10);
		expect(frame.changed).toBe(true);
		expect(frame.changedClipIds).toEqual(['a']);
		const framed = clipOf(frame, 'a');
		expect(framed.startTime).toBeCloseTo(1 + FRAME, 8);
		expect(framed.duration).toBeCloseTo(3 - FRAME, 8);
		expect(framed.sourceStart).toBeCloseTo(2 + FRAME, 8);
		expect(framed.startTime + framed.duration).toBeCloseTo(4, 8);

		const second = planClipTrim(tracks, ['a'], 'start', 'inward', true, 10);
		const seconded = clipOf(second, 'a');
		expect(seconded.startTime).toBeCloseTo(2, 8);
		expect(seconded.duration).toBeCloseTo(2, 8);
		expect(seconded.sourceStart).toBeCloseTo(3, 8);
		expect(seconded.startTime + seconded.duration).toBeCloseTo(4, 8);
	});

	test('trims the clip end inward by one frame and one second', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 1, duration: 3, sourceStart: 2 })])];

		const frame = planClipTrim(tracks, ['a'], 'end', 'inward', false, 10);
		expect(frame.changed).toBe(true);
		const framed = clipOf(frame, 'a');
		expect(framed.startTime).toBe(1);
		expect(framed.duration).toBeCloseTo(3 - FRAME, 8);
		expect(framed.sourceStart).toBe(2);
		expect(framed.startTime + framed.duration).toBeCloseTo(4 - FRAME, 8);

		const second = planClipTrim(tracks, ['a'], 'end', 'inward', true, 10);
		const seconded = clipOf(second, 'a');
		expect(seconded.startTime).toBe(1);
		expect(seconded.duration).toBeCloseTo(2, 8);
		expect(seconded.sourceStart).toBe(2);
		expect(seconded.startTime + seconded.duration).toBeCloseTo(3, 8);
	});

	test('extends the clip start outward by one frame and one second', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 2, duration: 2, sourceStart: 2 })])];

		const frame = planClipTrim(tracks, ['a'], 'start', 'outward', false, 10);
		expect(frame.changed).toBe(true);
		const framed = clipOf(frame, 'a');
		expect(framed.startTime).toBeCloseTo(2 - FRAME, 8);
		expect(framed.duration).toBeCloseTo(2 + FRAME, 8);
		expect(framed.sourceStart).toBeCloseTo(2 - FRAME, 8);
		expect(framed.startTime + framed.duration).toBeCloseTo(4, 8);

		const second = planClipTrim(tracks, ['a'], 'start', 'outward', true, 10);
		const seconded = clipOf(second, 'a');
		expect(seconded.startTime).toBeCloseTo(1, 8);
		expect(seconded.duration).toBeCloseTo(3, 8);
		expect(seconded.sourceStart).toBeCloseTo(1, 8);
		expect(seconded.startTime + seconded.duration).toBeCloseTo(4, 8);
	});

	test('extends the clip end outward by one frame and one second', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 1, duration: 2, sourceStart: 2 })])];

		const frame = planClipTrim(tracks, ['a'], 'end', 'outward', false, 10);
		expect(frame.changed).toBe(true);
		const framed = clipOf(frame, 'a');
		expect(framed.startTime).toBe(1);
		expect(framed.duration).toBeCloseTo(2 + FRAME, 8);
		expect(framed.sourceStart).toBe(2);
		expect(framed.startTime + framed.duration).toBeCloseTo(3 + FRAME, 8);

		const second = planClipTrim(tracks, ['a'], 'end', 'outward', true, 10);
		const seconded = clipOf(second, 'a');
		expect(seconded.startTime).toBe(1);
		expect(seconded.duration).toBeCloseTo(3, 8);
		expect(seconded.sourceStart).toBe(2);
		expect(seconded.startTime + seconded.duration).toBeCloseTo(4, 8);
	});

	test('stops outward trims at the source media boundaries', () => {
		const startAtOrigin = [
			makeTrack([makeClip({ id: 'a', startTime: 1, duration: 2, sourceStart: 0 })])
		];
		const blockedStart = planClipTrim(startAtOrigin, ['a'], 'start', 'outward', true, 10);
		expect(blockedStart.changed).toBe(false);
		expect(blockedStart.tracks).toBe(startAtOrigin);

		const shortSourceStart = [
			makeTrack([makeClip({ id: 'a', startTime: 2, duration: 2, sourceStart: 0.5 })])
		];
		const clampedStart = planClipTrim(shortSourceStart, ['a'], 'start', 'outward', true, 10);
		const started = clipOf(clampedStart, 'a');
		expect(started.startTime).toBeCloseTo(1.5, 8);
		expect(started.duration).toBeCloseTo(2.5, 8);
		expect(started.sourceStart).toBeCloseTo(0, 8);

		const endOfSource = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 1,
					duration: 2,
					sourceStart: 6,
					sourceDuration: 8
				})
			])
		];
		const blockedEnd = planClipTrim(endOfSource, ['a'], 'end', 'outward', true, 20);
		expect(blockedEnd.changed).toBe(false);
		expect(blockedEnd.tracks).toBe(endOfSource);

		const speedLimited = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 1,
					duration: 0.5,
					sourceStart: 2,
					sourceDuration: 4,
					speed: 2
				})
			])
		];
		const speedExtended = planClipTrim(speedLimited, ['a'], 'end', 'outward', true, 20);
		const extended = clipOf(speedExtended, 'a');
		// at 2x speed one timeline second consumes two source seconds, which is
		// exactly what remains from sourceStart 2 to sourceDuration 4
		expect(extended.duration).toBeCloseTo(1, 8);
		const speedBeyond = planClipTrim(speedExtended.tracks, ['a'], 'end', 'outward', true, 20);
		expect(speedBeyond.changed).toBe(false);
	});

	test('respects speed-curve source consumption when extending the end', () => {
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 1,
					sourceStart: 0,
					sourceDuration: 2,
					keyframes: [speedKeyframe(0, 1), speedKeyframe(1, 3)]
				})
			])
		];
		const result = planClipTrim(tracks, ['a'], 'end', 'outward', true, 10);
		// the ramped clip already consumes 2 source seconds across 1 timeline second
		expect(result.changed).toBe(false);
		expect(result.tracks).toBe(tracks);
	});

	test('stops outward trims at the neighboring clip edge and opens gaps inward', () => {
		const endNeighbor = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 1, sourceDuration: 10 }),
				makeClip({ id: 'b', startTime: 1.5, duration: 1.5, sourceDuration: 10 })
			])
		];
		const gapResult = planClipTrim(endNeighbor, ['a'], 'end', 'inward', false, 10);
		expect(gapResult.changed).toBe(true);
		expect(clipOf(gapResult, 'a').startTime + clipOf(gapResult, 'a').duration).toBeCloseTo(
			1 - FRAME,
			8
		);

		const endResult = planClipTrim(endNeighbor, ['a'], 'end', 'outward', true, 10);
		expect(endResult.changed).toBe(true);
		const extendedEnd = clipOf(endResult, 'a');
		expect(extendedEnd.duration).toBeCloseTo(1.5, 8);
		expect(extendedEnd.startTime + extendedEnd.duration).toBeCloseTo(1.5, 8);

		const endBlocked = planClipTrim(endResult.tracks, ['a'], 'end', 'outward', true, 10);
		expect(endBlocked.changed).toBe(false);

		const startNeighbor = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 1, sourceDuration: 10 }),
				makeClip({
					id: 'b',
					startTime: 1.5,
					duration: 1.5,
					sourceStart: 3,
					sourceDuration: 10
				})
			])
		];
		const startResult = planClipTrim(startNeighbor, ['b'], 'start', 'outward', true, 10);
		expect(startResult.changed).toBe(true);
		const extendedStart = clipOf(startResult, 'b');
		expect(extendedStart.startTime).toBeCloseTo(1, 8);
		expect(extendedStart.duration).toBeCloseTo(2, 8);
		expect(extendedStart.sourceStart).toBeCloseTo(2.5, 8);
	});

	test('keeps at least one frame when shortening', () => {
		const twoFrames = [makeTrack([makeClip({ id: 'a', startTime: 0, duration: 2 * FRAME })])];
		const shortened = planClipTrim(twoFrames, ['a'], 'end', 'inward', true, 10);
		expect(shortened.changed).toBe(true);
		expect(clipOf(shortened, 'a').duration).toBeCloseTo(FRAME, 8);

		const oneFrame = [makeTrack([makeClip({ id: 'a', startTime: 0, duration: FRAME })])];
		const blockedEnd = planClipTrim(oneFrame, ['a'], 'end', 'inward', false, 10);
		expect(blockedEnd.changed).toBe(false);
		expect(blockedEnd.tracks).toBe(oneFrame);

		const blockedStart = planClipTrim(oneFrame, ['a'], 'start', 'inward', false, 10);
		expect(blockedStart.changed).toBe(false);
		expect(blockedStart.tracks).toBe(oneFrame);
	});

	test('skips clips on locked tracks', () => {
		const locked = makeTrack([makeClip({ id: 'locked-clip', startTime: 1, duration: 3 })], {
			id: 'locked',
			locked: true
		});
		const free = makeTrack([makeClip({ id: 'free-clip', startTime: 1, duration: 3 })], {
			id: 'free'
		});
		const tracks = [locked, free];

		const onlyLocked = planClipTrim([locked], ['locked-clip'], 'end', 'inward', false, 10);
		expect(onlyLocked.changed).toBe(false);
		expect(onlyLocked.tracks[0]).toBe(locked);

		const mixed = planClipTrim(tracks, ['locked-clip', 'free-clip'], 'end', 'inward', false, 10);
		expect(mixed.changed).toBe(true);
		expect(mixed.changedClipIds).toEqual(['free-clip']);
		expect(mixed.tracks[0]).toBe(locked);
		expect(clipOf(mixed, 'locked-clip', 'locked').duration).toBe(3);
		expect(clipOf(mixed, 'free-clip', 'free').duration).toBeCloseTo(3 - FRAME, 8);
	});

	test('rounds the target edge to a frame boundary', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'a', startTime: 0, duration: 1.03, sourceDuration: 10 })])
		];
		const result = planClipTrim(tracks, ['a'], 'end', 'inward', false, 10);
		expect(result.changed).toBe(true);
		const clip = clipOf(result, 'a');
		expect(clip.startTime + clip.duration).toBeCloseTo(1, 8);
		expect(clip.duration).toBeCloseTo(1, 8);
	});

	test('returns a no-op for empty selections and missing clips', () => {
		const tracks = [makeTrack([makeClip({ id: 'a' })])];
		const empty = planClipTrim(tracks, [], 'start', 'inward', false, 10);
		expect(empty).toEqual({ tracks, changed: false, changedClipIds: [] });
		expect(empty.tracks).toBe(tracks);

		const missing = planClipTrim(tracks, ['missing'], 'end', 'outward', true, 10);
		expect(missing).toEqual({ tracks, changed: false, changedClipIds: [] });
		expect(missing.tracks).toBe(tracks);
	});

	test('applies the same trim to every selected clip and leaves others alone', () => {
		const tracks = [
			makeTrack(
				[
					makeClip({ id: 'a', startTime: 0, duration: 2 }),
					makeClip({ id: 'b', startTime: 3, duration: 2 }),
					makeClip({ id: 'c', startTime: 6, duration: 2 })
				],
				{ id: 'v1' }
			),
			makeTrack([makeClip({ id: 'd', startTime: 1, duration: 4 })], { id: 'v2' })
		];

		const result = planClipTrim(tracks, ['a', 'd'], 'end', 'inward', false, 10);
		expect(result.changed).toBe(true);
		expect(result.changedClipIds).toEqual(['a', 'd']);
		expect(clipOf(result, 'a', 'v1').duration).toBeCloseTo(2 - FRAME, 8);
		expect(clipOf(result, 'b', 'v1').duration).toBe(2);
		expect(clipOf(result, 'c', 'v1').duration).toBe(2);
		expect(clipOf(result, 'd', 'v2').duration).toBeCloseTo(4 - FRAME, 8);
		// unselected clips keep their original object identity
		expect(clipOf(result, 'b', 'v1')).toBe(tracks[0].clips[1]);
		expect(clipOf(result, 'c', 'v1')).toBe(tracks[0].clips[2]);
	});
});
