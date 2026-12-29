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

export const KEN_BURNS_MOTION_PROPERTIES = ['x', 'y', 'scale'] as const;
export type KenBurnsMotionProperty = (typeof KEN_BURNS_MOTION_PROPERTIES)[number];

export type KenBurnsPresetId = 'zoomIn' | 'zoomOut' | 'panLeft' | 'panRight' | 'panUp';

export type KenBurnsCurve = {
	property: KenBurnsMotionProperty;
	from: number;
	to: number;
};

export type KenBurnsPreset = {
	id: KenBurnsPresetId;
	labelKey: MessageKey;
	descriptionKey: MessageKey;
	curves: readonly KenBurnsCurve[];
};

// x/y are frame percentages with 50 as the centre, matching VisualTransform,
// so a +3% pan offset moves the layer from 53 to 47.
const KEN_BURNS_PRESET_DEFINITIONS: readonly KenBurnsPreset[] = [
	{
		id: 'zoomIn',
		labelKey: 'kenBurnsPresetZoomIn',
		descriptionKey: 'kenBurnsPresetZoomInHint',
		curves: [
			{ property: 'x', from: 50, to: 50 },
			{ property: 'y', from: 50, to: 50 },
			{ property: 'scale', from: 1, to: 1.15 }
		]
	},
	{
		id: 'zoomOut',
		labelKey: 'kenBurnsPresetZoomOut',
		descriptionKey: 'kenBurnsPresetZoomOutHint',
		curves: [
			{ property: 'x', from: 50, to: 50 },
			{ property: 'y', from: 50, to: 50 },
			{ property: 'scale', from: 1.15, to: 1 }
		]
	},
	{
		id: 'panLeft',
		labelKey: 'kenBurnsPresetPanLeft',
		descriptionKey: 'kenBurnsPresetPanLeftHint',
		curves: [
			{ property: 'x', from: 53, to: 47 },
			{ property: 'y', from: 50, to: 50 },
			{ property: 'scale', from: 1.12, to: 1.12 }
		]
	},
	{
		id: 'panRight',
		labelKey: 'kenBurnsPresetPanRight',
		descriptionKey: 'kenBurnsPresetPanRightHint',
		curves: [
			{ property: 'x', from: 47, to: 53 },
			{ property: 'y', from: 50, to: 50 },
			{ property: 'scale', from: 1.12, to: 1.12 }
		]
	},
	{
		id: 'panUp',
		labelKey: 'kenBurnsPresetPanUp',
		descriptionKey: 'kenBurnsPresetPanUpHint',
		curves: [
			{ property: 'x', from: 50, to: 50 },
			{ property: 'y', from: 53, to: 47 },
			{ property: 'scale', from: 1.12, to: 1.12 }
		]
	}
];

export const KEN_BURNS_PRESETS: readonly KenBurnsPreset[] = KEN_BURNS_PRESET_DEFINITIONS.map(
	(preset) => ({
		...preset,
		curves: preset.curves.map((curve) => ({ ...curve }))
	})
);

const KEN_BURNS_VALUE_TOLERANCE = 0.001;

export function getKenBurnsPreset(id: string): KenBurnsPreset | null {
	return KEN_BURNS_PRESETS.find((preset) => preset.id === id) ?? null;
}

function safeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FRAME_RATE;
}

function endFrameTime(duration: number, frameRate: number): number {
	const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
	const frames = Math.max(0, Math.floor(safeDuration * frameRate + 1e-6));
	return frames / frameRate;
}

function compareKenBurnsKeyframes(left: Keyframe, right: Keyframe): number {
	return left.time - right.time || left.property.localeCompare(right.property);
}

function isMotionKeyframe(keyframe: Keyframe): boolean {
	return (KEN_BURNS_MOTION_PROPERTIES as readonly KeyframeProperty[]).includes(keyframe.property);
}

// two linear keyframes per motion property at clip start and clip end; a zero
// or sub-frame clip collapses to a single start keyframe so times stay safe
export function buildKenBurnsKeyframes(
	preset: Pick<KenBurnsPreset, 'curves'>,
	duration: number,
	idPrefix: string,
	frameRate = FRAME_RATE
): Keyframe[] {
	const fps = safeFrameRate(frameRate);
	const endTime = endFrameTime(duration, fps);
	const keyframes: Keyframe[] = [];
	for (const curve of preset.curves) {
		keyframes.push({
			id: `${idPrefix}-${curve.property}-0`,
			time: 0,
			property: curve.property,
			value: clampKeyframeValue(curve.property, curve.from),
			easing: 'linear'
		});
		if (endTime > 0) {
			keyframes.push({
				id: `${idPrefix}-${curve.property}-1`,
				time: endTime,
				property: curve.property,
				value: clampKeyframeValue(curve.property, curve.to),
				easing: 'linear'
			});
		}
	}
	return keyframes.sort(compareKenBurnsKeyframes);
}

export function kenBurnsPresetMatches(
	preset: Pick<KenBurnsPreset, 'curves'>,
	keyframes: readonly Keyframe[] | undefined,
	duration: number,
	frameRate = FRAME_RATE,
	valueTolerance = KEN_BURNS_VALUE_TOLERANCE
): boolean {
	const fps = safeFrameRate(frameRate);
	const endTime = endFrameTime(duration, fps);
	const endFrame = Math.max(0, Math.round(endTime * fps));
	const expectedPerProperty = endTime > 0 ? 2 : 1;
	const motion = (keyframes ?? []).filter(isMotionKeyframe);
	if (motion.length !== preset.curves.length * expectedPerProperty) return false;

	for (const curve of preset.curves) {
		const series = motion
			.filter((keyframe) => keyframe.property === curve.property)
			.sort((left, right) => left.time - right.time);
		if (series.length !== expectedPerProperty) return false;
		const first = series[0];
		if (Math.round(first.time * fps) !== 0) return false;
		if (Math.abs(first.value - clampKeyframeValue(curve.property, curve.from)) > valueTolerance) {
			return false;
		}
		if (expectedPerProperty === 1) continue;
		const last = series[1];
		if (!(last.time > first.time)) return false;
		if (Math.abs(Math.round(last.time * fps) - endFrame) > 1) return false;
		if (Math.abs(last.value - clampKeyframeValue(curve.property, curve.to)) > valueTolerance) {
			return false;
		}
	}
	return true;
}

