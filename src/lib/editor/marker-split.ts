// pure planning for "split at markers": works out which unlocked clips cross
// marker times and how many cut points each one gets. The timeline applies the
// plan with splitClipAtTimes in one undo step.
import type { Marker, Track } from './timeline';

export type MarkerSplit = {
	clipId: string;
	times: number[];
};

export type MarkerSplitPlan = {
	splits: MarkerSplit[];
	clipCount: number;
	pointCount: number;
};

const MIN_PIECE_SECONDS = 1e-4;

function roundAtFrameRate(time: number, frameRate: number): number {
	return Math.round(Math.max(0, time) * frameRate) / frameRate;
}

// selectedClipIds non-empty limits the split to that selection (locked clips
// still skipped); otherwise every unlocked video/audio clip is considered.
export function planMarkerSplits(
	tracks: Track[],
	markers: Marker[],
	selectedClipIds: string[] = [],
	frameRate = 30
): MarkerSplitPlan {
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
	const markerTimes = [
		...new Set(
			markers
				.map((marker) => marker.time)
				.filter((time) => Number.isFinite(time) && time >= 0)
				.map((time) => roundAtFrameRate(time, fps))
		)
	].sort((left, right) => left - right);
	if (markerTimes.length === 0) return { splits: [], clipCount: 0, pointCount: 0 };

	const selected = new Set(selectedClipIds);
	const scopedToSelection = selected.size > 0;
	const splits: MarkerSplit[] = [];
	let pointCount = 0;

	for (const track of tracks) {
		if (track.locked) continue;
		if (!scopedToSelection && track.type !== 'video' && track.type !== 'audio') continue;
		for (const clip of track.clips) {
			if (scopedToSelection && !selected.has(clip.id)) continue;
			const clipStart = roundAtFrameRate(clip.startTime, fps);
			const clipEnd = roundAtFrameRate(clip.startTime + clip.duration, fps);
			if (clipEnd - clipStart <= MIN_PIECE_SECONDS) continue;
			const times = markerTimes.filter(
				(time) => time > clipStart + MIN_PIECE_SECONDS && time < clipEnd - MIN_PIECE_SECONDS
			);
			if (times.length === 0) continue;
			splits.push({ clipId: clip.id, times });
			pointCount += times.length;
		}
	}

	return { splits, clipCount: splits.length, pointCount };
}
