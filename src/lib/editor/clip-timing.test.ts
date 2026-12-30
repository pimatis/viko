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

const { formatTimingInput, parseTimingInput, planClipTiming } = await import('./clip-timing');
const { setProjectFrameRate } = await import('./timeline');

const FPS = 30;
const FRAME = 1 / FPS;

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 1,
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

function clipOf(tracks: Track[], id: string): Clip {
	const clip = tracks.flatMap((track) => track.clips).find((item) => item.id === id);
	if (!clip) throw new Error(`missing clip ${id}`);
	return clip;
}

beforeEach(() => {
	setProjectFrameRate(FPS);
});

describe('timing input parsing and formatting', () => {
	test('parses seconds with dot or comma and rejects invalid input', () => {
		expect(parseTimingInput('2', 'seconds')).toBe(2);
		expect(parseTimingInput(' 1,25 ', 'seconds')).toBe(1.25);
		expect(parseTimingInput('.5', 'seconds')).toBe(0.5);
		expect(parseTimingInput('0', 'seconds')).toBe(0);
		expect(parseTimingInput('', 'seconds')).toBeNull();
		expect(parseTimingInput('-1', 'seconds')).toBeNull();
		expect(parseTimingInput('abc', 'seconds')).toBeNull();
		expect(parseTimingInput('Infinity', 'seconds')).toBeNull();
		expect(parseTimingInput('1.2.3', 'seconds')).toBeNull();
	});

	test('parses HH:MM:SS:FF timecode and enforces frame rollover', () => {
		expect(parseTimingInput('00:00:03:15', 'timecode')).toBe(3.5);
		expect(parseTimingInput('01:02:03:06', 'timecode')).toBe(3723.2);
		expect(parseTimingInput('00:00:00:29', 'timecode')).toBeCloseTo(29 / FPS, 8);
		expect(parseTimingInput('00:00:00:30', 'timecode')).toBeNull();
		expect(parseTimingInput('00:00:01:00', 'timecode', 24)).toBe(1);
		expect(parseTimingInput('00:00:00:24', 'timecode', 24)).toBeNull();
		expect(parseTimingInput('00:60:00:00', 'timecode')).toBeNull();
		expect(parseTimingInput('00:00:60:00', 'timecode')).toBeNull();
		expect(parseTimingInput('00:00:01', 'timecode')).toBeNull();
		expect(parseTimingInput('2', 'timecode')).toBeNull();
	});

	test('formats snapped seconds and timecode for the inputs', () => {
		expect(formatTimingInput(2, 'seconds')).toBe('2');
		expect(formatTimingInput(1.02, 'seconds')).toBe('1.0333');
		expect(formatTimingInput(3.5, 'timecode')).toBe('00:00:03:15');
		expect(formatTimingInput(1.01, 'timecode')).toBe('00:00:01:00');
	});
});

