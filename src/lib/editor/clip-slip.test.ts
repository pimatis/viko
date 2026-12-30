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

const { getClipSlipLimits, planClipSlip } = await import('./clip-slip');
const { setProjectFrameRate } = await import('./timeline');

const FPS = 30;
const FRAME = 1 / FPS;

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 3,
		duration: 2,
		assetId: 'asset',
		sourceStart: 2,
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

describe('clip source slip planning', () => {
	test('slips forward and backward by one frame without moving the clip', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', sourceStart: 2 })])];

		const forward = planClipSlip(tracks, ['a'], 'forward', 'frame');
		expect(forward.changed).toBe(true);
		expect(forward.changedClipIds).toEqual(['a']);
		const moved = clipOf(forward, 'a');
		expect(moved.sourceStart).toBeCloseTo(2 + FRAME, 8);
		expect(moved.startTime).toBe(3);
		expect(moved.duration).toBe(2);

		const backward = planClipSlip(tracks, ['a'], 'backward', 'frame');
		const back = clipOf(backward, 'a');
		expect(back.sourceStart).toBeCloseTo(2 - FRAME, 8);
		expect(back.startTime).toBe(3);
		expect(back.duration).toBe(2);
		expect(tracks[0].clips[0].sourceStart).toBe(2);
	});

	test('slips by one second in both directions', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', sourceStart: 3 })])];

		expect(clipOf(planClipSlip(tracks, ['a'], 'forward', 'second'), 'a').sourceStart).toBe(4);
		expect(clipOf(planClipSlip(tracks, ['a'], 'backward', 'second'), 'a').sourceStart).toBe(2);
	});

	test('clamps source start between zero and source duration minus window', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'a', startTime: 3, duration: 2, sourceStart: 7.5 })])
		];

		const edge = planClipSlip(tracks, ['a'], 'forward', 'second');
		expect(clipOf(edge, 'a').sourceStart).toBe(8);
		expect(clipOf(edge, 'a').startTime).toBe(3);
		expect(clipOf(edge, 'a').duration).toBe(2);

		const pastEdge = planClipSlip(edge.tracks, ['a'], 'forward', 'frame');
		expect(pastEdge.changed).toBe(false);
		expect(pastEdge.tracks).toBe(edge.tracks);

		const nearZero = [makeTrack([makeClip({ id: 'a', sourceStart: 0.5 })])];
		const zero = planClipSlip(nearZero, ['a'], 'backward', 'second');
		expect(zero.changed).toBe(true);
		expect(clipOf(zero, 'a').sourceStart).toBe(0);

		const atZero = planClipSlip(zero.tracks, ['a'], 'backward', 'frame');
		expect(atZero.changed).toBe(false);
		expect(atZero.tracks).toBe(zero.tracks);
	});

	test('uses the speed-scaled source window for the upper bound', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'a', startTime: 0, duration: 2, speed: 2, sourceStart: 5.5 })])
		];
		expect(getClipSlipLimits(tracks[0].clips[0]).maxSourceStart).toBe(6);

		const result = planClipSlip(tracks, ['a'], 'forward', 'second');
		expect(clipOf(result, 'a').sourceStart).toBe(6);
		expect(planClipSlip(result.tracks, ['a'], 'forward', 'frame').changed).toBe(false);
	});

	test('holds a frozen clip to a one-frame source window', () => {
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 2,
					frozen: true,
					sourceStart: 4.5,
					sourceDuration: 5
				})
			])
		];
		expect(getClipSlipLimits(tracks[0].clips[0]).maxSourceStart).toBeCloseTo(5 - FRAME, 8);

		const frame = planClipSlip(
			[makeTrack([makeClip({ id: 'a', frozen: true, sourceStart: 0 })])],
			['a'],
			'forward',
			'frame'
		);
		expect(clipOf(frame, 'a').sourceStart).toBeCloseTo(FRAME, 8);

		const result = planClipSlip(tracks, ['a'], 'forward', 'second');
		expect(clipOf(result, 'a').sourceStart).toBeCloseTo(5 - FRAME, 8);
		expect(planClipSlip(result.tracks, ['a'], 'forward', 'frame').changed).toBe(false);
	});

	test('skips locked tracks and clips without a media source', () => {
		const locked = makeTrack([makeClip({ id: 'locked', sourceStart: 2 })], {
			id: 'locked-track',
			locked: true
		});
		const free = makeTrack([
			makeClip({ id: 'free', sourceStart: 2 }),
			makeClip({ id: 'text', assetId: undefined, sourceStart: 2 })
		]);
		const tracks = [locked, free];

		const result = planClipSlip(tracks, ['locked', 'free', 'text'], 'forward', 'second');
		expect(result.changed).toBe(true);
		expect(result.changedClipIds).toEqual(['free']);
		expect(result.tracks[0]).toBe(locked);
		expect(clipOf(result, 'locked', 'locked-track').sourceStart).toBe(2);
		expect(clipOf(result, 'free').sourceStart).toBe(3);
		expect(clipOf(result, 'text').sourceStart).toBe(2);
	});

	test('slips all selected clips in one plan and skips impossible windows', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', sourceStart: 1 }),
				makeClip({ id: 'b', sourceStart: 4 }),
				makeClip({ id: 'wide', duration: 12, sourceStart: 0, sourceDuration: 10 })
			])
		];

		const result = planClipSlip(tracks, ['a', 'b', 'wide'], 'forward', 'second');
		expect(result.changedClipIds).toEqual(['a', 'b']);
		expect(clipOf(result, 'a').sourceStart).toBe(2);
		expect(clipOf(result, 'b').sourceStart).toBe(5);
		expect(clipOf(result, 'wide').sourceStart).toBe(0);
	});

	test('uses the live project frame rate and reports no selection as unchanged', () => {
		setProjectFrameRate(24);
		const tracks = [makeTrack([makeClip({ id: 'a', sourceStart: 2 })])];

		const result = planClipSlip(tracks, ['a'], 'forward', 'frame');
		expect(clipOf(result, 'a').sourceStart).toBeCloseTo(2 + 1 / 24, 8);

		const empty = planClipSlip(tracks, [], 'forward', 'frame');
		expect(empty).toEqual({ tracks, changed: false, changedClipIds: [] });
		expect(empty.tracks).toBe(tracks);
	});
});
