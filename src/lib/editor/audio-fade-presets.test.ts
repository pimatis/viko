/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	applyAudioFadePreset,
	AUDIO_FADE_PRESETS,
	AUDIO_FADE_PRESET_TOLERANCE,
	clampAudioFadeDuration,
	formatAudioFadeDuration,
	getActiveAudioFadePreset,
	isAudioFadePresetActive,
	MAX_AUDIO_FADE_DURATION,
	type AudioFadePresetSeconds
} from './audio-fade-presets';

describe('audio fade quick presets', () => {
	test('lists the four fade durations in a stable order with labels', () => {
		expect(AUDIO_FADE_PRESETS.map((preset) => preset.seconds)).toEqual([0.1, 0.25, 0.5, 1]);
		expect(AUDIO_FADE_PRESETS.map((preset) => preset.label)).toEqual([
			'0.1s',
			'0.25s',
			'0.5s',
			'1s'
		]);
		for (const preset of AUDIO_FADE_PRESETS) {
			expect(preset.seconds).toBeGreaterThan(0);
			expect(preset.seconds).toBeLessThanOrEqual(MAX_AUDIO_FADE_DURATION);
			expect(getActiveAudioFadePreset(preset.seconds)).toBe(preset.seconds);
		}
	});

	test('matches active presets despite saved float noise and rejects custom values', () => {
		expect(isAudioFadePresetActive(0.1 + AUDIO_FADE_PRESET_TOLERANCE * 0.5, 0.1)).toBe(true);
		expect(isAudioFadePresetActive(0.25 - AUDIO_FADE_PRESET_TOLERANCE * 0.5, 0.25)).toBe(true);
		expect(getActiveAudioFadePreset(0.25 + 0.0004)).toBe(0.25);
		expect(getActiveAudioFadePreset(1)).toBe(1);

		// Slider steps away from a preset must not stay highlighted.
		expect(getActiveAudioFadePreset(0.1 + 0.1)).toBeNull();
		expect(getActiveAudioFadePreset(0.25 + 0.01)).toBeNull();
		expect(getActiveAudioFadePreset(0.75)).toBeNull();
		expect(getActiveAudioFadePreset(0)).toBeNull();
		expect(getActiveAudioFadePreset(2)).toBeNull();
		expect(getActiveAudioFadePreset(-0.1)).toBeNull();
		expect(getActiveAudioFadePreset(Number.NaN)).toBeNull();
		expect(getActiveAudioFadePreset(undefined)).toBeNull();
	});

	test('clamps fade durations to the slider range', () => {
		expect(clampAudioFadeDuration(-1)).toBe(0);
		expect(clampAudioFadeDuration(0)).toBe(0);
		expect(clampAudioFadeDuration(0.25)).toBe(0.25);
		expect(clampAudioFadeDuration(5)).toBe(5);
		expect(clampAudioFadeDuration(9)).toBe(MAX_AUDIO_FADE_DURATION);
		expect(clampAudioFadeDuration(Number.NaN)).toBe(0);
		expect(clampAudioFadeDuration(Number.POSITIVE_INFINITY)).toBe(0);
		expect(clampAudioFadeDuration(undefined)).toBe(0);
	});

	test('writes the matching fade field while preserving the rest of the clip', () => {
		const clip = { id: 'clip-1', duration: 3, audioFadeIn: 0.2, audioFadeOut: 0.4 };

		const fadedIn = applyAudioFadePreset(clip, 'in', 0.25);
		expect(fadedIn).toEqual({
			id: 'clip-1',
			duration: 3,
			audioFadeIn: 0.25,
			audioFadeOut: 0.4
		});
		expect(fadedIn).not.toBe(clip);

		const fadedOut = applyAudioFadePreset(clip, 'out', 1);
		expect(fadedOut).toEqual({
			id: 'clip-1',
			duration: 3,
			audioFadeIn: 0.2,
			audioFadeOut: 1
		});
		// The source clip is never mutated.
		expect(clip).toEqual({ id: 'clip-1', duration: 3, audioFadeIn: 0.2, audioFadeOut: 0.4 });
	});

	test('re-applying the active preset returns the same clip so undo stays clean', () => {
		const clip = { id: 'clip-1', audioFadeIn: 0.5, audioFadeOut: 0.25 };
		expect(applyAudioFadePreset(clip, 'in', 0.5)).toBe(clip);
		expect(applyAudioFadePreset(clip, 'out', 0.25)).toBe(clip);
		// A near-preset stored float still snaps to the exact preset value.
		const almost = { id: 'clip-2', audioFadeIn: 0.50001 };
		expect(applyAudioFadePreset(almost, 'in', 0.5).audioFadeIn).toBe(0.5);
	});

	test('clamps preset values when applying them', () => {
		const clip = { id: 'clip-1', audioFadeIn: 0, audioFadeOut: 0 };
		expect(applyAudioFadePreset(clip, 'in', 9).audioFadeIn).toBe(MAX_AUDIO_FADE_DURATION);
		expect(applyAudioFadePreset(clip, 'out', -0.5).audioFadeOut).toBe(0);
		expect(applyAudioFadePreset(clip, 'in', Number.NaN).audioFadeIn).toBe(0);
	});

	test('formats durations with two decimals only when needed', () => {
		expect(formatAudioFadeDuration(0)).toBe('0.0s');
		expect(formatAudioFadeDuration(0.1)).toBe('0.1s');
		expect(formatAudioFadeDuration(0.25)).toBe('0.25s');
		expect(formatAudioFadeDuration(0.5)).toBe('0.5s');
		expect(formatAudioFadeDuration(1)).toBe('1.0s');
		expect(formatAudioFadeDuration(undefined)).toBe('0.0s');
	});

	test('every preset has a unique duration id', () => {
		const ids: AudioFadePresetSeconds[] = AUDIO_FADE_PRESETS.map((preset) => preset.seconds);
		expect(new Set(ids).size).toBe(AUDIO_FADE_PRESETS.length);
	});
});
