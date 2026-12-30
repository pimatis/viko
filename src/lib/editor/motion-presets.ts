import type { MessageKey } from '$lib/i18n/en';
import {
	clampKeyframeValue,
	DEFAULT_VISUAL_TRANSFORM,
	FRAME_RATE,
	type Clip,
	type Keyframe,
	type KeyframeProperty,
	type Track
} from './timeline';

export const MOTION_PRESET_PROPERTIES = ['x', 'y', 'scale', 'rotation'] as const;
export type MotionPresetProperty = (typeof MOTION_PRESET_PROPERTIES)[number];

export type MotionPresetId = 'shake' | 'pulse' | 'bounce' | 'sway';

export type MotionPresetBase = {
	x: number;
	y: number;
	scale: number;
	rotation: number;
};

// normalized point in the clip: offsets are relative to the base transform so
// presets keep a clip's existing position, scale and rotation as their rest pose
export type MotionPresetPoint = {
	at: number;
	dx?: number;
	dy?: number;
	scale?: number;
	rotation?: number;
};

export type MotionPreset = {
	id: MotionPresetId;
	labelKey: MessageKey;
	descriptionKey: MessageKey;
	points: readonly MotionPresetPoint[];
};

const SHAKE_POINTS: readonly MotionPresetPoint[] = [
	{ at: 0 },
	{ at: 1 / 8, dx: 4, dy: -2, scale: 1.02, rotation: 4 },
	{ at: 2 / 8, dx: -4, dy: 2, scale: 1.01, rotation: -4 },
	{ at: 3 / 8, dx: 3.2, dy: -1.6, scale: 1.015, rotation: 3.2 },
	{ at: 4 / 8, dx: -2.4, dy: 1.2, scale: 1.01, rotation: -2.4 },
	{ at: 5 / 8, dx: 1.6, dy: -0.8, scale: 1.01, rotation: 1.6 },
	{ at: 6 / 8, dx: -0.8, dy: 0.4, scale: 1.005, rotation: -0.8 },
	{ at: 7 / 8, dx: 0.4, dy: -0.2, scale: 1.005, rotation: 0.4 },
	{ at: 1 }
];

const PULSE_POINTS: readonly MotionPresetPoint[] = [
	{ at: 0 },
	{ at: 0.25, scale: 1.12 },
	{ at: 0.5 },
	{ at: 0.75, scale: 1.12 },
	{ at: 1 }
];

const BOUNCE_POINTS: readonly MotionPresetPoint[] = [
	{ at: 0 },
	{ at: 0.12, dy: -8, scale: 1.05 },
	{ at: 0.24, scale: 0.96 },
	{ at: 0.38, dy: -6, scale: 1.04 },
	{ at: 0.5, scale: 0.97 },
	{ at: 0.64, dy: -4, scale: 1.03 },
	{ at: 0.78, scale: 0.98 },
	{ at: 1 }
];

const SWAY_POINTS: readonly MotionPresetPoint[] = [
	{ at: 0 },
	{ at: 0.25, dx: -3, rotation: -6 },
	{ at: 0.5 },
	{ at: 0.75, dx: 3, rotation: 6 },
	{ at: 1 }
];

const MOTION_PRESET_DEFINITIONS: readonly MotionPreset[] = [
	{
		id: 'shake',
		labelKey: 'motionPresetShake',
		descriptionKey: 'motionPresetShakeHint',
		points: SHAKE_POINTS
	},
	{
		id: 'pulse',
		labelKey: 'motionPresetPulse',
		descriptionKey: 'motionPresetPulseHint',
		points: PULSE_POINTS
	},
	{
		id: 'bounce',
		labelKey: 'motionPresetBounce',
		descriptionKey: 'motionPresetBounceHint',
		points: BOUNCE_POINTS
	},
	{
		id: 'sway',
		labelKey: 'motionPresetSway',
		descriptionKey: 'motionPresetSwayHint',
		points: SWAY_POINTS
	}
];

export const MOTION_PRESETS: readonly MotionPreset[] = MOTION_PRESET_DEFINITIONS.map((preset) => ({
	...preset,
	points: preset.points.map((point) => ({ ...point }))
}));

const MOTION_VALUE_TOLERANCE = 0.001;

export function getMotionPreset(id: string): MotionPreset | null {
	return MOTION_PRESETS.find((preset) => preset.id === id) ?? null;
}

function safeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FRAME_RATE;
}

function safeFrameCount(duration: number, frameRate: number): number {
	const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
	return Math.max(0, Math.floor(safeDuration * frameRate + 1e-6));
}

function finiteOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function resolveBase(base?: Partial<MotionPresetBase>): MotionPresetBase {
	return {
		x: clampKeyframeValue('x', finiteOr(base?.x, DEFAULT_VISUAL_TRANSFORM.x)),
		y: clampKeyframeValue('y', finiteOr(base?.y, DEFAULT_VISUAL_TRANSFORM.y)),
		scale: clampKeyframeValue('scale', finiteOr(base?.scale, DEFAULT_VISUAL_TRANSFORM.scale)),
		rotation: clampKeyframeValue(
			'rotation',
			finiteOr(base?.rotation, DEFAULT_VISUAL_TRANSFORM.rotation)
		)
	};
}

export function getClipMotionBase(clip: Pick<Clip, 'visualTransform'>): MotionPresetBase {
	const transform = clip.visualTransform;
	return {
		x: finiteOr(transform?.x, DEFAULT_VISUAL_TRANSFORM.x),
		y: finiteOr(transform?.y, DEFAULT_VISUAL_TRANSFORM.y),
		scale: finiteOr(transform?.scale, DEFAULT_VISUAL_TRANSFORM.scale),
		rotation: finiteOr(transform?.rotation, DEFAULT_VISUAL_TRANSFORM.rotation)
	};
}

function pointValue(
	property: MotionPresetProperty,
	point: MotionPresetPoint,
	base: MotionPresetBase
): number {
	if (property === 'x') return base.x + (point.dx ?? 0);
	if (property === 'y') return base.y + (point.dy ?? 0);
	if (property === 'scale') return base.scale * (point.scale ?? 1);
	return base.rotation + (point.rotation ?? 0);
}

function compareKeyframes(left: Keyframe, right: Keyframe): number {
	return left.time - right.time || left.property.localeCompare(right.property);
}

function isMotionPresetProperty(property: KeyframeProperty): property is MotionPresetProperty {
	return (MOTION_PRESET_PROPERTIES as readonly KeyframeProperty[]).includes(property);
}

function isMotionPresetKeyframe(keyframe: Keyframe): boolean {
	return isMotionPresetProperty(keyframe.property);
}

// frame-aligned transform keyframes covering the clip duration; the normalized
// preset points are projected onto the clip's available frames
export function buildMotionPresetKeyframes(
	presetId: MotionPresetId,
	duration: number,
	idPrefix: string,
	frameRate = FRAME_RATE,
	base?: Partial<MotionPresetBase>
): Keyframe[] {
	const preset = getMotionPreset(presetId);
	if (!preset) return [];
	const fps = safeFrameRate(frameRate);
	const totalFrames = safeFrameCount(duration, fps);
	const restBase = resolveBase(base);
	const keyframes: Keyframe[] = [];

	for (const property of MOTION_PRESET_PROPERTIES) {
		const usedFrames = new Set<number>();
		preset.points.forEach((point, index) => {
			const frame = Math.min(totalFrames, Math.max(0, Math.round(point.at * totalFrames)));
			if (usedFrames.has(frame)) return;
			usedFrames.add(frame);
			keyframes.push({
				id: `${idPrefix}-${property}-${index}`,
				time: frame / fps,
				property,
				value: clampKeyframeValue(property, pointValue(property, point, restBase)),
				easing: 'linear'
			});
		});
	}

	return keyframes.sort(compareKeyframes);
}

export function motionPresetMatches(
	presetId: MotionPresetId,
	keyframes: readonly Keyframe[] | undefined,
	duration: number,
	frameRate = FRAME_RATE,
	base?: Partial<MotionPresetBase>,
	valueTolerance = MOTION_VALUE_TOLERANCE
): boolean {
	const generated = buildMotionPresetKeyframes(presetId, duration, 'match', frameRate, base);
	if (generated.length === 0) return false;
	const existing = (keyframes ?? []).filter(isMotionPresetKeyframe);
	if (existing.length !== generated.length) return false;
	const frameTolerance = 1 / safeFrameRate(frameRate) + 1e-6;

	for (const property of MOTION_PRESET_PROPERTIES) {
		const expected = generated
			.filter((keyframe) => keyframe.property === property)
			.sort((left, right) => left.time - right.time);
		const actual = existing
			.filter((keyframe) => keyframe.property === property)
			.sort((left, right) => left.time - right.time);
		if (actual.length !== expected.length) return false;
		for (let index = 0; index < expected.length; index += 1) {
			if (Math.abs(actual[index].time - expected[index].time) > frameTolerance) return false;
			if (Math.abs(actual[index].value - expected[index].value) > valueTolerance) return false;
		}
	}
	return true;
}

