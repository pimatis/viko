import {
	FRAME_RATE,
	getClipSourceTime,
	roundToFrame,
	trimClipKeyframesEnd,
	trimClipKeyframesStart,
	type Clip,
	type Track
} from './timeline';

// Pure planning for the Q / W ripple trim shortcuts. Q trims the incoming edge
// (the clip's start) to the playhead; W trims the outgoing edge (the clip's
// end). Both pull the following clips on the same track left by the removed
// duration so no gap is left behind. When clips are selected the command only
// touches selected clips under the playhead; without a selection it works on
// the clip under the playhead on every unlocked track. Locked tracks, the
// one-frame minimum duration and source windows stay intact.

export type ClipRippleTrimSide = 'previous' | 'next';

export type ClipRippleTrimResult = {
	tracks: Track[];
	changed: boolean;
	changedClipIds: string[];
};

const EPSILON = 1e-6;

function clipContainsTime(clip: Clip, time: number): boolean {
	return time > clip.startTime + EPSILON && time < clip.startTime + clip.duration - EPSILON;
}

function findTargetClip(track: Track, selectedIds: Set<string>, playhead: number): Clip | null {
	if (track.locked) return null;
	const candidates = track.clips
		.filter(
			(clip) =>
				(selectedIds.size === 0 || selectedIds.has(clip.id)) && clipContainsTime(clip, playhead)
		)
		.sort((left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id));
	return candidates.at(-1) ?? null;
}

function trimTrack(
	track: Track,
	selectedIds: Set<string>,
	playhead: number,
	side: ClipRippleTrimSide
): { track: Track; changedClipIds: string[] } | null {
	const target = findTargetClip(track, selectedIds, playhead);
	if (!target) return null;

	const minimumDuration = 1 / FRAME_RATE;
	const clipEnd = target.startTime + target.duration;
	const edge = roundToFrame(playhead);
	let removed: number;
	let nextClip: Clip;

	if (side === 'previous') {
		// keep at least one frame of the clip while trimming its head to the playhead
		const cut = Math.min(edge, roundToFrame(clipEnd - minimumDuration));
		if (cut <= target.startTime + EPSILON) return null;
		removed = cut - target.startTime;
		const nextDuration = roundToFrame(clipEnd - cut);
		if (removed <= EPSILON || nextDuration < minimumDuration - EPSILON) return null;
		nextClip = {
			...target,
			duration: nextDuration,
			keyframes: trimClipKeyframesStart(
				target,
				removed,
				`${target.id}-ripple-start-${Math.round(removed * FRAME_RATE)}`
			),
			sourceStart:
				target.frozen === true || target.reversed === true
					? target.sourceStart
					: roundToFrame(getClipSourceTime(target, removed))
		};
	} else {
		const minimumCut = target.startTime + minimumDuration;
		const cut = Math.max(edge, minimumCut);
		if (cut <= target.startTime + EPSILON || cut >= clipEnd - EPSILON) return null;
		removed = clipEnd - cut;
		const nextDuration = roundToFrame(cut - target.startTime);
		if (removed <= EPSILON || nextDuration < minimumDuration - EPSILON) return null;
		nextClip = {
			...target,
			duration: nextDuration,
			keyframes: trimClipKeyframesEnd(
				target,
				nextDuration,
				`${target.id}-ripple-end-${Math.round(nextDuration * FRAME_RATE)}`
			),
			sourceStart:
				target.frozen === true
					? target.sourceStart
					: target.reversed === true
						? roundToFrame(getClipSourceTime(target, nextDuration))
						: target.sourceStart
		};
	}

	const changedClipIds = new Set<string>([target.id]);
	const clips = track.clips.map((clip) => {
		if (clip.id === target.id) return nextClip;
		if (clip.startTime < clipEnd - EPSILON) return clip;
		const nextStart = roundToFrame(Math.max(0, clip.startTime - removed));
		if (Math.abs(nextStart - clip.startTime) <= EPSILON) return clip;
		changedClipIds.add(clip.id);
		return { ...clip, startTime: nextStart };
	});
	return { track: { ...track, clips }, changedClipIds: [...changedClipIds] };
}

export function planClipRippleTrim(
	tracks: Track[],
	clipIds: readonly string[],
	playhead: number,
	side: ClipRippleTrimSide
): ClipRippleTrimResult {
	if (!Number.isFinite(playhead)) return { tracks, changed: false, changedClipIds: [] };

	const selectedIds = new Set(clipIds);
	const changedClipIds = new Set<string>();
	const nextTracks = tracks.map((track) => {
		const result = trimTrack(track, selectedIds, playhead, side);
		if (!result) return track;
		for (const clipId of result.changedClipIds) changedClipIds.add(clipId);
		return result.track;
	});

	if (changedClipIds.size === 0) return { tracks, changed: false, changedClipIds: [] };
	return { tracks: nextTracks, changed: true, changedClipIds: [...changedClipIds] };
}
