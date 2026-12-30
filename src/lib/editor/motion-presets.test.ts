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
	applyMotionPresetToClip,
	applyMotionPresetToTracks,
	buildMotionPresetKeyframes,
	getActiveMotionPresetId,
	getClipMotionBase,
	getMotionPreset,
	getMotionPresetConflict,
	MOTION_PRESETS,
	motionPresetMatches
} = await import('./motion-presets');

function near(actual: number, expected: number, epsilon = 1e-6) {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(epsilon);
}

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

function series(keyframes: readonly Keyframe[], property: Keyframe['property']): Keyframe[] {
	return keyframes
		.filter((keyframe) => keyframe.property === property)
		.sort((left, right) => left.time - right.time);
}

function values(keyframes: readonly Keyframe[], property: Keyframe['property']): number[] {
	return series(keyframes, property).map((keyframe) => keyframe.value);
}

function times(keyframes: readonly Keyframe[], property: Keyframe['property']): number[] {
	return series(keyframes, property).map((keyframe) => keyframe.time);
}

function keyframe(
	time: number,
	property: Keyframe['property'],
	value: number,
	id = `${property}-${time}`
): Keyframe {
	return { id, time, property, value, easing: 'linear' };
}

describe('motion preset catalog', () => {
	test('lists Shake, Pulse, Bounce and Sway in order with labels and hints', () => {
		expect(MOTION_PRESETS.map((preset) => preset.id)).toEqual(['shake', 'pulse', 'bounce', 'sway']);
		expect(new Set(MOTION_PRESETS.map((preset) => preset.id)).size).toBe(4);
		for (const preset of MOTION_PRESETS) {
			expect(preset.labelKey).toBeTruthy();
			expect(preset.descriptionKey).toBeTruthy();
			expect(preset.points.length).toBeGreaterThanOrEqual(5);
			expect(preset.points[0].at).toBe(0);
			expect(preset.points[preset.points.length - 1].at).toBe(1);
			for (let index = 1; index < preset.points.length; index += 1) {
				expect(preset.points[index].at).toBeGreaterThan(preset.points[index - 1].at);
			}
		}
		expect(getMotionPreset('bounce')?.id).toBe('bounce');
		expect(getMotionPreset('unknown')).toBeNull();
	});
});

