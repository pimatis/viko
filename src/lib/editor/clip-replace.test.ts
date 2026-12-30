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

const { isMediaCompatibleWithTrack, isReplaceableMediaClip, planReplaceMedia } =
	await import('./clip-replace');
const { setProjectFrameRate } = await import('./timeline');

const FPS = 30;
const FRAME = 1 / FPS;

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Old clip',
		startTime: 2,
		duration: 5,
		assetId: 'old-asset',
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

function clipOf(tracks: Track[], id: string): Clip {
	const clip = tracks.flatMap((track) => track.clips).find((item) => item.id === id);
	if (!clip) throw new Error(`missing clip ${id}`);
	return clip;
}

const videoAsset = (duration: number | null, id = 'new-asset') => ({
	id,
	name: 'New clip.mp4',
	kind: 'video' as const,
	duration
});

const audioAsset = (duration: number | null, id = 'new-audio') => ({
	id,
	name: 'New song.wav',
	kind: 'audio' as const,
	duration
});

beforeEach(() => {
	setProjectFrameRate(FPS);
});

describe('replace media compatibility', () => {
	test('matches audio tracks to audio assets and video tracks to video or image', () => {
		expect(isMediaCompatibleWithTrack('audio', 'audio')).toBe(true);
		expect(isMediaCompatibleWithTrack('audio', 'video')).toBe(false);
		expect(isMediaCompatibleWithTrack('audio', 'image')).toBe(false);
		expect(isMediaCompatibleWithTrack('video', 'video')).toBe(true);
		expect(isMediaCompatibleWithTrack('video', 'image')).toBe(true);
		expect(isMediaCompatibleWithTrack('video', 'audio')).toBe(false);
		expect(isMediaCompatibleWithTrack('subtitle', 'video')).toBe(false);
	});

	test('treats text, shape, caption, sticker and sequence clips as non-media', () => {
		expect(isReplaceableMediaClip(makeClip())).toBe(true);
		expect(isReplaceableMediaClip(makeClip({ assetId: undefined }))).toBe(false);
		expect(isReplaceableMediaClip(makeClip({ textStyle: { text: 'Title' } as never }))).toBe(false);
		expect(isReplaceableMediaClip(makeClip({ shapeStyle: {} as never }))).toBe(false);
		expect(isReplaceableMediaClip(makeClip({ caption: true }))).toBe(false);
		expect(isReplaceableMediaClip(makeClip({ sticker: 'star' }))).toBe(false);
		expect(isReplaceableMediaClip(makeClip({ sequence: { tracks: [] } }))).toBe(false);
	});
});

