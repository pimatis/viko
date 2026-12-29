/// <reference types="bun" />
import { describe, expect, mock, test } from 'bun:test';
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

const {
	applyKenBurnsToClip,
	applyKenBurnsToTracks,
	buildKenBurnsKeyframes,
	clearKenBurnsFromClip,
	clearKenBurnsFromTracks,
	getActiveKenBurnsPresetId,
	getKenBurnsPreset,
	KEN_BURNS_PRESETS,
	kenBurnsPresetMatches
} = await import('./ken-burns');

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 0,
		duration: 4,
		...overrides
	};
}

function makeTrack(overrides: Partial<Track> & { clips: Clip[] }): Track {
	return {
		id: 'track-1',
		name: 'Track 1',
		type: 'video',
		color: 'blue',
		muted: false,
		locked: false,
		volume: 1,
		pan: 0,
		...overrides
	};
}

function motionSeries(clip: Clip, property: 'x' | 'y' | 'scale'): Keyframe[] {
	return (clip.keyframes ?? [])
		.filter((keyframe) => keyframe.property === property)
		.sort((left, right) => left.time - right.time);
}

function keyframe(
	time: number,
	property: Keyframe['property'],
	value: number,
	id = `${property}-${time}`
): Keyframe {
	return { id, time, property, value, easing: 'linear' };
}

describe('Ken Burns motion presets', () => {
	test('lists the five single-click presets in order', () => {
		expect(KEN_BURNS_PRESETS.map((preset) => preset.id)).toEqual([
			'zoomIn',
			'zoomOut',
			'panLeft',
			'panRight',
			'panUp'
		]);
		for (const preset of KEN_BURNS_PRESETS) {
			expect(preset.labelKey).toBeTruthy();
			expect(preset.descriptionKey).toBeTruthy();
			expect(preset.curves.map((curve) => curve.property).sort()).toEqual(['scale', 'x', 'y']);
			for (const curve of preset.curves) {
				const low = curve.property === 'scale' ? 0.1 : -50;
				const high = curve.property === 'scale' ? 4 : 150;
				expect(curve.from).toBeGreaterThanOrEqual(low);
				expect(curve.from).toBeLessThanOrEqual(high);
				expect(curve.to).toBeGreaterThanOrEqual(low);
				expect(curve.to).toBeLessThanOrEqual(high);
			}
		}
	});

	test('defines the requested transform ranges in frame percentages', () => {
		const curve = (id: string, property: 'x' | 'y' | 'scale') =>
			getKenBurnsPreset(id)?.curves.find((item) => item.property === property);

		expect(curve('zoomIn', 'scale')).toEqual({ property: 'scale', from: 1, to: 1.15 });
		expect(curve('zoomIn', 'x')).toEqual({ property: 'x', from: 50, to: 50 });
		expect(curve('zoomIn', 'y')).toEqual({ property: 'y', from: 50, to: 50 });
		expect(curve('zoomOut', 'scale')).toEqual({ property: 'scale', from: 1.15, to: 1 });
		expect(curve('zoomOut', 'x')).toEqual({ property: 'x', from: 50, to: 50 });
		expect(curve('panLeft', 'x')).toEqual({ property: 'x', from: 53, to: 47 });
		expect(curve('panLeft', 'y')).toEqual({ property: 'y', from: 50, to: 50 });
		expect(curve('panLeft', 'scale')).toEqual({ property: 'scale', from: 1.12, to: 1.12 });
		expect(curve('panRight', 'x')).toEqual({ property: 'x', from: 47, to: 53 });
		expect(curve('panRight', 'scale')).toEqual({ property: 'scale', from: 1.12, to: 1.12 });
		expect(curve('panUp', 'y')).toEqual({ property: 'y', from: 53, to: 47 });
		expect(curve('panUp', 'x')).toEqual({ property: 'x', from: 50, to: 50 });
		expect(curve('panUp', 'scale')).toEqual({ property: 'scale', from: 1.12, to: 1.12 });
		expect(getKenBurnsPreset('unknown')).toBeNull();
	});
});