describe('motion preset keyframe generation', () => {
	test('builds frame-aligned Shake keyframes across the full clip duration', () => {
		const frames = buildMotionPresetKeyframes('shake', 4, 'mp', 30);
		expect(frames).toHaveLength(36);
		expect(frames.every((item) => item.easing === 'linear')).toBe(true);
		expect([...new Set(frames.map((item) => item.property))].sort()).toEqual([
			'rotation',
			'scale',
			'x',
			'y'
		]);
		const expectedTimes = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
		expect(times(frames, 'x')).toEqual(expectedTimes);
		expect(times(frames, 'rotation')).toEqual(expectedTimes);
		expect(values(frames, 'x')).toEqual([50, 54, 46, 53.2, 47.6, 51.6, 49.2, 50.4, 50]);
		expect(values(frames, 'y')).toEqual([50, 48, 52, 48.4, 51.2, 49.2, 50.4, 49.8, 50]);
		expect(values(frames, 'rotation')).toEqual([0, 4, -4, 3.2, -2.4, 1.6, -0.8, 0.4, 0]);
		expect(values(frames, 'scale')).toEqual([1, 1.02, 1.01, 1.015, 1.01, 1.01, 1.005, 1.005, 1]);
		for (let index = 1; index < frames.length; index += 1) {
			expect(frames[index].time).toBeGreaterThanOrEqual(frames[index - 1].time);
		}
	});

	test('Pulse and Sway keyframes land on exact frame times at 24 fps', () => {
		const pulse = buildMotionPresetKeyframes('pulse', 3, 'p', 24);
		expect(pulse).toHaveLength(20);
		expect(times(pulse, 'scale')).toEqual([0, 0.75, 1.5, 2.25, 3]);
		expect(values(pulse, 'scale')).toEqual([1, 1.12, 1, 1.12, 1]);
		expect(values(pulse, 'x')).toEqual([50, 50, 50, 50, 50]);
		expect(values(pulse, 'y')).toEqual([50, 50, 50, 50, 50]);
		expect(values(pulse, 'rotation')).toEqual([0, 0, 0, 0, 0]);

		const sway = buildMotionPresetKeyframes('sway', 4, 's', 30);
		expect(sway).toHaveLength(20);
		expect(times(sway, 'rotation')).toEqual([0, 1, 2, 3, 4]);
		expect(values(sway, 'x')).toEqual([50, 47, 50, 53, 50]);
		expect(values(sway, 'rotation')).toEqual([0, -6, 0, 6, 0]);
		expect(values(sway, 'y')).toEqual([50, 50, 50, 50, 50]);
		expect(values(sway, 'scale')).toEqual([1, 1, 1, 1, 1]);
	});

	test('Bounce hops up with decaying amplitude and squash-stretch scale', () => {
		const frames = buildMotionPresetKeyframes('bounce', 2, 'b', 30);
		expect(frames).toHaveLength(32);
		expect(times(frames, 'y')).toEqual([0, 7, 14, 23, 30, 38, 47, 60].map((frame) => frame / 30));
		expect(values(frames, 'y')).toEqual([50, 42, 50, 44, 50, 46, 50, 50]);
		expect(values(frames, 'scale')).toEqual([1, 1.05, 0.96, 1.04, 0.97, 1.03, 0.98, 1]);
		expect(values(frames, 'x')).toEqual([50, 50, 50, 50, 50, 50, 50, 50]);
		expect(values(frames, 'rotation')).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
	});

	test('offsets are relative to the clip base transform and stay clamped', () => {
		const base = { x: 60, y: 40, scale: 1.2, rotation: 10 };
		const sway = buildMotionPresetKeyframes('sway', 4, 's', 30, base);
		expect(values(sway, 'x')).toEqual([60, 57, 60, 63, 60]);
		expect(values(sway, 'rotation')).toEqual([10, 4, 10, 16, 10]);
		expect(values(sway, 'y')).toEqual([40, 40, 40, 40, 40]);
		expect(values(sway, 'scale')).toEqual([1.2, 1.2, 1.2, 1.2, 1.2]);

		const pulse = buildMotionPresetKeyframes('pulse', 2, 'p', 30, base);
		near(series(pulse, 'scale')[1].value, 1.2 * 1.12);

		const clamped = buildMotionPresetKeyframes('shake', 2, 'c', 30, {
			x: 149,
			y: -49,
			scale: 4,
			rotation: 359
		});
		expect(values(clamped, 'x')[1]).toBe(150);
		expect(values(clamped, 'y')[1]).toBe(-50);
		expect(values(clamped, 'scale')[1]).toBe(4);
		expect(values(clamped, 'rotation')[1]).toBe(360);
	});

	test('keeps keyframes finite and inside the clip for zero, negative, NaN and sub-frame durations', () => {
		for (const duration of [0, -2, Number.NaN, 0.02]) {
			const frames = buildMotionPresetKeyframes('pulse', duration, 'x', 30);
			expect(frames).toHaveLength(4);
			for (const frame of frames) {
				expect(Number.isFinite(frame.time)).toBe(true);
				expect(Number.isFinite(frame.value)).toBe(true);
				expect(frame.time).toBe(0);
			}
		}

		const oneFrame = buildMotionPresetKeyframes('sway', 0.05, 'x', 30);
		for (const property of ['x', 'y', 'scale', 'rotation'] as const) {
			const propertyTimes = times(oneFrame, property);
			expect(new Set(propertyTimes).size).toBe(propertyTimes.length);
			for (const time of propertyTimes) {
				expect(Number.isFinite(time)).toBe(true);
				expect(time).toBeLessThanOrEqual(1 / 30 + 1e-9);
			}
		}

		const nonFrameDuration = buildMotionPresetKeyframes('shake', 4.69, 'x', 30);
		expect(Math.max(...nonFrameDuration.map((frame) => frame.time))).toBeLessThanOrEqual(4.69);
		for (const frame of nonFrameDuration) {
			const framePosition = frame.time * 30;
			expect(Math.abs(framePosition - Math.round(framePosition))).toBeLessThan(1e-6);
		}
	});

	test('returns no keyframes for an unknown preset and motion base resolves stored values', () => {
		expect(buildMotionPresetKeyframes('missing' as 'shake', 4, 'x', 30)).toEqual([]);
		expect(getClipMotionBase(makeClip())).toEqual({ x: 50, y: 50, scale: 1, rotation: 0 });
		expect(
			getClipMotionBase(
				makeClip({
					visualTransform: {
						x: 64,
						y: 42,
						scale: 1.3,
						rotation: -9,
						flipX: false,
						flipY: false,
						blendMode: 'normal'
					}
				})
			)
		).toEqual({ x: 64, y: 42, scale: 1.3, rotation: -9 });
	});
});

