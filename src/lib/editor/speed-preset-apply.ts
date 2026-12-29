import { applyConstantSpeed, hasSpeedCurve } from './speed-ramp';
import { clampSpeedPreset } from './speed-presets';
import { roundToFrame, type Track } from './timeline';

export type SpeedPresetApplyResult = {
	tracks: Track[];
	appliedClipIds: string[];
	skippedLockedClipIds: string[];
	clearedCurveClipIds: string[];
};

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
	const wanted = new Set(clipIds);
	const appliedClipIds: string[] = [];
	const skippedLockedClipIds: string[] = [];
	const clearedCurveClipIds: string[] = [];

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
		const hadCurve = hasSpeedCurve(clip);
		const updated = applyConstantSpeed(clip, speed);
		if (updated === clip) continue;
		if (hadCurve) clearedCurveClipIds.push(clipId);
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

	return { tracks: nextTracks, appliedClipIds, skippedLockedClipIds, clearedCurveClipIds };
}