describe('Ken Burns keyframe generation', () => {
	test('emits linear start and end keyframes across the clip duration in order', () => {
		const preset = getKenBurnsPreset('panLeft')!;
		const frames = buildKenBurnsKeyframes(preset, 4.69, 'kb', 30);
		expect(frames).toHaveLength(6);
		expect(frames.every((item) => item.easing === 'linear')).toBe(true);
		for (let index = 0; index < frames.length; index += 1) {
			expect(frames[index].time).toBeGreaterThanOrEqual(0);
			expect(frames[index].time).toBeLessThanOrEqual(4.69);
			if (index > 0) expect(frames[index].time).toBeGreaterThanOrEqual(frames[index - 1].time);
		}
		const end = Math.floor(4.69 * 30 + 1e-6) / 30;
		expect(end).toBeLessThanOrEqual(4.69);
		const x = frames.filter((item) => item.property === 'x');
		const y = frames.filter((item) => item.property === 'y');
		const scale = frames.filter((item) => item.property === 'scale');
		expect(x.map((item) => [item.time, item.value])).toEqual([
			[0, 53],
			[end, 47]
		]);
		expect(y.map((item) => item.time)).toEqual([0, end]);
		expect(y.map((item) => item.value)).toEqual([50, 50]);
		expect(scale.map((item) => item.time)).toEqual([0, end]);
		expect(scale.map((item) => item.value)).toEqual([1.12, 1.12]);
	});

	test('keeps times finite and inside the clip for zero, negative, NaN and sub-frame durations', () => {
		const preset = getKenBurnsPreset('zoomIn')!;
		for (const duration of [0, -2, Number.NaN, 0.02]) {
			const frames = buildKenBurnsKeyframes(preset, duration, 'kb', 30);
			expect(frames).toHaveLength(3);
			for (const frame of frames) {
				expect(Number.isFinite(frame.time)).toBe(true);
				expect(frame.time).toBe(0);
				expect(Number.isFinite(frame.value)).toBe(true);
			}
			const scale = frames.find((item) => item.property === 'scale');
			expect(scale?.value).toBe(1);
		}
	});

	test('keeps one-frame clips on two distinct keyframe times', () => {
		const preset = getKenBurnsPreset('zoomIn')!;
		const frames = buildKenBurnsKeyframes(preset, 0.05, 'kb', 30);
		const scale = frames.filter((item) => item.property === 'scale');
		expect(scale).toHaveLength(2);
		expect(scale[0].time).toBe(0);
		expect(scale[1].time).toBeCloseTo(1 / 30, 6);
		expect(scale.map((item) => item.value)).toEqual([1, 1.15]);
	});
});