describe('motion preset matching and conflicts', () => {
	test('detects generated presets, tolerates one-frame saved drift and ignores other slots', () => {
		const keyframes = buildMotionPresetKeyframes('sway', 4, 'mp', 30);
		const clip = makeClip({
			duration: 4,
			keyframes: [...keyframes, keyframe(1, 'opacity', 60), keyframe(2, 'volume', 1.5)]
		});
		expect(getActiveMotionPresetId(clip, 30)).toBe('sway');
		expect(motionPresetMatches('sway', keyframes, 4, 30)).toBe(true);
		expect(motionPresetMatches('pulse', keyframes, 4, 30)).toBe(false);

		// a clip saved from 4.69s rounds its duration to 4.7s while keyframes keep
		// the previous frame count, which is one frame away at most
		const savedKeyframes = buildMotionPresetKeyframes('pulse', 4.69, 'mp', 30);
		const savedDuration = Math.round(4.69 * 30) / 30;
		expect(
			getActiveMotionPresetId(makeClip({ duration: savedDuration, keyframes: savedKeyframes }), 30)
		).toBe('pulse');

		const shifted = keyframes.map((item) =>
			item.property === 'x' && item.time > 0 ? { ...item, time: item.time + 2 / 30 } : item
		);
		expect(motionPresetMatches('sway', shifted, 4, 30)).toBe(false);

		const edited = keyframes.map((item) =>
			item.property === 'rotation' && item.time > 0 ? { ...item, value: 25 } : item
		);
		expect(motionPresetMatches('sway', edited, 4, 30)).toBe(false);
		expect(motionPresetMatches('sway', keyframes.slice(0, -1), 4, 30)).toBe(false);
		expect(motionPresetMatches('sway', [...keyframes, keyframe(2, 'x', 50, 'extra')], 4, 30)).toBe(
			false
		);
	});

	test('reports conflicting transform keyframes but ignores unrelated animation', () => {
		const clean = makeClip({
			keyframes: [keyframe(1, 'opacity', 50), keyframe(2, 'brightness', 20)]
		});
		expect(getMotionPresetConflict(clean, 30)).toEqual({
			hasTransformKeyframes: false,
			properties: [],
			activePresetId: null
		});

		const conflicting = makeClip({
			keyframes: [keyframe(0, 'x', 50), keyframe(1, 'rotation', 10), keyframe(2, 'opacity', 80)]
		});
		const conflict = getMotionPresetConflict(conflicting, 30);
		expect(conflict.hasTransformKeyframes).toBe(true);
		expect(conflict.properties).toEqual(['x', 'rotation']);
		expect(conflict.activePresetId).toBeNull();
	});
});