// saved projects can shift the last keyframe by one frame relative to the
// frame-rounded clip duration, so matching allows the same one-frame drift
export function getActiveKenBurnsPresetId(
	clip: Pick<Clip, 'keyframes' | 'duration'>,
	frameRate = FRAME_RATE
): KenBurnsPresetId | null {
	for (const preset of KEN_BURNS_PRESETS) {
		if (kenBurnsPresetMatches(preset, clip.keyframes, clip.duration, frameRate)) return preset.id;
	}
	return null;
}

function hasMotionKeyframes(clip: Pick<Clip, 'keyframes'>): boolean {
	return clip.keyframes?.some(isMotionKeyframe) ?? false;
}

function resetMotionBaseTransform(clip: Clip): Clip['visualTransform'] {
	if (!clip.visualTransform) return undefined;
	if (
		(clip.visualTransform.x ?? DEFAULT_VISUAL_TRANSFORM.x) === DEFAULT_VISUAL_TRANSFORM.x &&
		(clip.visualTransform.y ?? DEFAULT_VISUAL_TRANSFORM.y) === DEFAULT_VISUAL_TRANSFORM.y &&
		(clip.visualTransform.scale ?? DEFAULT_VISUAL_TRANSFORM.scale) ===
			DEFAULT_VISUAL_TRANSFORM.scale
	) {
		return clip.visualTransform;
	}
	return {
		...DEFAULT_VISUAL_TRANSFORM,
		...clip.visualTransform,
		x: DEFAULT_VISUAL_TRANSFORM.x,
		y: DEFAULT_VISUAL_TRANSFORM.y,
		scale: DEFAULT_VISUAL_TRANSFORM.scale
	};
}

// replaces only the x/y/scale keyframes and keeps every other animation slot
export function applyKenBurnsToClip(
	clip: Clip,
	presetId: KenBurnsPresetId,
	idPrefix: string,
	frameRate = FRAME_RATE
): Clip {
	const preset = getKenBurnsPreset(presetId);
	if (!preset) return clip;
	if (getActiveKenBurnsPresetId(clip, frameRate) === preset.id) return clip;
	const keyframes = [
		...(clip.keyframes ?? []).filter((keyframe) => !isMotionKeyframe(keyframe)),
		...buildKenBurnsKeyframes(preset, clip.duration, idPrefix, frameRate)
	].sort(compareKenBurnsKeyframes);
	const visualTransform = resetMotionBaseTransform(clip);
	return {
		...clip,
		keyframes,
		...(visualTransform ? { visualTransform } : {})
	};
}

// clears the motion preset as one action: drops x/y/scale keyframes and resets
// the base transform while leaving rotation, flips, masks and other keyframes
export function clearKenBurnsFromClip(clip: Clip): Clip {
	const remaining = clip.keyframes?.filter((keyframe) => !isMotionKeyframe(keyframe));
	const nextKeyframes = remaining && remaining.length > 0 ? remaining : undefined;
	const visualTransform = resetMotionBaseTransform(clip);
	const sameKeyframes =
		(nextKeyframes?.length ?? 0) === (clip.keyframes?.length ?? 0) && !hasMotionKeyframes(clip);
	const sameTransform = visualTransform === clip.visualTransform;
	if (sameKeyframes && sameTransform) return clip;
	return {
		...clip,
		keyframes: nextKeyframes,
		...(visualTransform ? { visualTransform } : {})
	};
}

export type KenBurnsTrackApplyResult = {
	tracks: Track[];
	appliedClipIds: string[];
	skippedLockedClipIds: string[];
};

function applyToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	update: (clip: Clip) => Clip
): KenBurnsTrackApplyResult {
	const appliedClipIds: string[] = [];
	const skippedLockedClipIds: string[] = [];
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
		const updated = update(clip);
		if (updated === clip) continue;
		appliedClipIds.push(clipId);
		const nextClips = [...track.clips];
		nextClips[clipIndex] = updated;
		nextTracks = nextTracks.map((candidate, index) =>
			index === trackIndex ? { ...candidate, clips: nextClips } : candidate
		);
	}

	return { tracks: nextTracks, appliedClipIds, skippedLockedClipIds };
}

// applies one preset to every unlocked selected clip as one track transform
export function applyKenBurnsToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	presetId: KenBurnsPresetId,
	idPrefix: string,
	frameRate = FRAME_RATE
): KenBurnsTrackApplyResult {
	const preset = getKenBurnsPreset(presetId);
	if (!preset) return { tracks, appliedClipIds: [], skippedLockedClipIds: [] };
	return applyToTracks(tracks, clipIds, (clip) =>
		applyKenBurnsToClip(clip, presetId, `${idPrefix}-${clip.id}`, frameRate)
	);
}

export function clearKenBurnsFromTracks(
	tracks: Track[],
	clipIds: readonly string[]
): KenBurnsTrackApplyResult {
	return applyToTracks(tracks, clipIds, clearKenBurnsFromClip);
}
