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

const { detectSilentRanges, getClipSilenceCutRanges } = await import('./silence');
const { planSilenceCut } = await import('./silence-cut');
const { setProjectFrameRate } = await import('./timeline');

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

function makeTrack(clips: Clip[], overrides: Partial<Track> = {}): Track {
	return {
		id: 'track-1',
		name: 'Track 1',
		type: 'audio',
		color: 'green',
		muted: false,
		locked: false,
		volume: 1,
		pan: 0,
		...overrides,
		clips
	};
}

function makeAudioBuffer(samples: number[], sampleRate: number): AudioBuffer {
	const data = new Float32Array(samples);
	return {
		numberOfChannels: 1,
		sampleRate,
		length: data.length,
		getChannelData: () => data
	} as unknown as AudioBuffer;
}

function makeIdGenerator(): (prefix: string) => string {
	let sequence = 0;
	return (prefix) => {
		sequence += 1;
		return `${prefix}-${sequence}`;
	};
}

beforeEach(() => {
	setProjectFrameRate(30);
});

describe('silence detection', () => {
	test('finds stretches under the threshold and ignores short dips', () => {
		// 2 s at 100 Hz; quiet from 0.5 s to 1.5 s, capped by a short 0.2 s dip
		const samples = new Array(200).fill(0.5);
		for (let index = 50; index < 150; index += 1) samples[index] = 0;
		for (let index = 170; index < 190; index += 1) samples[index] = 0;
		const buffer = makeAudioBuffer(samples, 100);

		const found = detectSilentRanges(buffer, { thresholdDb: -40, minDuration: 0.5 });
		expect(found).toEqual([{ start: 0.5, end: 1.5 }]);

		const onlyLong = detectSilentRanges(buffer, { thresholdDb: -40, minDuration: 1.5 });
		expect(onlyLong).toEqual([]);
	});
});

describe('silence cut range planning', () => {
	test('pads each silence edge so about 0.1 s of air stays in the clip', () => {
		setProjectFrameRate(20);
		const ranges = getClipSilenceCutRanges([{ start: 1, end: 3 }], {
			startTime: 10,
			duration: 10,
			sourceStart: 0,
			speed: 1
		});

		expect(ranges).toEqual([{ start: 11.05, end: 12.95 }]);
		const removed = ranges[0].end - ranges[0].start;
		expect(2 - removed).toBeCloseTo(0.1, 6);
	});

	test('maps source time through sourceStart and speed and drops out-of-clip ranges', () => {
		setProjectFrameRate(20);
		const ranges = getClipSilenceCutRanges(
			[
				{ start: 1, end: 2 },
				{ start: 0, end: 0.4 },
				{ start: 9, end: 10 }
			],
			{ startTime: 4, duration: 4, sourceStart: 0.5, speed: 2 }
		);

		expect(ranges).toEqual([{ start: 4.3, end: 4.7 }]);
	});

	test('merges overlapping cuts and never removes the whole clip', () => {
		setProjectFrameRate(20);
		const overlapping = getClipSilenceCutRanges(
			[
				{ start: 1, end: 2.5 },
				{ start: 2, end: 3 }
			],
			{ startTime: 0, duration: 4 }
		);
		expect(overlapping).toEqual([{ start: 1.05, end: 2.95 }]);

		const wholeClip = getClipSilenceCutRanges(
			[
				{ start: 0, end: 2 },
				{ start: 0.2, end: 0.28 }
			],
			{ startTime: 0, duration: 2 }
		);
		expect(wholeClip).toEqual([]);
	});
});

describe('silence removal on the timeline', () => {
	test('cuts every range, closes gaps on the same track and leaves other tracks alone', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'voice', startTime: 0, duration: 10, sourceStart: 0 }),
				makeClip({ id: 'after', startTime: 10, duration: 2, sourceStart: 0 })
			]),
			makeTrack([makeClip({ id: 'video', startTime: 0, duration: 10 })], {
				id: 'track-video',
				type: 'video'
			})
		];

		const result = planSilenceCut(
			tracks,
			'voice',
			[
				{ start: 1, end: 3 },
				{ start: 6, end: 8 }
			],
			makeIdGenerator()
		);

		expect(result.changed).toBe(true);
		expect(result.removedRanges).toBe(2);
		expect(result.removedDuration).toBe(4);
		expect(result.remainingClipIds).toHaveLength(3);

		const audioClips = result.tracks[0].clips;
		expect(audioClips.map((clip) => clip.startTime)).toEqual([0, 1, 4, 6]);
		expect(audioClips.map((clip) => clip.duration)).toEqual([1, 3, 2, 2]);
		expect(audioClips[0].sourceStart).toBe(0);
		expect(audioClips[1].sourceStart).toBe(3);
		expect(audioClips[2].sourceStart).toBe(8);
		expect(audioClips[3].id).toBe('after');
		// the pieces sit flush against each other with no gap
		for (let index = 1; index < audioClips.length; index += 1) {
			const previous = audioClips[index - 1];
			expect(audioClips[index].startTime).toBeCloseTo(previous.startTime + previous.duration, 6);
		}
		expect(result.remainingClipIds).toEqual(audioClips.slice(0, 3).map((clip) => clip.id));

		expect(result.tracks[1]).toBe(tracks[1]);
		expect(result.tracks[1].clips[0].duration).toBe(10);
		// input tracks are not mutated
		expect(tracks[0].clips[0].duration).toBe(10);
	});

	test('does nothing on a locked track or without ranges', () => {
		const lockedTracks = [
			makeTrack([makeClip({ id: 'voice', startTime: 0, duration: 10 })], { locked: true })
		];
		const locked = planSilenceCut(lockedTracks, 'voice', [{ start: 1, end: 3 }], makeIdGenerator());
		expect(locked.changed).toBe(false);
		expect(locked.tracks).toBe(lockedTracks);
		expect(locked.remainingClipIds).toEqual(['voice']);

		const openTracks = [makeTrack([makeClip({ id: 'voice', startTime: 0, duration: 10 })])];
		const empty = planSilenceCut(openTracks, 'voice', [], makeIdGenerator());
		expect(empty.changed).toBe(false);
		expect(empty.tracks).toBe(openTracks);
		expect(empty.removedRanges).toBe(0);
	});
});