describe('applying motion presets', () => {
	test('adds keyframes around the base transform, preserves other slots and is idempotent', () => {
		const base = { x: 62, y: 44, scale: 1.25, rotation: -8 };
		const clip = makeClip({
			duration: 4,
			visualTransform: { ...base, flipX: true, flipY: false, blendMode: 'normal' },
			keyframes: [keyframe(2, 'opacity', 70)]
		});
		const applied = applyMotionPresetToClip(clip, 'sway', 'mp', 30);
		expect(applied).not.toBe(clip);
		expect(applied.visualTransform).toEqual(clip.visualTransform);
		expect(applied.keyframes?.filter((item) => item.property === 'opacity')).toHaveLength(1);
		expect(applied.keyframes).toHaveLength(21);
		expect(getActiveMotionPresetId(applied, 30)).toBe('sway');
		expect(values(applied.keyframes ?? [], 'x')[1]).toBe(59);
		expect(values(applied.keyframes ?? [], 'rotation')[1]).toBe(-14);

		expect(applyMotionPresetToClip(applied, 'sway', 'mp2', 30)).toBe(applied);
	});

	test('blocks a preset when transform keyframes already exist and keeps them untouched', () => {
		const existing = [keyframe(0, 'scale', 1.2), keyframe(2, 'rotation', 15)];
		const clip = makeClip({ duration: 4, keyframes: existing });
		expect(applyMotionPresetToClip(clip, 'pulse', 'mp', 30)).toBe(clip);

		const active = applyMotionPresetToClip(makeClip({ duration: 4 }), 'pulse', 'mp', 30);
		expect(applyMotionPresetToClip(active, 'shake', 'mp2', 30)).toBe(active);
	});

	test('applies across unlocked clips, skips locked tracks and reports conflicts', () => {
		const first = makeClip({ id: 'clip-a', duration: 4 });
		const locked = makeClip({ id: 'clip-locked', duration: 4 });
		const blocked = makeClip({
			id: 'clip-blocked',
			duration: 4,
			keyframes: [keyframe(1, 'rotation', 12)]
		});
		const second = makeClip({ id: 'clip-c', duration: 3 });
		const tracks: Track[] = [
			makeTrack({ id: 'v1', clips: [first, blocked] }),
			makeTrack({ id: 'v2', locked: true, clips: [locked] }),
			makeTrack({ id: 'v3', clips: [second] })
		];
		const result = applyMotionPresetToTracks(
			tracks,
			['clip-a', 'clip-c', 'clip-locked', 'clip-blocked'],
			'bounce',
			'mp',
			30
		);
		expect(result.appliedClipIds).toEqual(['clip-a', 'clip-c']);
		expect(result.skippedLockedClipIds).toEqual(['clip-locked']);
		expect(result.conflictClipIds).toEqual(['clip-blocked']);
		expect(getActiveMotionPresetId(result.tracks[0].clips[0], 30)).toBe('bounce');
		expect(getActiveMotionPresetId(result.tracks[2].clips[0], 30)).toBe('bounce');
		expect(result.tracks[0].clips[1]).toBe(blocked);
		expect(result.tracks[1].clips[0]).toBe(locked);
		expect(result.tracks[0].clips[1].keyframes).toBe(blocked.keyframes);

		const firstIds = result.tracks[0].clips[0].keyframes?.map((item) => item.id) ?? [];
		const secondIds = result.tracks[2].clips[0].keyframes?.map((item) => item.id) ?? [];
		expect(firstIds.length).toBeGreaterThan(0);
		expect(secondIds.length).toBeGreaterThan(0);
		expect(new Set([...firstIds, ...secondIds]).size).toBe(firstIds.length + secondIds.length);

		const repeated = applyMotionPresetToTracks(
			result.tracks,
			['clip-a', 'clip-c'],
			'bounce',
			'mp2',
			30
		);
		expect(repeated.tracks).toBe(result.tracks);
		expect(repeated.appliedClipIds).toEqual([]);
		expect(repeated.conflictClipIds).toEqual([]);

		const switched = applyMotionPresetToTracks(result.tracks, ['clip-a'], 'pulse', 'mp3', 30);
		expect(switched.appliedClipIds).toEqual([]);
		expect(switched.conflictClipIds).toEqual(['clip-a']);
		expect(switched.tracks).toBe(result.tracks);
	});
});
