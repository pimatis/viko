/// <reference types="bun" />
import { describe, expect, mock, test } from 'bun:test';
import {
	clampSpeedPreset,
	getActiveSpeedRampPresetId,
	getConstantClipSpeed,
	getSpeedRampPreset,
	isSpeedPresetActive,
	MAX_RAMP_SPEED,
	MIN_RAMP_SPEED,
	QUICK_SPEED_PRESETS,
	SPEED_RAMP_PRESETS,
	speedRampPresetMatches
} from './speed-presets';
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
const { applySpeedCurve, getClipSpeedCurve, integrateSpeedCurve, sameSpeedCurve } = await import(
	'./speed-ramp'
);
const { applySpeedRampToTracks } = await import('./speed-preset-apply');

function speedKeyframe(time: number, value: number): Keyframe {
	return { id: `speed-${time}-${value}`, time, property: 'speed', value, easing: 'linear' };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 'clip-a',
		name: 'Clip',
		startTime: 0,
		duration: 10,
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

function roundFrame(value: number): number {
	return Math.round(value * 30) / 30;
}

describe('quick speed presets', () => {
	test('lists the five single-click presets in order', () => {
		expect(QUICK_SPEED_PRESETS).toEqual([0.25, 0.5, 1, 2, 4]);
		for (const preset of QUICK_SPEED_PRESETS) {
			expect(preset).toBeGreaterThanOrEqual(MIN_RAMP_SPEED);
			expect(preset).toBeLessThanOrEqual(MAX_RAMP_SPEED);
		}
	});

	test('clamps speeds to the editor range and rejects non-finite input', () => {
		expect(clampSpeedPreset(0.01)).toBe(MIN_RAMP_SPEED);
		expect(clampSpeedPreset(20)).toBe(MAX_RAMP_SPEED);
		expect(clampSpeedPreset(Number.NaN)).toBe(1);
		expect(clampSpeedPreset(0.25)).toBe(0.25);
		expect(clampSpeedPreset(8)).toBe(8);
	});

	test('detects the active preset with a small tolerance', () => {
		expect(isSpeedPresetActive(2, 2)).toBe(true);
		expect(isSpeedPresetActive(2.004, 2)).toBe(true);
		expect(isSpeedPresetActive(2.01, 2)).toBe(false);
		expect(isSpeedPresetActive(0.25, 0.25)).toBe(true);
		expect(isSpeedPresetActive(null, 1)).toBe(false);
		expect(isSpeedPresetActive(undefined, 1)).toBe(false);
		expect(isSpeedPresetActive(Number.NaN, 1)).toBe(false);
	});

	test('only reports a constant speed for curve-free or flat-curve clips', () => {
		expect(getConstantClipSpeed(makeClip())).toBe(1);
		expect(getConstantClipSpeed(makeClip({ speed: 2 }))).toBe(2);
		expect(
			getConstantClipSpeed(
				makeClip({
					keyframes: [speedKeyframe(0, 0.5), speedKeyframe(10, 0.5)]
				})
			)
		).toBe(0.5);
		expect(
			getConstantClipSpeed(
				makeClip({
					keyframes: [speedKeyframe(0, 0.5), speedKeyframe(10, 1.5)]
				})
			)
		).toBeNull();
	});
});

describe('speed ramp presets', () => {
	test('defines four curves from clip start to clip end inside the speed range', () => {
		expect(SPEED_RAMP_PRESETS.map((preset) => preset.id)).toEqual([
			'softSlow',
			'fastInSlowOut',
			'punchIn',
			'zigzag'
		]);
		for (const preset of SPEED_RAMP_PRESETS) {
			expect(preset.points.length).toBeGreaterThanOrEqual(2);
			expect(preset.points.length).toBeLessThanOrEqual(5);
			expect(preset.points[0].at).toBe(0);
			expect(preset.points[preset.points.length - 1].at).toBe(1);
			for (let index = 0; index < preset.points.length; index += 1) {
				const point = preset.points[index];
				expect(point.at).toBeGreaterThanOrEqual(0);
				expect(point.at).toBeLessThanOrEqual(1);
				expect(point.speed).toBeGreaterThanOrEqual(MIN_RAMP_SPEED);
				expect(point.speed).toBeLessThanOrEqual(MAX_RAMP_SPEED);
				if (index > 0) expect(point.at).toBeGreaterThan(preset.points[index - 1].at);
			}
		}
	});

	test('defines the requested curve shapes', () => {
		expect(getSpeedRampPreset('softSlow')?.points).toEqual([
			{ at: 0, speed: 1 },
			{ at: 0.5, speed: 0.5 },
			{ at: 1, speed: 1 }
		]);
		expect(getSpeedRampPreset('fastInSlowOut')?.points).toEqual([
			{ at: 0, speed: 3 },
			{ at: 0.5, speed: 1 },
			{ at: 1, speed: 0.5 }
		]);
		expect(getSpeedRampPreset('punchIn')?.points).toEqual([
			{ at: 0, speed: 1 },
			{ at: 0.42, speed: 3 },
			{ at: 0.58, speed: 3 },
			{ at: 1, speed: 1 }
		]);
		expect(getSpeedRampPreset('zigzag')?.points).toEqual([
			{ at: 0, speed: 1 },
			{ at: 0.25, speed: 2 },
			{ at: 0.5, speed: 0.5 },
			{ at: 0.75, speed: 2 },
			{ at: 1, speed: 1 }
		]);
		expect(getSpeedRampPreset('unknown' as never)).toBeNull();
	});
});

describe('speed ramp matching', () => {
	test('matches points regardless of order but rejects changed values or counts', () => {
		const zigzag = getSpeedRampPreset('zigzag')!;
		expect(speedRampPresetMatches(zigzag, zigzag.points)).toBe(true);
		expect(speedRampPresetMatches(zigzag, [...zigzag.points].reverse())).toBe(true);
		expect(speedRampPresetMatches(zigzag, zigzag.points.slice(0, -1))).toBe(false);
		expect(
			speedRampPresetMatches(
				zigzag,
				zigzag.points.map((point, index) => (index === 2 ? { ...point, speed: 0.6 } : point))
			)
		).toBe(false);
		expect(
			speedRampPresetMatches(
				zigzag,
				zigzag.points.map((point, index) =>
					index === 1 ? { ...point, at: point.at + 0.01 } : point
				)
			)
		).toBe(false);
		expect(
			speedRampPresetMatches(zigzag, [
				{ at: 0, speed: 1 },
				{ at: 0.5, speed: 2 },
				{ at: 1, speed: 1 }
			])
		).toBe(false);
	});

	test('detects the active preset including frame-rounded saved keyframes', () => {
		const softSlow = getSpeedRampPreset('softSlow')!;
		const clip = makeClip({
			duration: 12,
			keyframes: softSlow.points.map((point) =>
				speedKeyframe(point.at * 12, point.speed)
			)
		});
		expect(getActiveSpeedRampPresetId(clip)).toBe('softSlow');

		// after save/reopen the clip length and keyframe times are frame-rounded
		const savedDuration = roundFrame(4.7);
		const punchIn = getSpeedRampPreset('punchIn')!;
		const savedClip = makeClip({
			duration: savedDuration,
			keyframes: punchIn.points.map((point) =>
				speedKeyframe(roundFrame(point.at * savedDuration), point.speed)
			)
		});
		expect(
			Math.abs(savedClip.keyframes![1].time / savedDuration - punchIn.points[1].at)
		).toBeGreaterThan(1e-4);
		expect(getActiveSpeedRampPresetId(savedClip)).toBe('punchIn');

		const edited = makeClip({
			duration: 12,
			keyframes: softSlow.points.map((point, index) =>
				speedKeyframe(point.at * 12, index === 1 ? 0.6 : point.speed)
			)
		});
		expect(getActiveSpeedRampPresetId(edited)).toBeNull();
		expect(getActiveSpeedRampPresetId(makeClip())).toBeNull();
	});
});

describe('speed ramp duration validation', () => {
	test('keeps the source window and clamps every stored point inside the range', () => {
		for (const preset of SPEED_RAMP_PRESETS) {
			const source = makeClip({ duration: 8, speed: 1 });
			const updated = applySpeedCurve(source, [...preset.points]);
			expect(updated.keyframes?.length).toBe(preset.points.length);
			expect(updated.keyframes?.every((keyframe) => keyframe.property === 'speed')).toBe(true);
			const stored = getClipSpeedCurve(updated);
			expect(sameSpeedCurve(stored, preset.points)).toBe(true);
			for (const keyframe of updated.keyframes ?? []) {
				expect(keyframe.value).toBeGreaterThanOrEqual(MIN_RAMP_SPEED);
				expect(keyframe.value).toBeLessThanOrEqual(MAX_RAMP_SPEED);
			}
			expect(integrateSpeedCurve(stored) * updated.duration).toBeCloseTo(8, 4);
			expect(updated.duration).not.toBeCloseTo(8, 2);
			const again = applySpeedCurve(updated, [...preset.points]);
			expect(again.duration).toBeCloseTo(updated.duration, 6);
		}
	});

	test('recomputes duration from a clip that already has another constant speed', () => {
		for (const preset of SPEED_RAMP_PRESETS) {
			const source = makeClip({ duration: 8, speed: 2 });
			const updated = applySpeedCurve(source, [...preset.points]);
			expect(integrateSpeedCurve(getClipSpeedCurve(updated)) * updated.duration).toBeCloseTo(16, 4);
			expect(getActiveSpeedRampPresetId(updated)).toBe(preset.id);
		}
	});

	test('applies to every selected unlocked clip and ripples later clips', () => {
		const preset = getSpeedRampPreset('softSlow')!;
		const first = makeClip({ id: 'clip-a', startTime: 0, duration: 8 });
		const following = makeClip({ id: 'clip-b', startTime: 8, duration: 4 });
		const second = makeClip({ id: 'clip-c', startTime: 0, duration: 8 });
		const locked = makeClip({ id: 'clip-locked', startTime: 0, duration: 8 });
		const tracks: Track[] = [
			makeTrack({ id: 'v1', clips: [first, following] }),
			makeTrack({ id: 'v2', clips: [second] }),
			makeTrack({ id: 'v3', locked: true, clips: [locked] })
		];
		const result = applySpeedRampToTracks(tracks, ['clip-a', 'clip-c', 'clip-locked'], preset.points);
		expect(result.appliedClipIds).toEqual(['clip-a', 'clip-c']);
		expect(result.skippedLockedClipIds).toEqual(['clip-locked']);
		const updatedFirst = result.tracks[0].clips[0];
		const updatedFollowing = result.tracks[0].clips[1];
		const updatedSecond = result.tracks[1].clips[0];
		expect(getActiveSpeedRampPresetId(updatedFirst)).toBe('softSlow');
		expect(getActiveSpeedRampPresetId(updatedSecond)).toBe('softSlow');
		expect(updatedFirst.duration).toBeCloseTo(updatedSecond.duration, 6);
		expect(updatedFirst.duration).toBeGreaterThan(8);
		expect(updatedFollowing.startTime).toBeCloseTo(
			roundFrame(8 + (updatedFirst.duration - 8)),
			6
		);
		expect(result.tracks[2].clips[0]).toBe(locked);

		const repeated = applySpeedRampToTracks(result.tracks, ['clip-a', 'clip-c'], preset.points);
		expect(repeated.tracks).toBe(result.tracks);
		expect(repeated.appliedClipIds).toEqual([]);
	});
});
