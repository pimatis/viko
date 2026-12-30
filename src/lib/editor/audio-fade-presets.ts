// Pure helpers for the quick audio fade buttons in the Properties audio
// section. Presets write the existing clip.audioFadeIn/audioFadeOut fields so
// preview, export and saved projects share one source of truth.
export const AUDIO_FADE_PRESETS = [
	{ seconds: 0.1, label: '0.1s' },
	{ seconds: 0.25, label: '0.25s' },
	{ seconds: 0.5, label: '0.5s' },
	{ seconds: 1, label: '1s' }
] as const;

export type AudioFadeEdge = 'in' | 'out';
export type AudioFadePresetSeconds = (typeof AUDIO_FADE_PRESETS)[number]['seconds'];

export const MAX_AUDIO_FADE_DURATION = 5;

// Fade sliders step by 0.1 but 0.25 is only reachable from a preset, so keep
// the match tolerance tight enough to reject a single slider step.
export const AUDIO_FADE_PRESET_TOLERANCE = 0.001;

export function clampAudioFadeDuration(value: number | undefined): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
	return Math.min(MAX_AUDIO_FADE_DURATION, Math.max(0, value));
}

export function isAudioFadePresetActive(
	value: number | undefined,
	seconds: number,
	tolerance = AUDIO_FADE_PRESET_TOLERANCE
): boolean {
	if (typeof value !== 'number' || !Number.isFinite(value)) return false;
	return Math.abs(value - seconds) <= tolerance;
}

export function getActiveAudioFadePreset(value: number | undefined): AudioFadePresetSeconds | null {
	const preset = AUDIO_FADE_PRESETS.find((candidate) =>
		isAudioFadePresetActive(value, candidate.seconds)
	);
	return preset ? preset.seconds : null;
}

export function applyAudioFadePreset<T extends { audioFadeIn?: number; audioFadeOut?: number }>(
	clip: T,
	edge: AudioFadeEdge,
	seconds: number
): T {
	const value = clampAudioFadeDuration(seconds);
	const current = edge === 'in' ? clip.audioFadeIn : clip.audioFadeOut;
	if (current === value) return clip;
	return edge === 'in' ? { ...clip, audioFadeIn: value } : { ...clip, audioFadeOut: value };
}

export function formatAudioFadeDuration(seconds: number | undefined): string {
	const safe = clampAudioFadeDuration(seconds);
	return `${safe.toFixed(2).replace(/0$/, '')}s`;
}
