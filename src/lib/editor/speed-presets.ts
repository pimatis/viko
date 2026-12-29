import type { MessageKey } from '$lib/i18n/en';
import { clampRampSpeed, MAX_RAMP_SPEED, MIN_RAMP_SPEED } from './speed-range';
import type { SpeedCurvePoint } from './speed-ramp';
import type { Clip } from './timeline';

// one-click speeds shown in the properties panel and the clip context menu
export const QUICK_SPEED_PRESETS = [0.25, 0.5, 1, 2, 4] as const;

export type QuickSpeedPreset = (typeof QUICK_SPEED_PRESETS)[number];

const SPEED_PRESET_TOLERANCE = 0.005;
const RAMP_AT_TOLERANCE = 1e-4;

export type SpeedRampPresetId = 'softSlow' | 'fastInSlowOut' | 'punchIn' | 'zigzag';

export type SpeedRampPreset = {
	id: SpeedRampPresetId;
	labelKey: MessageKey;
	descriptionKey: MessageKey;
	points: readonly SpeedCurvePoint[];
};

// ready-made curves: each starts at the clip start and ends at the clip end,
// with every speed point inside the editor's 0.1x-8x range
const SPEED_RAMP_PRESET_DEFINITIONS: readonly SpeedRampPreset[] = [
	{
		id: 'softSlow',
		labelKey: 'speedRampPresetSoftSlow',
		descriptionKey: 'speedRampPresetSoftSlowHint',
		points: [
			{ at: 0, speed: 1 },
			{ at: 0.5, speed: 0.5 },
			{ at: 1, speed: 1 }
		]
	},
	{
		id: 'fastInSlowOut',
		labelKey: 'speedRampPresetFastInSlowOut',
		descriptionKey: 'speedRampPresetFastInSlowOutHint',
		points: [
			{ at: 0, speed: 3 },
			{ at: 0.5, speed: 1 },
			{ at: 1, speed: 0.5 }
		]
	},
	{
		id: 'punchIn',
		labelKey: 'speedRampPresetPunchIn',
		descriptionKey: 'speedRampPresetPunchInHint',
		points: [
			{ at: 0, speed: 1 },
			{ at: 0.42, speed: 3 },
			{ at: 0.58, speed: 3 },
			{ at: 1, speed: 1 }
		]
	},
	{
		id: 'zigzag',
		labelKey: 'speedRampPresetZigzag',
		descriptionKey: 'speedRampPresetZigzagHint',
		points: [
			{ at: 0, speed: 1 },
			{ at: 0.25, speed: 2 },
			{ at: 0.5, speed: 0.5 },
			{ at: 0.75, speed: 2 },
			{ at: 1, speed: 1 }
		]
	}
];

export const SPEED_RAMP_PRESETS: readonly SpeedRampPreset[] = SPEED_RAMP_PRESET_DEFINITIONS.map(
	(preset) => ({
		...preset,
		points: preset.points.map((point) => ({ at: point.at, speed: point.speed }))
	})
);

export function getSpeedRampPreset(id: SpeedRampPresetId): SpeedRampPreset | null {
	return SPEED_RAMP_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function speedRampPresetMatches(
	preset: Pick<SpeedRampPreset, 'points'>,
	points: readonly SpeedCurvePoint[],
	atTolerance = RAMP_AT_TOLERANCE
): boolean {
	if (points.length !== preset.points.length) return false;
	const sorted = [...points].sort((left, right) => left.at - right.at);
	const expected = [...preset.points].sort((left, right) => left.at - right.at);
	return sorted.every(
		(point, index) =>
			Math.abs(point.at - expected[index].at) <= atTolerance &&
			Math.abs(clampRampSpeed(point.speed) - expected[index].speed) <= SPEED_PRESET_TOLERANCE
	);
}

// Saved projects round clip lengths and keyframe times to frames, so a point
// can shift by up to one frame relative to the clip length after reopening.
export function getActiveSpeedRampPresetId(
	clip: Pick<Clip, 'speed' | 'keyframes' | 'duration'>,
	frameRate = 30
): SpeedRampPresetId | null {
	const keyframes = (clip.keyframes ?? [])
		.filter((keyframe) => keyframe.property === 'speed')
		.sort((left, right) => left.time - right.time);
	if (keyframes.length === 0) return null;
	const duration = Math.max(1e-6, clip.duration);
	const points = keyframes.map((keyframe) => ({
		at: Math.min(1, Math.max(0, keyframe.time / duration)),
		speed: clampRampSpeed(keyframe.value)
	}));
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
	const atTolerance = 1 / fps / duration + RAMP_AT_TOLERANCE;
	for (const preset of SPEED_RAMP_PRESETS) {
		if (speedRampPresetMatches(preset, points, atTolerance)) return preset.id;
	}
	return null;
}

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
