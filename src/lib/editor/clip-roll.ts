import {
	FRAME_RATE,
	getClipSourceLimitDuration,
	getClipSourceOffset,
	getClipSourceTime,
	roundToFrame,
	trimClipKeyframesEnd,
	trimClipKeyframesStart,
	type Clip,
	type Track
} from './timeline';

// Pure planning for the roll-cut buttons and palette commands. A roll moves the
// shared boundary of two touching clips on the same track: the left clip grows
// or shrinks while the right clip compensates, so their combined duration stays
// constant. Source limits, the one-frame minimum duration and locked tracks are
// enforced before the frame-rounded boundary moves.

export type ClipRollDirection = 'backward' | 'forward';
export type ClipRollStep = 'frame' | 'second';

export type ClipRollResult = {
	tracks: Track[];
	changed: boolean;
	changedClipIds: string[];
};

export type ClipRollTarget = {
	trackId: string;
	leftClipId: string;
	rightClipId: string;
	boundary: number;
	minBoundary: number;
	maxBoundary: number;
	locked: boolean;
};

const EPSILON = 1e-6;

function getLeftMaxDuration(left: Clip): number {
	if (left.frozen === true) return Number.POSITIVE_INFINITY;
	if (
		!left.assetId ||
		typeof left.sourceDuration !== 'number' ||
		!Number.isFinite(left.sourceDuration)
	) {
		return Number.POSITIVE_INFINITY;
	}
	const maxSourceWindow = Math.max(0, left.sourceDuration - (left.sourceStart ?? 0));
	return Math.max(left.duration, getClipSourceLimitDuration(left, maxSourceWindow));
}

function getRightMaxDuration(right: Clip): number {
	if (right.frozen === true || !right.assetId) return right.duration;
	if (right.reversed === true) {
		if (typeof right.sourceDuration !== 'number' || !Number.isFinite(right.sourceDuration)) {
			return Number.POSITIVE_INFINITY;
		}
		const maxSourceWindow = Math.max(0, right.sourceDuration - (right.sourceStart ?? 0));
		return Math.max(right.duration, getClipSourceLimitDuration(right, maxSourceWindow));
	}
	const sourceStart = right.sourceStart ?? 0;
	if (sourceStart <= 0) return right.duration;
	const windowSource = getClipSourceOffset(right, right.duration);
	return Math.max(right.duration, getClipSourceLimitDuration(right, windowSource + sourceStart));
}

// Resolves the cut next to a clip: the outgoing cut with its right neighbor is
// preferred, then the incoming cut with its left neighbor.
export function getClipRollTarget(tracks: Track[], clipId: string): ClipRollTarget | null {
	const track = tracks.find((candidate) => candidate.clips.some((clip) => clip.id === clipId));
	const clip = track?.clips.find((candidate) => candidate.id === clipId);
	if (!track || !clip) return null;
	const sorted = [...track.clips].sort(
		(left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id)
	);
	const index = sorted.findIndex((candidate) => candidate.id === clipId);
	const clipEnd = clip.startTime + clip.duration;
	let left: Clip | undefined;
	let right: Clip | undefined;
	const next = sorted[index + 1];
	if (next && Math.abs(next.startTime - clipEnd) <= EPSILON) {
		left = clip;
		right = next;
	} else {
		const previous = sorted[index - 1];
		if (previous && Math.abs(previous.startTime + previous.duration - clip.startTime) <= EPSILON) {
			left = previous;
			right = clip;
		}
	}
	if (!left || !right) return null;

	const boundary = left.startTime + left.duration;
	const rightEnd = right.startTime + right.duration;
	const minimumDuration = 1 / FRAME_RATE;
	const leftMaxDuration = getLeftMaxDuration(left);
	const rightMaxDuration = getRightMaxDuration(right);
	const minBoundary = Math.max(
		left.startTime + minimumDuration,
		Number.isFinite(rightMaxDuration) ? rightEnd - rightMaxDuration : Number.NEGATIVE_INFINITY
	);
	const maxBoundary = Math.min(
		rightEnd - minimumDuration,
		Number.isFinite(leftMaxDuration) ? left.startTime + leftMaxDuration : Number.POSITIVE_INFINITY
	);
	if (minBoundary > maxBoundary + EPSILON) return null;

	return {
		trackId: track.id,
		leftClipId: left.id,
		rightClipId: right.id,
		boundary,
		minBoundary,
		maxBoundary,
		locked: track.locked
	};
}

