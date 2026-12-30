import type { Clip, Track } from './timeline';

// Pure planning for "Split all at playhead": every unlocked track contributes
// the clips that straddle the frame-rounded playhead, regardless of track type
// or selection. The timeline applies the plan with splitClipAtTimes in one undo
// step, so source offsets, reverse/frozen rules and keyframes stay identical to
// a manual razor cut.

const MIN_PIECE_SECONDS = 1e-4;

export type SplitAllClipCut = {
	clipId: string;
	trackId: string;
	time: number;
};

export type SplitAllPlan = {
	time: number;
	splits: SplitAllClipCut[];
	clipCount: number;
	trackCount: number;
};

function roundAtFrameRate(time: number, frameRate: number): number {
	return Math.round(Math.max(0, time) * frameRate) / frameRate;
}

function clipCrossesTime(clip: Clip, time: number, frameRate: number): boolean {
	if (!Number.isFinite(clip.startTime) || !Number.isFinite(clip.duration)) return false;
	if (clip.duration <= 0) return false;
	const start = roundAtFrameRate(clip.startTime, frameRate);
	const end = roundAtFrameRate(clip.startTime + clip.duration, frameRate);
	return time > start + MIN_PIECE_SECONDS && time < end - MIN_PIECE_SECONDS;
}

export function planSplitAllAtPlayhead(
	tracks: readonly Track[],
	playheadTime: number,
	frameRate = 30
): SplitAllPlan {
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
	if (!Number.isFinite(playheadTime)) {
		return { time: 0, splits: [], clipCount: 0, trackCount: 0 };
	}
	const time = roundAtFrameRate(playheadTime, fps);
	const splits: SplitAllClipCut[] = [];
	const splitTrackIds = new Set<string>();

	for (const track of tracks) {
		if (track.locked) continue;
		for (const clip of track.clips) {
			if (!clipCrossesTime(clip, time, fps)) continue;
			splits.push({ clipId: clip.id, trackId: track.id, time });
			splitTrackIds.add(track.id);
		}
	}

	return {
		time,
		splits,
		clipCount: splits.length,
		trackCount: splitTrackIds.size
	};
}