describe('replace media planning', () => {
	test('swaps the asset and name while preserving position, transform, effects and speed', () => {
		const effects = [{ id: 'fx', presetId: 'blur', intensity: 60 }];
		const visualTransform = {
			x: 40,
			y: 60,
			scale: 1.2,
			rotation: 12,
			flipX: true,
			flipY: false,
			blendMode: 'multiply' as const
		};
		const keyframes = [
			{ id: 'kf-1', time: 0, property: 'opacity' as const, value: 1, easing: 'linear' as const },
			{ id: 'kf-2', time: 4, property: 'opacity' as const, value: 0.5, easing: 'linear' as const }
		];
		const source = makeClip({
			duration: 4,
			sourceStart: 2,
			sourceDuration: 20,
			startTime: 2.5,
			visualTransform,
			effects,
			keyframes,
			opacity: 0.8,
			volume: 0.4,
			reversed: true,
			speed: 1.5
		});
		const tracks = [makeTrack([source])];

		const result = planReplaceMedia(tracks, source.id, videoAsset(10));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, source.id);
		expect(next.assetId).toBe('new-asset');
		expect(next.name).toBe('New clip.mp4');
		expect(next.startTime).toBe(2.5);
		expect(next.visualTransform).toEqual(visualTransform);
		expect(next.effects).toEqual(effects);
		expect(next.opacity).toBe(0.8);
		expect(next.volume).toBe(0.4);
		expect(next.reversed).toBe(true);
		expect(next.speed).toBe(1.5);
		expect(next.keyframes).toEqual(keyframes);
		expect(next.sourceStart).toBe(2);
		expect(next.sourceDuration).toBe(10);
		expect(next.duration).toBe(4);
		expect(result.shortened).toBe(false);
		// source input stays untouched
		expect(source.assetId).toBe('old-asset');
		expect(source.name).toBe('Old clip');
		expect(source.sourceDuration).toBe(20);
	});

	test('shortens the clip and source duration when the new media ends sooner', () => {
		const clip = makeClip({ duration: 8, sourceStart: 0, sourceDuration: 20 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(5));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.duration).toBe(5);
		expect(next.sourceStart ?? 0).toBe(0);
		expect(next.sourceDuration).toBe(5);
		expect(result.shortened).toBe(true);
	});

	test('keeps the source start and shrinks duration to the remaining new source', () => {
		const clip = makeClip({ duration: 6, sourceStart: 7, sourceDuration: 20 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(10));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.sourceStart).toBe(7);
		expect(next.duration).toBe(3);
		expect(next.sourceDuration).toBe(10);
		expect(result.shortened).toBe(true);
	});

	test('restarts from the beginning when the new media is shorter than the old source start', () => {
		const clip = makeClip({ duration: 9, sourceStart: 6, sourceDuration: 20 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(4));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.sourceStart).toBe(0);
		expect(next.duration).toBe(4);
		expect(next.sourceDuration).toBe(4);
		expect(result.shortened).toBe(true);
	});

	test('adapts duration around clip speed and keeps source consumption in bounds', () => {
		const clip = makeClip({ duration: 6, sourceStart: 1, sourceDuration: 20, speed: 2 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(6));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		// 5s of new source left after sourceStart=1, consumed at 2x -> 2.5s clip
		expect(next.sourceStart).toBe(1);
		expect(next.duration).toBeCloseTo(2.5, 6);
		expect(next.sourceDuration).toBe(6);
		expect(result.shortened).toBe(true);
	});

	test('trims end keyframes to the adapted duration and keeps earlier ones', () => {
		const clip = makeClip({
			duration: 6,
			sourceStart: 0,
			sourceDuration: 20,
			keyframes: [
				{ id: 'k0', time: 0, property: 'opacity', value: 1, easing: 'linear' },
				{ id: 'k2', time: 2, property: 'opacity', value: 0.5, easing: 'linear' },
				{ id: 'k5', time: 5, property: 'opacity', value: 0, easing: 'linear' }
			]
		});
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(3));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.duration).toBe(3);
		expect(next.keyframes?.filter((kf) => kf.property === 'opacity').map((kf) => kf.time)).toEqual([
			0, 2, 3
		]);
		expect(next.keyframes?.find((kf) => kf.id === 'k5')).toBeUndefined();
	});

	test('replaces with an image without shrinking the clip and clears the source window', () => {
		const clip = makeClip({ duration: 8, sourceStart: 4, sourceDuration: 20, speed: 2 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, {
			id: 'still',
			name: 'Still.png',
			kind: 'image',
			duration: null
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.assetId).toBe('still');
		expect(next.name).toBe('Still.png');
		expect(next.duration).toBe(8);
		expect(next.speed).toBe(2);
		expect(next.sourceStart).toBeUndefined();
		expect(next.sourceDuration).toBeUndefined();
		expect(result.shortened).toBe(false);
	});

	test('replaces an audio clip on an audio track and keeps audio fields', () => {
		const clip = makeClip({
			duration: 4,
			sourceStart: 1,
			sourceDuration: 8,
			volume: 0.7,
			audioFadeIn: 0.5
		});
		const tracks = [makeTrack([clip], { id: 'track-a', type: 'audio', name: 'Audio 1' })];

		const result = planReplaceMedia(tracks, clip.id, audioAsset(12));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.assetId).toBe('new-audio');
		expect(next.name).toBe('New song.wav');
		expect(next.volume).toBe(0.7);
		expect(next.audioFadeIn).toBe(0.5);
		expect(next.duration).toBe(4);
		expect(next.sourceDuration).toBe(12);
	});

	test('keeps frozen hold duration but resets an out-of-range source frame', () => {
		const clip = makeClip({
			duration: 6,
			sourceStart: 8,
			sourceDuration: 20,
			frozen: true
		});
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(5));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.frozen).toBe(true);
		expect(next.duration).toBe(6);
		expect(next.sourceStart).toBe(0);
		expect(next.sourceDuration).toBe(5);
		expect(result.shortened).toBe(false);
	});

	test('keeps duration when the new asset length is unknown', () => {
		const clip = makeClip({ duration: 5, sourceStart: 3, sourceDuration: 20 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(null));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.duration).toBe(5);
		expect(next.sourceDuration).toBeUndefined();
		expect(next.sourceStart).toBe(3);
		expect(result.shortened).toBe(false);
	});

	test('never shortens a clip below one frame', () => {
		const clip = makeClip({ duration: 5, sourceStart: 4.99, sourceDuration: 20 });
		const tracks = [makeTrack([clip])];

		const result = planReplaceMedia(tracks, clip.id, videoAsset(5));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const next = clipOf(result.tracks, clip.id);
		expect(next.duration).toBeGreaterThanOrEqual(FRAME - 1e-9);
		expect(next.duration).toBe(FRAME);
		expect(result.shortened).toBe(true);
	});

	test('leaves non-target clips and tracks untouched', () => {
		const target = makeClip({ id: 'target', duration: 6, sourceStart: 0 });
		const sibling = makeClip({ id: 'sibling', assetId: 'other', duration: 2 });
		const audioTrack = makeTrack([makeClip({ id: 'music', assetId: 'music-asset' })], {
			id: 'track-a',
			type: 'audio'
		});
		const tracks = [makeTrack([target, sibling]), audioTrack];

		const result = planReplaceMedia(tracks, 'target', videoAsset(10));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(clipOf(result.tracks, 'sibling')).toBe(sibling);
		expect(clipOf(result.tracks, 'music').assetId).toBe('music-asset');
		expect(result.tracks[1]).toBe(audioTrack);
	});

	test('rejects missing clips, locked tracks, non-media clips, same assets and type mismatches', () => {
		const videoTrack = makeTrack([makeClip({ id: 'v' })]);
		const audioTrack = makeTrack([makeClip({ id: 'a', assetId: 'audio-old' })], {
			id: 'track-a',
			type: 'audio'
		});
		const locked = makeTrack([makeClip({ id: 'locked' })], {
			id: 'track-l',
			locked: true
		});
		const text = makeClip({ id: 'text', assetId: undefined, textStyle: { text: 'Hi' } as never });
		const tracks = [videoTrack, audioTrack, locked, makeTrack([text], { id: 'track-t' })];

		const missing = planReplaceMedia(tracks, 'nope', videoAsset(5));
		expect(missing).toEqual({ ok: false, error: 'not-found' });

		const blocked = planReplaceMedia(tracks, 'locked', videoAsset(5));
		expect(blocked).toEqual({ ok: false, error: 'locked' });

		const nonMedia = planReplaceMedia(tracks, 'text', videoAsset(5));
		expect(nonMedia).toEqual({ ok: false, error: 'not-media' });

		const same = planReplaceMedia(tracks, 'v', videoAsset(5, 'old-asset'));
		expect(same).toEqual({ ok: false, error: 'same-asset' });

		const audioOnVideo = planReplaceMedia(tracks, 'v', audioAsset(5));
		expect(audioOnVideo).toEqual({ ok: false, error: 'type-mismatch' });

		const videoOnAudio = planReplaceMedia(tracks, 'a', videoAsset(5));
		expect(videoOnAudio).toEqual({ ok: false, error: 'type-mismatch' });

		const imageOnAudio = planReplaceMedia(tracks, 'a', {
			id: 'still',
			name: 'Still.png',
			kind: 'image',
			duration: null
		});
		expect(imageOnAudio).toEqual({ ok: false, error: 'type-mismatch' });

		const imageOnVideo = planReplaceMedia(tracks, 'v', {
			id: 'still',
			name: 'Still.png',
			kind: 'image',
			duration: null
		});
		expect(imageOnVideo.ok).toBe(true);
	});
});