describe('Ken Burns preset matching', () => {
	test('matches frame-rounded saved keyframes and ignores keyframe order', () => {
		const preset = getKenBurnsPreset('panRight')!;
		const generated = buildKenBurnsKeyframes(preset, 4, 'kb', 30);
		expect(kenBurnsPresetMatches(preset, generated, 4, 30)).toBe(true);
		expect(kenBurnsPresetMatches(preset, [...generated].reverse(), 4, 30)).toBe(true);

		// a clip saved from a 4.69s length rounds to 4.7s while its last
		// keyframe stays on the previous frame
		const savedDuration = Math.round(4.69 * 30) / 30;
		const savedFrames = buildKenBurnsKeyframes(preset, 4.69, 'kb', 30);
		const savedClip = makeClip({ duration: savedDuration, keyframes: savedFrames });
		expect(getActiveKenBurnsPresetId(savedClip, 30)).toBe('panRight');
	});

	test('rejects edited values, extra or missing keyframes and other presets', () => {
		const preset = getKenBurnsPreset('zoomIn')!;
		const generated = buildKenBurnsKeyframes(preset, 4, 'kb', 30);

		const edited = generated.map((item) =>
			item.property === 'scale' && item.time > 0 ? { ...item, value: 1.2 } : item
		);
		expect(kenBurnsPresetMatches(preset, edited, 4, 30)).toBe(false);

		expect(kenBurnsPresetMatches(preset, generated.slice(0, -1), 4, 30)).toBe(false);
		expect(
			kenBurnsPresetMatches(preset, [...generated, keyframe(2, 'scale', 1.3, 'extra')], 4, 30)
		).toBe(false);

		const shifted = generated.map((item) =>
			item.property === 'x' && item.time > 0 ? { ...item, time: 3.5 } : item
		);
		expect(kenBurnsPresetMatches(preset, shifted, 4, 30)).toBe(false);

		const other = buildKenBurnsKeyframes(getKenBurnsPreset('zoomOut')!, 4, 'kb', 30);
		expect(getActiveKenBurnsPresetId(makeClip({ duration: 4, keyframes: other }), 30)).toBe(
			'zoomOut'
		);
		expect(getActiveKenBurnsPresetId(makeClip({ duration: 4 }), 30)).toBeNull();
	});

	test('ignores unrelated animation slots when matching', () => {
		const preset = getKenBurnsPreset('panUp')!;
		const generated = buildKenBurnsKeyframes(preset, 4, 'kb', 30);
		const clip = makeClip({
			duration: 4,
			keyframes: [...generated, keyframe(1, 'opacity', 50), keyframe(3, 'rotation', 15)]
		});
		expect(getActiveKenBurnsPresetId(clip, 30)).toBe('panUp');
	});
});

describe('applying and clearing Ken Burns motion', () => {
	test('replaces only motion keyframes and resets the base motion transform', () => {
		const clip = makeClip({
			duration: 6,
			visualTransform: {
				x: 70,
				y: 30,
				scale: 1.4,
				rotation: 12,
				flipX: true,
				flipY: false,
				blendMode: 'screen'
			},
			keyframes: [
				keyframe(0, 'x', 65),
				keyframe(3, 'scale', 1.5),
				keyframe(1, 'rotation', 20),
				keyframe(2, 'opacity', 80)
			]
		});
		const updated = applyKenBurnsToClip(clip, 'panLeft', 'kb', 30);
		expect(getActiveKenBurnsPresetId(updated, 30)).toBe('panLeft');
		expect(updated.visualTransform).toMatchObject({
			x: 50,
			y: 50,
			scale: 1,
			rotation: 12,
			flipX: true,
			flipY: false,
			blendMode: 'screen'
		});
		expect(updated.keyframes?.filter((item) => item.property === 'x')).toHaveLength(2);
		expect(updated.keyframes?.filter((item) => item.property === 'opacity')).toHaveLength(1);
		expect(updated.keyframes?.filter((item) => item.property === 'rotation')).toHaveLength(1);
		expect(
			updated.keyframes?.filter((item) => ['x', 'y', 'scale'].includes(item.property))
		).toHaveLength(6);
	});

	test('is a no-op when the same preset is already active and switches presets cleanly', () => {
		const source = makeClip({ duration: 5 });
		const zoomed = applyKenBurnsToClip(source, 'zoomIn', 'kb', 30);
		expect(applyKenBurnsToClip(zoomed, 'zoomIn', 'kb2', 30)).toBe(zoomed);

		const panned = applyKenBurnsToClip(zoomed, 'panRight', 'kb2', 30);
		expect(getActiveKenBurnsPresetId(panned, 30)).toBe('panRight');
		expect(
			panned.keyframes?.filter((item) => ['x', 'y', 'scale'].includes(item.property))
		).toHaveLength(6);
		expect(panned.keyframes?.some((item) => item.property === 'scale' && item.value === 1.15)).toBe(
			false
		);

		const x = motionSeries(panned, 'x');
		expect(x.map((item) => item.value)).toEqual([47, 53]);
		const scale = motionSeries(panned, 'scale');
		expect(scale.map((item) => item.value)).toEqual([1.12, 1.12]);
	});

	test('clear removes motion keyframes, resets motion, keeps other keyframes and is idempotent', () => {
		const clip = makeClip({
			duration: 5,
			visualTransform: {
				x: 62,
				y: 44,
				scale: 1.25,
				rotation: -8,
				flipX: true,
				flipY: true,
				blendMode: 'overlay'
			},
			keyframes: [
				...buildKenBurnsKeyframes(getKenBurnsPreset('zoomOut')!, 5, 'kb', 30),
				keyframe(2, 'opacity', 70),
				keyframe(4, 'rotation', 10)
			]
		});
		const cleared = clearKenBurnsFromClip(clip);
		expect(getActiveKenBurnsPresetId(cleared, 30)).toBeNull();
		expect(cleared.keyframes?.some((item) => ['x', 'y', 'scale'].includes(item.property))).toBe(
			false
		);
		expect(cleared.keyframes?.filter((item) => item.property === 'opacity')).toHaveLength(1);
		expect(cleared.keyframes?.filter((item) => item.property === 'rotation')).toHaveLength(1);
		expect(cleared.visualTransform).toMatchObject({
			x: 50,
			y: 50,
			scale: 1,
			rotation: -8,
			flipX: true,
			flipY: true,
			blendMode: 'overlay'
		});
		expect(clearKenBurnsFromClip(cleared)).toBe(cleared);
	});

	test('clear drops the keyframe field when only motion keyframes exist', () => {
		const clip = applyKenBurnsToClip(makeClip({ duration: 3 }), 'zoomIn', 'kb', 30);
		const cleared = clearKenBurnsFromClip(clip);
		expect(cleared.keyframes).toBeUndefined();
		expect(cleared.visualTransform).toBeUndefined();
	});
});

