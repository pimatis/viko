import type { MessageKey } from '$lib/i18n/en';
import {
	clampTrackAudioEffects,
	DEFAULT_TRACK_AUDIO_EFFECTS,
	type TrackAudioEffects
} from './track-effects';

// One-click effect chains for a mixer channel. Every preset sets the full set
// of engine-applied fields so applying one never leaves a field from the
// previous preset behind.
export type MixerEffectPresetId = 'neutral' | 'voice' | 'podcast' | 'music';

export type MixerEffectPreset = {
	id: MixerEffectPresetId;
	labelKey: MessageKey;
	effects: TrackAudioEffects;
};

// Saved and live values are exact numbers, but keep a small tolerance for
// float noise without letting a single slider step still match a preset.
export const MIXER_EFFECT_PRESET_TOLERANCE = 0.05;

const PRESET_DEFINITIONS: readonly MixerEffectPreset[] = [
	{
		id: 'neutral',
		labelKey: 'mixerPresetNeutral',
		effects: DEFAULT_TRACK_AUDIO_EFFECTS
	},
	{
		id: 'voice',
		labelKey: 'mixerPresetVoice',
		effects: {
			eqLow: -2,
			eqMid: 3,
			eqHigh: 3,
			compressorThreshold: -24,
			compressorRatio: 4,
			reverbAmount: 8
		}
	},
	{
		id: 'podcast',
		labelKey: 'mixerPresetPodcast',
		effects: {
			eqLow: 2,
			eqMid: 1,
			eqHigh: 1,
			compressorThreshold: -28,
			compressorRatio: 6,
			reverbAmount: 12
		}
	},
	{
		id: 'music',
		labelKey: 'mixerPresetMusic',
		effects: {
			eqLow: 2,
			eqMid: 0,
			eqHigh: 2,
			compressorThreshold: -18,
			compressorRatio: 2.5,
			reverbAmount: 15
		}
	}
];

// sanitise preset definitions through the same clamp used for live edits and
// saved projects so every value stays inside the engine's accepted range
export const MIXER_EFFECT_PRESETS: readonly MixerEffectPreset[] = PRESET_DEFINITIONS.map(
	(preset) => ({
		id: preset.id,
		labelKey: preset.labelKey,
		effects: clampTrackAudioEffects(preset.effects)
	})
);

export function getMixerEffectPreset(id: string): MixerEffectPreset | null {
	return MIXER_EFFECT_PRESETS.find((preset) => preset.id === id) ?? null;
}

const EFFECT_KEYS: readonly (keyof TrackAudioEffects)[] = [
	'eqLow',
	'eqMid',
	'eqHigh',
	'compressorThreshold',
	'compressorRatio',
	'reverbAmount'
];

export function mixerEffectPresetMatches(
	preset: Pick<MixerEffectPreset, 'effects'>,
	effects: TrackAudioEffects | undefined,
	tolerance = MIXER_EFFECT_PRESET_TOLERANCE
): boolean {
	const current = effects ?? DEFAULT_TRACK_AUDIO_EFFECTS;
	return EFFECT_KEYS.every((key) => Math.abs(current[key] - preset.effects[key]) <= tolerance);
}

export function getActiveMixerEffectPresetId(
	effects: TrackAudioEffects | undefined
): MixerEffectPresetId | null {
	return (
		MIXER_EFFECT_PRESETS.find((preset) => mixerEffectPresetMatches(preset, effects))?.id ?? null
	);
}
