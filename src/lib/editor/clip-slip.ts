import { FRAME_RATE, getClipSourceOffset, roundToFrame, type Clip, type Track } from './timeline';

// Pure planning for the slip-source buttons and palette commands. A slip shifts
// only the clip's source window: startTime, duration and every other clip keep
// their place. The window stays inside [0, sourceDuration - sourceWindow],
// locked tracks are skipped, and the frame step follows the project frame rate.

export type ClipSlipDirection = 'backward' | 'forward';
export type ClipSlipStep = 'frame' | 'second';

export type ClipSlipResult = {
	tracks: Track[];
	changed: boolean;
	changedClipIds: string[];
};

export type ClipSlipLimits = {
	minSourceStart: number;
	maxSourceStart: number;
	sourceWindow: number;
};

const EPSILON = 1e-6;

// source seconds the clip consumes; frozen clips hold one frame
export function getClipSourceWindowSize(clip: Clip): number {
	if (clip.frozen === true) return 1 / FRAME_RATE;
	return getClipSourceOffset(clip, clip.duration);
}

export function getClipSlipLimits(clip: Clip): ClipSlipLimits {
	const sourceWindow = getClipSourceWindowSize(clip);
	const sourceDuration = clip.sourceDuration;
	const maxSourceStart =
		typeof sourceDuration === 'number' && Number.isFinite(sourceDuration)
			? Math.max(0, sourceDuration - sourceWindow)
			: Number.POSITIVE_INFINITY;
	return { minSourceStart: 0, maxSourceStart, sourceWindow };
}

export function planClipSlip(
	tracks: Track[],
	clipIds: readonly string[],
	direction: ClipSlipDirection,
	step: ClipSlipStep
): ClipSlipResult {
	const selected = new Set(clipIds);
	if (selected.size === 0) return { tracks, changed: false, changedClipIds: [] };

	const stepSeconds = step === 'second' ? 1 : 1 / FRAME_RATE;
	const delta = direction === 'forward' ? stepSeconds : -stepSeconds;
	let nextTracks = tracks;
	const changedClipIds: string[] = [];

	for (const track of tracks) {
		if (track.locked) continue;
		let trackChanged = false;
		const nextClips = track.clips.map((clip) => {
			if (!selected.has(clip.id) || !clip.assetId) return clip;
			const limits = getClipSlipLimits(clip);
			if (
				Number.isFinite(limits.maxSourceStart) &&
				limits.sourceWindow > (clip.sourceDuration ?? 0) + EPSILON
			) {
				return clip;
			}
			const currentStart = clip.sourceStart ?? 0;
			const clamped = Math.min(
				limits.maxSourceStart,
				Math.max(limits.minSourceStart, currentStart + delta)
			);
			const rounded = roundToFrame(clamped);
			const nextSourceStart = Math.min(
				limits.maxSourceStart,
				Math.max(limits.minSourceStart, rounded)
			);
			if (!Number.isFinite(nextSourceStart) || nextSourceStart === currentStart) return clip;
			trackChanged = true;
			changedClipIds.push(clip.id);
			return { ...clip, sourceStart: nextSourceStart };
		});
		if (trackChanged) {
			nextTracks = nextTracks.map((candidate) =>
				candidate.id === track.id ? { ...candidate, clips: nextClips } : candidate
			);
		}
	}

	if (changedClipIds.length === 0) return { tracks, changed: false, changedClipIds: [] };
	return { tracks: nextTracks, changed: true, changedClipIds };
}