test('applies to every unlocked selected clip, skips locked tracks and reports ids', () => {
	const first = makeClip({ id: 'clip-a', startTime: 0, duration: 4 });
	const locked = makeClip({ id: 'clip-locked', startTime: 0, duration: 4 });
	const second = makeClip({ id: 'clip-c', startTime: 0, duration: 5 });
	const tracks: Track[] = [
		makeTrack({ id: 'v1', clips: [first] }),
		makeTrack({ id: 'v2', locked: true, clips: [locked] }),
		makeTrack({ id: 'v3', clips: [second] })
	];
	const result = applyKenBurnsToTracks(
		tracks,
		['clip-a', 'clip-c', 'clip-locked'],
		'zoomIn',
		'kb',
		30
	);
	expect(result.appliedClipIds).toEqual(['clip-a', 'clip-c']);
	expect(result.skippedLockedClipIds).toEqual(['clip-locked']);
	expect(getActiveKenBurnsPresetId(result.tracks[0].clips[0], 30)).toBe('zoomIn');
	expect(getActiveKenBurnsPresetId(result.tracks[2].clips[0], 30)).toBe('zoomIn');
	expect(result.tracks[1].clips[0]).toBe(locked);
	const firstIds = result.tracks[0].clips[0].keyframes?.map((item) => item.id) ?? [];
	const secondIds = result.tracks[2].clips[0].keyframes?.map((item) => item.id) ?? [];
	expect(new Set([...firstIds, ...secondIds]).size).toBe(firstIds.length + secondIds.length);

	const repeated = applyKenBurnsToTracks(result.tracks, ['clip-a', 'clip-c'], 'zoomIn', 'kb2', 30);
	expect(repeated.tracks).toBe(result.tracks);
	expect(repeated.appliedClipIds).toEqual([]);

	const cleared = clearKenBurnsFromTracks(result.tracks, ['clip-a', 'clip-c', 'clip-locked']);
	expect(cleared.appliedClipIds).toEqual(['clip-a', 'clip-c']);
	expect(cleared.skippedLockedClipIds).toEqual(['clip-locked']);
	expect(getActiveKenBurnsPresetId(cleared.tracks[0].clips[0], 30)).toBeNull();
	expect(cleared.tracks[1].clips[0]).toBe(locked);
});
