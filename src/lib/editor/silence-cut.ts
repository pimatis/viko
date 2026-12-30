import { cutClipRange, roundToFrame, type Track } from './timeline';
import type { SilenceRange } from './silence';

// Pure planning for "remove silences": cut the padded silent ranges out of one
// selected clip and ripple that clip's track so the remaining pieces sit flush
// against each other. Other tracks keep their layout.

export type SilenceCutPlan = {
	tracks: Track[];
	changed: boolean;
	/** ranges that actually removed at least one frame */
	removedRanges: number;
	/** timeline seconds removed from the selected clip */
	removedDuration: number;
	/** ids of the pieces left from the selected clip, in timeline order */
	remainingClipIds: string[];
	trackId: string | null;
};

const EPSILON = 1e-4;

export function planSilenceCut(
	tracks: Track[],
	clipId: string,
	cutRanges: SilenceRange[],
	createId: (prefix: string) => string
): SilenceCutPlan {
	const initialTrack = tracks.find((track) => track.clips.some((clip) => clip.id === clipId));
	const initialClip = initialTrack?.clips.find((clip) => clip.id === clipId);
	const untouched: SilenceCutPlan = {
		tracks,
		changed: false,
		removedRanges: 0,
		removedDuration: 0,
		remainingClipIds: initialClip ? [clipId] : [],
		trackId: initialTrack?.id ?? null
	};
	if (!initialTrack || !initialClip || initialTrack.locked) return untouched;

	const ranges = cutRanges
		.filter(
			(range) =>
				Number.isFinite(range.start) &&
				Number.isFinite(range.end) &&
				range.end - range.start > EPSILON
		)
		.sort((left, right) => right.start - left.start);
	if (ranges.length === 0) return untouched;

	let nextTracks = tracks;
	// after a cut the original clip is replaced by fresh segment ids; only
	// pieces of the selected clip are eligible for the remaining cuts
	const ownedIds = new Set<string>([clipId]);
	let removedRanges = 0;
	let removedDuration = 0;

	for (const range of ranges) {
		const track = nextTracks.find((candidate) => candidate.id === initialTrack.id);
		if (!track) break;
		const piece = track.clips.find(
			(clip) =>
				ownedIds.has(clip.id) &&
				clip.startTime - EPSILON <= range.start &&
				clip.startTime + clip.duration + EPSILON >= range.end
		);
		if (!piece) continue;
		const existingIds = new Set(track.clips.map((clip) => clip.id));
		const result = cutClipRange(
			nextTracks,
			piece.id,
			range.start - piece.startTime,
			range.end - piece.startTime,
			createId
		);
		if (!result) continue;
		nextTracks = result.tracks;
		removedRanges += 1;
		removedDuration += result.removedDuration;
		const updatedTrack = nextTracks.find((candidate) => candidate.id === initialTrack.id);
		ownedIds.delete(piece.id);
		for (const clip of updatedTrack?.clips ?? []) {
			if (!existingIds.has(clip.id)) ownedIds.add(clip.id);
		}
	}

	if (nextTracks === tracks) return untouched;
	const updatedTrack = nextTracks.find((candidate) => candidate.id === initialTrack.id);
	const remainingClipIds = (updatedTrack?.clips ?? [])
		.filter((clip) => ownedIds.has(clip.id))
		.sort((left, right) => left.startTime - right.startTime)
		.map((clip) => clip.id);

	return {
		tracks: nextTracks,
		changed: true,
		removedRanges,
		removedDuration: roundToFrame(removedDuration),
		remainingClipIds,
		trackId: initialTrack.id
	};
}