export function getActiveMotionPresetId(
	clip: Pick<Clip, 'keyframes' | 'duration' | 'visualTransform'>,
	frameRate = FRAME_RATE
): MotionPresetId | null {
	const base = getClipMotionBase(clip);
	for (const preset of MOTION_PRESETS) {
		if (motionPresetMatches(preset.id, clip.keyframes, clip.duration, frameRate, base)) {
			return preset.id;
		}
	}
	return null;
}

export type MotionPresetConflict = {
	hasTransformKeyframes: boolean;
	properties: MotionPresetProperty[];
	activePresetId: MotionPresetId | null;
};

export function getMotionPresetConflict(
	clip: Pick<Clip, 'keyframes' | 'duration' | 'visualTransform'>,
	frameRate = FRAME_RATE
): MotionPresetConflict {
	const present = new Set(
		(clip.keyframes ?? []).map((keyframe) => keyframe.property).filter(isMotionPresetProperty)
	);
	const properties = MOTION_PRESET_PROPERTIES.filter((property) => present.has(property));
	if (properties.length === 0) {
		return { hasTransformKeyframes: false, properties: [], activePresetId: null };
	}
	return {
		hasTransformKeyframes: true,
		properties,
		activePresetId: getActiveMotionPresetId(clip, frameRate)
	};
}

// adds transform keyframes to a clip that has none, keeping unrelated animation
// slots untouched; existing transform keyframes block the preset
export function applyMotionPresetToClip(
	clip: Clip,
	presetId: MotionPresetId,
	idPrefix: string,
	frameRate = FRAME_RATE
): Clip {
	const preset = getMotionPreset(presetId);
	if (!preset) return clip;
	const conflict = getMotionPresetConflict(clip, frameRate);
	if (conflict.activePresetId === preset.id) return clip;
	if (conflict.hasTransformKeyframes) return clip;
	const keyframes = [
		...(clip.keyframes ?? []).filter((keyframe) => !isMotionPresetKeyframe(keyframe)),
		...buildMotionPresetKeyframes(
			preset.id,
			clip.duration,
			idPrefix,
			frameRate,
			getClipMotionBase(clip)
		)
	].sort(compareKeyframes);
	return { ...clip, keyframes };
}

export type MotionPresetTrackApplyResult = {
	tracks: Track[];
	appliedClipIds: string[];
	skippedLockedClipIds: string[];
	conflictClipIds: string[];
};

function applyToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	presetId: MotionPresetId,
	update: (clip: Clip, clipId: string) => Clip,
	frameRate: number
): MotionPresetTrackApplyResult {
	const appliedClipIds: string[] = [];
	const skippedLockedClipIds: string[] = [];
	const conflictClipIds: string[] = [];
	const wanted = new Set(clipIds);
	const seen = new Set<string>();
	const orderedClipIds: string[] = [];
	for (const track of tracks) {
		for (const clip of track.clips) {
			if (!wanted.has(clip.id) || seen.has(clip.id)) continue;
			seen.add(clip.id);
			orderedClipIds.push(clip.id);
		}
	}

	let nextTracks = tracks;
	for (const clipId of orderedClipIds) {
		const trackIndex = nextTracks.findIndex((track) =>
			track.clips.some((clip) => clip.id === clipId)
		);
		if (trackIndex < 0) continue;
		const track = nextTracks[trackIndex];
		if (track.locked) {
			skippedLockedClipIds.push(clipId);
			continue;
		}
		const clipIndex = track.clips.findIndex((clip) => clip.id === clipId);
		const clip = track.clips[clipIndex];
		if (clip.sequence) continue;
		const conflict = getMotionPresetConflict(clip, frameRate);
		if (conflict.activePresetId === presetId) continue;
		if (conflict.hasTransformKeyframes) {
			conflictClipIds.push(clipId);
			continue;
		}
		const updated = update(clip, clipId);
		if (updated === clip) continue;
		appliedClipIds.push(clipId);
		const nextClips = [...track.clips];
		nextClips[clipIndex] = updated;
		nextTracks = nextTracks.map((candidate, index) =>
			index === trackIndex ? { ...candidate, clips: nextClips } : candidate
		);
	}

	return { tracks: nextTracks, appliedClipIds, skippedLockedClipIds, conflictClipIds };
}

export function applyMotionPresetToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	presetId: MotionPresetId,
	idPrefix: string,
	frameRate = FRAME_RATE
): MotionPresetTrackApplyResult {
	const preset = getMotionPreset(presetId);
	if (!preset) {
		return { tracks, appliedClipIds: [], skippedLockedClipIds: [], conflictClipIds: [] };
	}
	return applyToTracks(
		tracks,
		clipIds,
		presetId,
		(clip, clipId) => applyMotionPresetToClip(clip, presetId, `${idPrefix}-${clipId}`, frameRate),
		frameRate
	);
}
