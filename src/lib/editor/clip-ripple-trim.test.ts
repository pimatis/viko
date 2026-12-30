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

const { planClipRippleTrim } = await import('./clip-ripple-trim');
const { setProjectFrameRate } = await import('./timeline');
const { KEYMAP, SHORTCUT_PROFILES, profileShortcutSpec } = await import('./keymap');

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

describe('ripple trim planning', () => {
	test('previous trims the head to the playhead, advances the source and closes the gap', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 1, duration: 4, sourceStart: 2, sourceDuration: 20 }),
				makeClip({ id: 'b', startTime: 5, duration: 2, sourceStart: 1 })
			])
		];

		const result = planClipRippleTrim(tracks, [], 3, 'previous');
		expect(result.changed).toBe(true);
		expect(result.changedClipIds).toEqual(['a', 'b']);
		const a = clipOf(result, 'a');
		const b = clipOf(result, 'b');
		expect(a.startTime).toBe(1);
		expect(a.duration).toBe(2);
		expect(a.sourceStart).toBe(4);
		expect(b.startTime).toBe(3);
		expect(b.duration).toBe(2);
		expect(b.sourceStart).toBe(1);
		expect(tracks[0].clips[0].duration).toBe(4);
	});

	test('next trims the tail to the playhead and pulls later clips left', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 1, duration: 4, sourceStart: 2, sourceDuration: 20 }),
				makeClip({ id: 'b', startTime: 5, duration: 2, sourceStart: 1 })
			])
		];

		const result = planClipRippleTrim(tracks, [], 3, 'next');
		expect(result.changed).toBe(true);
		const a = clipOf(result, 'a');
		const b = clipOf(result, 'b');
		expect(a.startTime).toBe(1);
		expect(a.duration).toBe(2);
		expect(a.sourceStart).toBe(2);
		expect(b.startTime).toBe(3);
		expect(b.duration).toBe(2);
	});

	test('keeps gaps that follow the trimmed clip while removing the trimmed length', () => {
		const tracks = [
			makeTrack([
				makeClip({ id: 'a', startTime: 0, duration: 5 }),
				makeClip({ id: 'b', startTime: 6, duration: 2 })
			])
		];

		const result = planClipRippleTrim(tracks, [], 2, 'next');
		expect(clipOf(result, 'a').duration).toBe(2);
		expect(clipOf(result, 'b').startTime).toBe(3);
	});

	test('applies to every unlocked track when nothing is selected and skips locked tracks', () => {
		const lockedClip = makeClip({ id: 'locked', startTime: 0, duration: 5 });
		const tracks = [
			makeTrack(
				[
					makeClip({ id: 'video', startTime: 0, duration: 5 }),
					makeClip({ id: 'video-next', startTime: 5, duration: 2 })
				],
				{ id: 'video-track' }
			),
			makeTrack(
				[
					makeClip({ id: 'audio', startTime: 0, duration: 5, assetId: 'audio-asset' }),
					makeClip({ id: 'audio-next', startTime: 5, duration: 2 })
				],
				{ id: 'audio-track', type: 'audio' }
			),
			makeTrack([lockedClip, makeClip({ id: 'locked-next', startTime: 5, duration: 2 })], {
				id: 'locked-track',
				locked: true
			})
		];

		const result = planClipRippleTrim(tracks, [], 3, 'previous');
		expect(result.changed).toBe(true);
		expect(clipOf(result, 'video', 'video-track').duration).toBe(2);
		expect(clipOf(result, 'video-next', 'video-track').startTime).toBe(2);
		expect(clipOf(result, 'audio', 'audio-track').duration).toBe(2);
		expect(clipOf(result, 'audio-next', 'audio-track').startTime).toBe(2);
		expect(result.tracks[2]).toBe(tracks[2]);
		expect(clipOf(result, 'locked', 'locked-track').duration).toBe(5);
		expect(clipOf(result, 'locked-next', 'locked-track').startTime).toBe(5);
	});

	test('selection scopes the edit to selected clips under the playhead', () => {
		const tracks = [
			makeTrack([makeClip({ id: 'a', startTime: 0, duration: 5 })], { id: 'track-1' }),
			makeTrack([makeClip({ id: 'b', startTime: 0, duration: 5 })], { id: 'track-2' })
		];

		const scoped = planClipRippleTrim(tracks, ['a'], 2, 'next');
		expect(clipOf(scoped, 'a', 'track-1').duration).toBe(2);
		expect(scoped.tracks[1]).toBe(tracks[1]);
		expect(clipOf(scoped, 'b', 'track-2').duration).toBe(5);

		const offPlayhead = planClipRippleTrim(tracks, ['a'], 7, 'next');
		expect(offPlayhead.changed).toBe(false);
		expect(offPlayhead.tracks).toBe(tracks);

		const bothSelected = planClipRippleTrim(tracks, ['a', 'b'], 2, 'next');
		expect(clipOf(bothSelected, 'a', 'track-1').duration).toBe(2);
		expect(clipOf(bothSelected, 'b', 'track-2').duration).toBe(2);
	});

	test('does nothing at clip edges, outside clips or with a non-finite playhead', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 1, duration: 3 })])];
		for (const playhead of [0, 1, 4, 5, Number.NaN]) {
			for (const side of ['previous', 'next'] as const) {
				const result = planClipRippleTrim(tracks, [], playhead, side);
				expect(result.changed).toBe(false);
				expect(result.tracks).toBe(tracks);
			}
		}
	});

	test('leaves at least one frame when the playhead is near an edge', () => {
		const tracks = [makeTrack([makeClip({ id: 'a', startTime: 0, duration: 3 })])];

		const tailNearStart = planClipRippleTrim(tracks, [], FRAME / 4, 'next');
		expect(clipOf(tailNearStart, 'a').duration).toBe(FRAME);

		const headNearEnd = planClipRippleTrim(tracks, [], 3 - FRAME / 4, 'previous');
		const headClip = clipOf(headNearEnd, 'a');
		expect(headClip.duration).toBe(FRAME);
		expect(headClip.sourceStart).toBeCloseTo(3 - FRAME, 8);
	});

	test('respects the source window and speed when trimming the head', () => {
		const tracks = [
			makeTrack([
				makeClip({
					id: 'a',
					startTime: 0,
					duration: 2,
					sourceStart: 8,
					sourceDuration: 12,
					speed: 2
				})
			])
		];

		const result = planClipRippleTrim(tracks, [], 1, 'previous');
		const a = clipOf(result, 'a');
		expect(a.duration).toBe(1);
		expect(a.sourceStart).toBe(10);
		expect(a.sourceStart).toBeLessThanOrEqual(a.sourceDuration ?? 0);
		expect((a.sourceStart ?? 0) + 2).toBeLessThanOrEqual(a.sourceDuration ?? 0);
	});

	test('updates reversed source start on tail trim and leaves frozen source fixed', () => {
		const tracks = [
			makeTrack([
				makeClip({
					id: 'reversed',
					startTime: 0,
					duration: 4,
					sourceStart: 2,
					sourceDuration: 10,
					reversed: true
				}),
				makeClip({ id: 'frozen', startTime: 10, duration: 4, sourceStart: 5, frozen: true })
			])
		];

		const reversedResult = planClipRippleTrim(tracks, ['reversed'], 3, 'next');
		expect(clipOf(reversedResult, 'reversed').sourceStart).toBeCloseTo(3, 8);

		const frozenResult = planClipRippleTrim(tracks, ['frozen'], 12, 'previous');
		const frozen = clipOf(frozenResult, 'frozen');
		expect(frozen.duration).toBe(2);
		expect(frozen.sourceStart).toBe(5);
	});

	test('trims keyframes with the new clip bounds', () => {
		const clip = makeClip({
			id: 'a',
			startTime: 0,
			duration: 4,
			keyframes: [
				{ id: 'k0', property: 'opacity', time: 0, value: 0, easing: 'linear' },
				{ id: 'k1', property: 'opacity', time: 1, value: 25, easing: 'linear' },
				{ id: 'k2', property: 'opacity', time: 2, value: 50, easing: 'linear' },
				{ id: 'k3', property: 'opacity', time: 3, value: 75, easing: 'linear' },
				{ id: 'k4', property: 'opacity', time: 4, value: 100, easing: 'linear' }
			]
		});
		const tracks = [makeTrack([clip])];

		const head = planClipRippleTrim(tracks, ['a'], 1, 'previous');
		const headKeys = clipOf(head, 'a').keyframes ?? [];
		expect(headKeys.map((keyframe) => keyframe.time)).toEqual([0, 1, 2, 3]);
		expect(headKeys[0].value).toBe(25);

		const tail = planClipRippleTrim(tracks, ['a'], 2, 'next');
		const tailKeys = clipOf(tail, 'a').keyframes ?? [];
		expect(tailKeys.map((keyframe) => keyframe.time)).toEqual([0, 1, 2]);
		expect(tailKeys.at(-1)?.value).toBe(50);
	});
});

describe('ripple trim shortcuts', () => {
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

	test('Q and W ripple trim are bound conflict-free in all four profiles', () => {
		for (const profile of SHORTCUT_PROFILES) {
			expect(profileShortcutSpec(profile.id, 'ripple-trim-previous')).toEqual({ key: 'q' });
			expect(profileShortcutSpec(profile.id, 'ripple-trim-next')).toEqual({ key: 'w' });

			const seen = new Set<string>();
			for (const entry of KEYMAP) {
				const current = signature(profileShortcutSpec(profile.id, entry.id));
				expect(seen.has(current)).toBe(false);
				seen.add(current);
			}
			expect(profileShortcutSpec(profile.id, 'trim-start')).not.toEqual({ key: 'q' });
			expect(profileShortcutSpec(profile.id, 'trim-end')).not.toEqual({ key: 'w' });
		}
	});
});
