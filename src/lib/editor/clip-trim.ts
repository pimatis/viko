import { FRAME_RATE, resizeClip, roundToFrame, type Track } from './timeline';

// Pure planning for keyboard clip trimming. Each press moves the selected
// clips' start or end edge inward (shortens) or outward (extends) by one frame,
// or one second with Shift. Source limits, speed curves, keyframes, locked
// tracks, frame rounding and the one-frame minimum all come from resizeClip;
// this layer only adds same-track neighbor limits so clips may open gaps but
// never enter a neighbor's interior.

export type ClipTrimEdge = 'start' | 'end';
export type ClipTrimDirection = 'inward' | 'outward';

export type ClipTrimResult = {
	tracks: Track[];
	changed: boolean;
	changedClipIds: string[];
};

const EPSILON = 1e-6;

function ceilToFrame(time: number): number {
	return Math.ceil(time * FRAME_RATE - EPSILON) / FRAME_RATE;
}

function floorToFrame(time: number): number {
	return Math.floor(time * FRAME_RATE + EPSILON) / FRAME_RATE;
}

function neighborClampedEdge(
	track: Track,
	clipId: string,
	clipStart: number,
	clipEnd: number,
	edge: ClipTrimEdge,
	edgeTime: number
): number {
	if (edge === 'start') {
		let previousEnd: number | null = null;
		for (const other of track.clips) {
			if (other.id === clipId) continue;
			const otherEnd = other.startTime + other.duration;
			if (otherEnd <= clipStart + EPSILON && (previousEnd === null || otherEnd > previousEnd)) {
				previousEnd = otherEnd;
			}
		}
		if (previousEnd !== null && edgeTime < previousEnd - EPSILON) {
			return ceilToFrame(previousEnd);
		}
		return edgeTime;
	}

	let nextStart: number | null = null;
	for (const other of track.clips) {
		if (other.id === clipId) continue;
		if (
			other.startTime >= clipEnd - EPSILON &&
			(nextStart === null || other.startTime < nextStart)
		) {
			nextStart = other.startTime;
		}
	}
	if (nextStart !== null && edgeTime > nextStart + EPSILON) {
		return floorToFrame(nextStart);
	}
	return edgeTime;
}

export function planClipTrim(
	tracks: Track[],
	clipIds: readonly string[],
	edge: ClipTrimEdge,
	direction: ClipTrimDirection,
	bySecond: boolean,
	timelineDuration: number
): ClipTrimResult {
	const selected = new Set(clipIds);
	if (selected.size === 0) return { tracks, changed: false, changedClipIds: [] };

	const step = bySecond ? 1 : 1 / FRAME_RATE;
	const directionSign =
		edge === 'start' ? (direction === 'inward' ? 1 : -1) : direction === 'inward' ? -1 : 1;

	let nextTracks = tracks;
	const changedClipIds: string[] = [];

	for (const track of tracks) {
		if (track.locked) continue;
		for (const clip of track.clips) {
			if (!selected.has(clip.id)) continue;
			const clipEnd = clip.startTime + clip.duration;
			const currentEdge = edge === 'start' ? clip.startTime : clipEnd;
			let edgeTime = roundToFrame(currentEdge + directionSign * step);
			if (direction === 'outward') {
				edgeTime = neighborClampedEdge(track, clip.id, clip.startTime, clipEnd, edge, edgeTime);
			}
			const resized = resizeClip(nextTracks, clip.id, edge, edgeTime, timelineDuration);
			if (resized !== nextTracks) {
				nextTracks = resized;
				changedClipIds.push(clip.id);
			}
		}
	}

	if (changedClipIds.length === 0) return { tracks, changed: false, changedClipIds: [] };
	return { tracks: nextTracks, changed: true, changedClipIds };
}