function applyRoll(tracks: Track[], target: ClipRollTarget, nextBoundary: number): Track[] {
	const track = tracks.find((candidate) => candidate.id === target.trackId);
	const left = track?.clips.find((candidate) => candidate.id === target.leftClipId);
	const right = track?.clips.find((candidate) => candidate.id === target.rightClipId);
	if (!track || !left || !right) return tracks;

	const totalDuration = left.duration + right.duration;
	const nextLeftDuration = roundToFrame(nextBoundary - left.startTime);
	// derive the right duration from the pair total so their sum stays exact
	// even when the outer clip edge is not frame aligned
	const nextRightDuration = totalDuration - nextLeftDuration;
	if (nextLeftDuration < 1 / FRAME_RATE - EPSILON) return tracks;
	if (nextRightDuration < 1 / FRAME_RATE - EPSILON) return tracks;
	const trimmed = nextBoundary - right.startTime;

	let changed = false;
	const nextTracks = tracks.map((candidate) => {
		if (candidate.id !== track.id) return candidate;
		return {
			...candidate,
			clips: candidate.clips.map((clip) => {
				if (clip.id === left.id) {
					changed = true;
					return {
						...clip,
						duration: nextLeftDuration,
						keyframes: trimClipKeyframesEnd(
							clip,
							nextLeftDuration,
							`${clip.id}-roll-end-${Math.round(nextLeftDuration * FRAME_RATE)}`
						),
						sourceStart:
							clip.frozen === true || clip.reversed !== true
								? clip.sourceStart
								: roundToFrame(getClipSourceTime(clip, nextLeftDuration))
					};
				}
				if (clip.id === right.id) {
					changed = true;
					return {
						...clip,
						startTime: nextBoundary,
						duration: nextRightDuration,
						keyframes: trimClipKeyframesStart(
							clip,
							trimmed,
							`${clip.id}-roll-start-${Math.round(trimmed * FRAME_RATE)}`
						),
						sourceStart:
							clip.assetId && clip.frozen !== true && clip.reversed !== true
								? roundToFrame(
										trimmed >= 0
											? (clip.sourceStart ?? 0) + getClipSourceOffset(clip, trimmed)
											: (clip.sourceStart ?? 0) - getClipSourceOffset(clip, -trimmed)
									)
								: clip.sourceStart
					};
				}
				return clip;
			})
		};
	});
	return changed ? nextTracks : tracks;
}

export function planClipRoll(
	tracks: Track[],
	clipIds: readonly string[],
	direction: ClipRollDirection,
	step: ClipRollStep
): ClipRollResult {
	if (clipIds.length === 0) return { tracks, changed: false, changedClipIds: [] };

	const stepSeconds = step === 'second' ? 1 : 1 / FRAME_RATE;
	const delta = direction === 'forward' ? stepSeconds : -stepSeconds;
	let nextTracks = tracks;
	let changed = false;
	const changedClipIds = new Set<string>();
	const rolledCuts = new Set<string>();

	for (const clipId of clipIds) {
		const target = getClipRollTarget(nextTracks, clipId);
		if (!target || target.locked) continue;
		const cutKey = `${target.trackId}:${target.leftClipId}:${target.rightClipId}`;
		if (rolledCuts.has(cutKey)) continue;
		rolledCuts.add(cutKey);
		const clamped = Math.min(
			target.maxBoundary,
			Math.max(target.minBoundary, target.boundary + delta)
		);
		const rounded = roundToFrame(clamped);
		const nextBoundary = Math.min(target.maxBoundary, Math.max(target.minBoundary, rounded));
		if (Math.abs(nextBoundary - target.boundary) <= EPSILON) continue;
		const updated = applyRoll(nextTracks, target, nextBoundary);
		if (updated === nextTracks) continue;
		nextTracks = updated;
		changed = true;
		changedClipIds.add(target.leftClipId);
		changedClipIds.add(target.rightClipId);
	}

	if (!changed) return { tracks, changed: false, changedClipIds: [] };
	return { tracks: nextTracks, changed: true, changedClipIds: [...changedClipIds] };
}
