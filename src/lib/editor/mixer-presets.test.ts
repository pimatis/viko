/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	type TrackAudioEffects
} from './track-effects';
import {
	getActiveMixerEffectPresetId,
	getMixerEffectPreset,
	MIXER_EFFECT_PRESETS,
	MIXER_EFFECT_PRESET_TOLERANCE,
	mixerEffectPresetMatches,
	type MixerEffectPresetId
} from './mixer-presets';

function makeEffects(overrides: Partial<TrackAudioEffects> = {}): TrackAudioEffects {
	return { ...DEFAULT_TRACK_AUDIO_EFFECTS, ...overrides };
}

describe('mixer effect presets', () => {
	test('lists the four channel presets in a stable order', () => {
		expect(MIXER_EFFECT_PRESETS.map((preset) => preset.id)).toEqual([
			'neutral',
			'voice',
			'podcast',
			'music'
		]);
		expect(new Set(MIXER_EFFECT_PRESETS.map((preset) => preset.labelKey)).size).toBe(4);
		for (const id of ['neutral', 'voice', 'podcast', 'music'] as const) {
			expect(getMixerEffectPreset(id)?.id).toBe(id);
		}
		expect(getMixerEffectPreset('unknown')).toBeNull();
	});

	test('every preset value stays inside the engine range after clamping', () => {
		for (const preset of MIXER_EFFECT_PRESETS) {
			const effects = preset.effects;
			expect(effects).toEqual(clampTrackAudioEffects(effects));
			expect(effects.eqLow).toBeGreaterThanOrEqual(-12);
			expect(effects.eqLow).toBeLessThanOrEqual(12);
			expect(effects.eqMid).toBeGreaterThanOrEqual(-12);
			expect(effects.eqMid).toBeLessThanOrEqual(12);
			expect(effects.eqHigh).toBeGreaterThanOrEqual(-12);
			expect(effects.eqHigh).toBeLessThanOrEqual(12);
			expect(effects.compressorThreshold).toBeGreaterThanOrEqual(-60);
			expect(effects.compressorThreshold).toBeLessThanOrEqual(0);
			expect(effects.compressorRatio).toBeGreaterThanOrEqual(1);
			expect(effects.compressorRatio).toBeLessThanOrEqual(20);
			expect(effects.reverbAmount).toBeGreaterThanOrEqual(0);
			expect(effects.reverbAmount).toBeLessThanOrEqual(100);
			// ratio control steps in 0.5 increments
			expect(effects.compressorRatio * 2).toBe(Math.round(effects.compressorRatio * 2));
		}
	});

	test('neutral matches the default reset values and others are distinct', () => {
		const neutral = getMixerEffectPreset('neutral');
		expect(neutral?.effects).toEqual(DEFAULT_TRACK_AUDIO_EFFECTS);
		expect(neutral?.effects).not.toBe(DEFAULT_TRACK_AUDIO_EFFECTS);
		const signatures = new Set(
			MIXER_EFFECT_PRESETS.map((preset) => JSON.stringify(preset.effects))
		);
		expect(signatures.size).toBe(MIXER_EFFECT_PRESETS.length);
	});

	test('voice, podcast and music express the intended character', () => {
		const voice = getMixerEffectPreset('voice')!.effects;
		const podcast = getMixerEffectPreset('podcast')!.effects;
		const music = getMixerEffectPreset('music')!.effects;

		// voice: clarity presence boost with moderate compression and light reverb
		expect(voice.eqLow).toBeLessThan(0);
		expect(voice.eqMid).toBeGreaterThan(0);
		expect(voice.eqHigh).toBeGreaterThan(0);
		expect(voice.compressorThreshold).toBeLessThan(0);
		expect(voice.compressorRatio).toBeGreaterThanOrEqual(3);
		expect(voice.reverbAmount).toBeGreaterThan(0);

		// podcast: warmer low end and stronger compression than voice
		expect(podcast.eqLow).toBeGreaterThan(0);
		expect(podcast.compressorThreshold).toBeLessThan(voice.compressorThreshold);
		expect(podcast.compressorRatio).toBeGreaterThan(voice.compressorRatio);
		expect(podcast.reverbAmount).toBeGreaterThan(0);

		// music: gentle EQ and soft compression with reverb added
		expect(music.eqLow).toBeGreaterThan(0);
		expect(music.eqHigh).toBeGreaterThan(0);
		expect(music.compressorRatio).toBeLessThan(voice.compressorRatio);
		expect(music.compressorRatio).toBeLessThan(podcast.compressorRatio);
		expect(music.reverbAmount).toBeGreaterThan(0);
	});

	test('each preset matches its own values within tolerance', () => {
		for (const preset of MIXER_EFFECT_PRESETS) {
			expect(mixerEffectPresetMatches(preset, preset.effects)).toBe(true);
			expect(getActiveMixerEffectPresetId(preset.effects)).toBe(preset.id);
			expect(
				getActiveMixerEffectPresetId(
					makeEffects(
						Object.fromEntries(
							Object.entries(preset.effects).map(([key, value]) => [
								key,
								value + MIXER_EFFECT_PRESET_TOLERANCE * 0.8
							])
						) as Partial<TrackAudioEffects>
					)
				)
			).toBe(preset.id);
		}
	});

	test('missing effects select neutral and edited values select nothing', () => {
		expect(getActiveMixerEffectPresetId(undefined)).toBe('neutral');
		expect(getActiveMixerEffectPresetId(makeEffects())).toBe('neutral');

		const voice = getMixerEffectPreset('voice')!.effects;
		// every field being off by a slider-sized step must break the match
		expect(
			getActiveMixerEffectPresetId(makeEffects({ ...voice, eqLow: voice.eqLow + 1 }))
		).toBeNull();
		expect(
			getActiveMixerEffectPresetId(makeEffects({ ...voice, eqMid: voice.eqMid - 1 }))
		).toBeNull();
		expect(
			getActiveMixerEffectPresetId(makeEffects({ ...voice, eqHigh: voice.eqHigh + 1 }))
		).toBeNull();
		expect(
			getActiveMixerEffectPresetId(
				makeEffects({ ...voice, compressorThreshold: voice.compressorThreshold + 1 })
			)
		).toBeNull();
		expect(
			getActiveMixerEffectPresetId(
				makeEffects({ ...voice, compressorRatio: voice.compressorRatio + 0.5 })
			)
		).toBeNull();
		expect(
			getActiveMixerEffectPresetId(makeEffects({ ...voice, reverbAmount: voice.reverbAmount + 1 }))
		).toBeNull();
		expect(
			mixerEffectPresetMatches(
				getMixerEffectPreset('voice')!,
				makeEffects({
					...voice,
					reverbAmount: voice.reverbAmount + MIXER_EFFECT_PRESET_TOLERANCE * 2
				})
			)
		).toBe(false);

		// a value halfway between presets is custom rather than a false match
		const custom = makeEffects({
			eqLow: 1,
			eqMid: 2,
			eqHigh: 2,
			compressorThreshold: -21,
			compressorRatio: 3,
			reverbAmount: 10
		});
		expect(getActiveMixerEffectPresetId(custom)).toBeNull();
	});

	test('unknown preset IDs resolve to null', () => {
		const ids: MixerEffectPresetId[] = ['neutral', 'voice', 'podcast', 'music'];
		for (const id of ids) expect(getMixerEffectPreset(id)?.effects).toBeDefined();
		expect(getMixerEffectPreset('')).toBeNull();
		expect(getMixerEffectPreset('voice ')).toBeNull();
	});
});
