import type { EffectPreset } from './types';

export const EFFECT_DRAG_MIME = 'application/x-viko-effect-preset';
export const TRANSITION_DRAG_MIME = 'application/x-viko-clip-transition';

export const DEFAULT_TRANSITION_DURATION = 0.5;
export const MIN_TRANSITION_DURATION = 0.2;
export const MAX_TRANSITION_DURATION = 3;

export const EFFECT_PRESETS: EffectPreset[] = [
	{ id: 'effect-shake', name: 'cameraShake', kind: 'effects', category: 'motion' },
	{ id: 'effect-glitch', name: 'digitalGlitch', kind: 'effects', category: 'stylize' },
	{ id: 'effect-zoom-pulse', name: 'zoomPulse', kind: 'effects', category: 'motion' },
	{ id: 'effect-soft-blur', name: 'softBlur', kind: 'effects', category: 'lens' },
	{ id: 'effect-flicker', name: 'flicker', kind: 'effects', category: 'stylize' },
	{ id: 'effect-drift', name: 'filmDrift', kind: 'effects', category: 'motion' },
	{ id: 'transition-fade', name: 'fade', kind: 'transitions', category: 'basic' },
	{ id: 'transition-dissolve', name: 'dissolve', kind: 'transitions', category: 'basic' },
	{ id: 'transition-slide', name: 'slideIn', kind: 'transitions', category: 'motion' },
	{ id: 'transition-zoom', name: 'zoomIn', kind: 'transitions', category: 'motion' },
	{
		id: 'clip-transition-cross-dissolve',
		name: 'crossDissolve',
		kind: 'clip-transitions',
		category: 'basic'
	},
	{ id: 'clip-transition-wipe', name: 'wipe', kind: 'clip-transitions', category: 'motion' },
	{ id: 'clip-transition-push', name: 'push', kind: 'clip-transitions', category: 'motion' },
	{
		id: 'clip-transition-fade-black',
		name: 'fadeToBlack',
		kind: 'clip-transitions',
		category: 'basic'
	},
	{
		id: 'clip-transition-dip-white',
		name: 'dipToWhite',
		kind: 'clip-transitions',
		category: 'basic'
	},
	{
		id: 'clip-transition-zoom-blur',
		name: 'zoomBlur',
		kind: 'clip-transitions',
		category: 'motion'
	},
	{ id: 'filter-vintage', name: 'vintage', kind: 'filters', category: 'film' },
	{ id: 'filter-monochrome', name: 'monochrome', kind: 'filters', category: 'bw' },
	{ id: 'filter-warm', name: 'warm', kind: 'filters', category: 'color' },
	{ id: 'filter-cool', name: 'cool', kind: 'filters', category: 'color' },
	{ id: 'filter-high-contrast', name: 'highContrast', kind: 'filters', category: 'color' }
];

const presetsById: Record<string, EffectPreset> = Object.fromEntries(
	EFFECT_PRESETS.map((preset) => [preset.id, preset])
);

export function getEffectPreset(presetId: string): EffectPreset | null {
	return presetsById[presetId] ?? null;
}

export function isClipTransitionPreset(presetId: string): boolean {
	const preset = presetsById[presetId];
	return preset?.kind === 'clip-transitions';
}

export function clampTransitionDuration(duration: number): number {
	if (!Number.isFinite(duration)) return DEFAULT_TRANSITION_DURATION;
	return Math.min(MAX_TRANSITION_DURATION, Math.max(MIN_TRANSITION_DURATION, duration));
}
