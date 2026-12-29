import { clampRampSpeed, MAX_RAMP_SPEED, MIN_RAMP_SPEED } from './speed-range';
import type { Clip } from './timeline';

// one-click speeds shown in the properties panel and the clip context menu
export const QUICK_SPEED_PRESETS = [0.25, 0.5, 1, 2, 4] as const;

export type QuickSpeedPreset = (typeof QUICK_SPEED_PRESETS)[number];

const SPEED_PRESET_TOLERANCE = 0.005;

// presets and custom speeds stay inside the editor's 0.1x-8x range
export function clampSpeedPreset(speed: number): number {
	return clampRampSpeed(speed);
}

export function isSpeedPresetActive(speed: number | null | undefined, preset: number): boolean {
	if (speed === null || speed === undefined || !Number.isFinite(speed)) return false;
	return Math.abs(speed - preset) <= SPEED_PRESET_TOLERANCE;
}

// a clip has one constant speed only when it has no speed curve or the curve is
// flat; a varying curve has no single active preset
export function getConstantClipSpeed(clip: Pick<Clip, 'speed' | 'keyframes'>): number | null {
	const speeds = (clip.keyframes ?? [])
		.filter((keyframe) => keyframe.property === 'speed')
		.map((keyframe) => clampRampSpeed(keyframe.value));
	if (speeds.length === 0) return clampRampSpeed(clip.speed ?? 1);
	const first = speeds[0];
	return speeds.every((speed) => Math.abs(speed - first) < 1e-6) ? first : null;
}

export { MAX_RAMP_SPEED, MIN_RAMP_SPEED };
