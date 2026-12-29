import {
	applyConstantSpeed,
	applySpeedCurve,
	getClipSpeedCurve,
	hasSpeedCurve,
	sameSpeedCurve,
	type SpeedCurvePoint
} from './speed-ramp';
import { clampSpeedPreset } from './speed-presets';
import { roundToFrame, type Clip, type Track } from './timeline';

export type SpeedRampApplyResult = {
	tracks: Track[];
	appliedClipIds: string[];
	skippedLockedClipIds: string[];
};

export type SpeedPresetApplyResult = SpeedRampApplyResult & {
	clearedCurveClipIds: string[];
};

// Apply one transformation to every unlocked selected clip in a single track
// transform. Later clips on the same track ripple by the duration delta and
// locked tracks are untouched.
function applySpeedChangeToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	update: (clip: Clip) => Clip | null
): SpeedRampApplyResult {
	const appliedClipIds: string[] = [];
	const skippedLockedClipIds: string[] = [];

	const wanted = new Set(clipIds);
	const orderedClipIds: string[] = [];
	const seen = new Set<string>();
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
		if (!updated) continue;
		appliedClipIds.push(clipId);
		const delta = updated.duration - clip.duration;
		const oldEnd = clip.startTime + clip.duration;
		const nextClips = [...track.clips];
		nextClips[clipIndex] = updated;
		if (delta !== 0) {
			for (let index = 0; index < nextClips.length; index += 1) {
				if (index === clipIndex) continue;
				const other = nextClips[index];
				if (other.startTime >= oldEnd - 1 / 120) {
					nextClips[index] = {
						...other,
						startTime: Math.max(0, roundToFrame(other.startTime + delta))
					};
				}
			}
		}
		nextTracks = nextTracks.map((candidate, index) =>
			index === trackIndex ? { ...candidate, clips: nextClips } : candidate
		);
	}

	return { tracks: nextTracks, appliedClipIds, skippedLockedClipIds };
}

// Apply one constant speed to every unlocked selected clip in a single track
// transform. Later clips on the same track ripple by the duration delta, locked
// tracks are untouched, and speed curves are cleared so the preset is a plain
// constant speed.
export function applySpeedPresetToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	value: number
): SpeedPresetApplyResult {
	const speed = clampSpeedPreset(value);
	const clearedCurveClipIds: string[] = [];
	const result = applySpeedChangeToTracks(tracks, clipIds, (clip) => {
		const hadCurve = hasSpeedCurve(clip);
		const updated = applyConstantSpeed(clip, speed);
		if (updated === clip) return null;
		if (hadCurve) clearedCurveClipIds.push(clip.id);
		return updated;
	});
	return { ...result, clearedCurveClipIds };
}

// Apply a speed curve to every unlocked selected clip using the same source
// window and duration math as the curve editor.
export function applySpeedRampToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	points: readonly SpeedCurvePoint[]
): SpeedRampApplyResult {
	const curve = points
		.map((point) => ({ at: point.at, speed: point.speed }))
		.sort((left, right) => left.at - right.at);
	if (curve.length < 2) return { tracks, appliedClipIds: [], skippedLockedClipIds: [] };
	return applySpeedChangeToTracks(tracks, clipIds, (clip) => {
		if (sameSpeedCurve(getClipSpeedCurve(clip), curve)) return null;
		return applySpeedCurve(clip, curve);
	});
}