describe('clip timing planning', () => {
	test('sets frame-rounded start and duration from seconds without touching other clips', () => {
		const other = makeClip({ id: 'other', startTime: 5, duration: 1 });
		const tracks = [makeTrack([makeClip(), other])];

		const result = planClipTiming(tracks, 'clip-a', {
			start: '1.02',
			duration: '2.49',
			format: 'seconds'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.changed).toBe(true);
		expect(result.startTime).toBeCloseTo(31 / FPS, 8);
		expect(result.duration).toBeCloseTo(75 / FPS, 8);
		const updated = clipOf(result.tracks, 'clip-a');
		expect(updated.startTime).toBeCloseTo(31 / FPS, 8);
		expect(updated.duration).toBeCloseTo(75 / FPS, 8);
		expect(updated.sourceStart).toBe(0);
		expect(clipOf(result.tracks, 'other')).toEqual(other);
		// original tracks stay untouched
		expect(clipOf(tracks, 'clip-a').startTime).toBe(1);
	});

	test('accepts timecode start and duration', () => {
		const tracks = [makeTrack([makeClip({ sourceDuration: 10 })])];
		const result = planClipTiming(tracks, 'clip-a', {
			start: '00:00:02:15',
			duration: '00:00:03:06',
			format: 'timecode'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.startTime).toBe(2.5);
		expect(result.duration).toBeCloseTo(3.2, 8);
		expect(clipOf(result.tracks, 'clip-a').startTime).toBe(2.5);
	});

	test('rejects invalid start, invalid duration and sub-frame durations', () => {
		const tracks = [makeTrack([makeClip()])];
		expect(
			planClipTiming(tracks, 'clip-a', { start: 'abc', duration: '1', format: 'seconds' })
		).toEqual({ ok: false, error: 'invalid-start' });
		expect(
			planClipTiming(tracks, 'clip-a', { start: '1', duration: 'nope', format: 'seconds' })
		).toEqual({ ok: false, error: 'invalid-duration' });
		expect(
			planClipTiming(tracks, 'clip-a', { start: '1', duration: '0', format: 'seconds' })
		).toEqual({ ok: false, error: 'min-duration' });
		expect(
			planClipTiming(tracks, 'clip-a', { start: '1', duration: '0.01', format: 'seconds' })
		).toEqual({ ok: false, error: 'min-duration' });
		expect(
			planClipTiming(tracks, 'clip-a', {
				start: '00:00:01:00',
				duration: '00:00:00:00',
				format: 'timecode'
			})
		).toEqual({ ok: false, error: 'min-duration' });
	});

	test('allows the one-frame minimum duration', () => {
		const tracks = [makeTrack([makeClip()])];
		const result = planClipTiming(tracks, 'clip-a', {
			start: '00:00:01:00',
			duration: '00:00:00:01',
			format: 'timecode'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.duration).toBeCloseTo(FRAME, 8);
	});

	test('blocks clips on locked tracks and reports missing clips', () => {
		const lockedTracks = [makeTrack([makeClip()], { locked: true })];
		expect(
			planClipTiming(lockedTracks, 'clip-a', {
				start: '2',
				duration: '1',
				format: 'seconds'
			})
		).toEqual({ ok: false, error: 'locked' });

		const tracks = [makeTrack([makeClip()])];
		expect(
			planClipTiming(tracks, 'missing', { start: '2', duration: '1', format: 'seconds' })
		).toEqual({ ok: false, error: 'not-found' });
	});

	test('returns no change for identical frame-snapped values', () => {
		const tracks = [makeTrack([makeClip({ startTime: 1, duration: 2 })])];
		const result = planClipTiming(tracks, 'clip-a', {
			start: '1.001',
			duration: '2.001',
			format: 'seconds'
		});
		expect(result).toEqual({ ok: true, changed: false, tracks, startTime: 1, duration: 2 });
	});

	test('keeps an untouched prefilled duration on non-frame-aligned media without source errors', () => {
		const tracks = [
			makeTrack([makeClip({ startTime: 0, duration: 5.957274, sourceDuration: 5.957274 })])
		];
		// the prefilled nearest frame (179 frames) would exceed the source; the
		// untouched field keeps the exact 5.957274 s while the start still rounds
		const result = planClipTiming(tracks, 'clip-a', {
			start: '1.02',
			duration: formatTimingInput(5.957274, 'seconds'),
			format: 'seconds'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.startTime).toBeCloseTo(31 / FPS, 8);
		expect(result.duration).toBe(5.957274);
		expect(clipOf(result.tracks, 'clip-a').duration).toBe(5.957274);

		const explicit = planClipTiming(tracks, 'clip-a', {
			start: '0',
			duration: '6',
			format: 'seconds'
		});
		expect(explicit).toEqual({ ok: false, error: 'source-limit' });
	});

	test('enforces the remaining source window for forward clips and speeds', () => {
		const tracks = [makeTrack([makeClip({ sourceStart: 6, sourceDuration: 10, duration: 2 })])];
		const tooLong = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '4.034',
			format: 'seconds'
		});
		expect(tooLong).toEqual({ ok: false, error: 'source-limit' });
		const fits = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '4',
			format: 'seconds'
		});
		expect(fits.ok).toBe(true);

		const fastTracks = [
			makeTrack([makeClip({ sourceStart: 6, sourceDuration: 10, duration: 1, speed: 2 })])
		];
		expect(
			planClipTiming(fastTracks, 'clip-a', {
				start: '1',
				duration: '2.034',
				format: 'seconds'
			})
		).toEqual({ ok: false, error: 'source-limit' });
		const fastFits = planClipTiming(fastTracks, 'clip-a', {
			start: '1',
			duration: '2',
			format: 'seconds'
		});
		expect(fastFits.ok).toBe(true);
	});

	test('keeps the source top fixed when a reversed clip shortens and limits extension', () => {
		const tracks = [
			makeTrack([makeClip({ sourceStart: 2, sourceDuration: 10, duration: 3, reversed: true })])
		];
		const shorter = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '2',
			format: 'seconds'
		});
		expect(shorter.ok).toBe(true);
		if (!shorter.ok) return;
		const updated = clipOf(shorter.tracks, 'clip-a');
		// window top stays at 2 + 3 = 5; the shorter 2s window starts at source 3
		expect(updated.sourceStart).toBe(3);
		expect(updated.duration).toBe(2);

		const tooLong = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '5.034',
			format: 'seconds'
		});
		expect(tooLong).toEqual({ ok: false, error: 'source-limit' });
		const longest = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '5',
			format: 'seconds'
		});
		expect(longest.ok).toBe(true);
	});

	test('ignores source limits for frozen holds and clips without media', () => {
		const frozenTracks = [
			makeTrack([makeClip({ frozen: true, sourceStart: 9, sourceDuration: 10 })])
		];
		const frozen = planClipTiming(frozenTracks, 'clip-a', {
			start: '3',
			duration: '8',
			format: 'seconds'
		});
		expect(frozen.ok).toBe(true);
		if (!frozen.ok) return;
		expect(clipOf(frozen.tracks, 'clip-a').sourceStart).toBe(9);
		expect(clipOf(frozen.tracks, 'clip-a').duration).toBe(8);

		const textTracks = [
			makeTrack([makeClip({ assetId: undefined, sourceDuration: 0, duration: 2 })])
		];
		expect(
			planClipTiming(textTracks, 'clip-a', {
				start: '0',
				duration: '10',
				format: 'seconds'
			}).ok
		).toBe(true);
	});

	test('trims end keyframes to the new duration and keeps earlier ones', () => {
		const tracks = [
			makeTrack([
				makeClip({
					duration: 3,
					keyframes: [
						{ id: 'k0', property: 'opacity', value: 0, time: 0, easing: 'linear' },
						{ id: 'k1', property: 'opacity', value: 1, time: 1, easing: 'linear' },
						{ id: 'k2', property: 'opacity', value: 0, time: 2.5, easing: 'linear' }
					]
				})
			])
		];
		const result = planClipTiming(tracks, 'clip-a', {
			start: '1',
			duration: '1.5',
			format: 'seconds'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const updated = clipOf(result.tracks, 'clip-a');
		expect(updated.keyframes?.some((keyframe) => keyframe.id === 'k2')).toBe(false);
		expect(updated.keyframes?.some((keyframe) => keyframe.id === 'k0')).toBe(true);
		expect(updated.keyframes?.some((keyframe) => keyframe.id === 'k1')).toBe(true);
		expect(
			updated.keyframes?.filter((keyframe) => keyframe.property === 'opacity').at(-1)?.time
		).toBe(1.5);
	});
});
