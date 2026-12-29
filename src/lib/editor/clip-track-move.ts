import { isVisualTrackType, type TrackVisibilityType } from './track-visibility';

// Pure planning for moving the selected clips to the adjacent track above or
// below. The whole selection (expanded with linked and grouped partners) either
// moves together or is blocked completely, so relative layout stays intact.

export type TrackMoveClip = {
	id: string;
	startTime: number;
	duration: number;
	sourceInstanceId?: string;
	groupId?: string;
};

export type TrackMoveTrack = {
	id: string;
	type: TrackVisibilityType;
	locked: boolean;
	clips: TrackMoveClip[];
};

export type ClipTrackMoveDirection = -1 | 1;

export type ClipTrackMoveBlockReason =
	| 'no-selection'
	| 'no-track-above'
	| 'no-track-below'
	| 'source-locked'
	| 'target-locked'
	| 'target-incompatible'
	| 'target-overlap';

export type ClipTrackMove = {
	clipId: string;
	fromTrackId: string;
	toTrackId: string;
	startTime: number;
};

export type ClipTrackMovePlan =
	{ ok: true; moves: ClipTrackMove[] } | { ok: false; reason: ClipTrackMoveBlockReason };

const OVERLAP_EPSILON = 1e-6;

function expandMoveSelection<TTrack extends TrackMoveTrack>(
	tracks: TTrack[],
	clipIds: string[]
): Set<string> {
	const requested = new Set(clipIds);
	const clipLocations = new Map<string, { clip: TrackMoveClip; trackIndex: number }>();
	tracks.forEach((track, trackIndex) => {
		for (const clip of track.clips) clipLocations.set(clip.id, { clip, trackIndex });
	});

	const selected = new Set<string>();
	for (const clipId of requested) {
		if (clipLocations.has(clipId)) selected.add(clipId);
	}

	// linked A/V partners on another track move with the clip
	for (const clipId of [...selected]) {
		const location = clipLocations.get(clipId);
		if (!location?.clip.sourceInstanceId) continue;
		tracks.forEach((track, trackIndex) => {
			if (trackIndex === location.trackIndex) return;
			for (const candidate of track.clips) {
				if (candidate.sourceInstanceId === location.clip.sourceInstanceId) {
					selected.add(candidate.id);
				}
			}
		});
	}

	// every clip in a selected clip's group moves with it
	const groupIds = new Set<string>();
	for (const clipId of selected) {
		const groupId = clipLocations.get(clipId)?.clip.groupId;
		if (groupId) groupIds.add(groupId);
	}
	if (groupIds.size > 0) {
		for (const track of tracks) {
			for (const clip of track.clips) {
				if (clip.groupId && groupIds.has(clip.groupId)) selected.add(clip.id);
			}
		}
	}

	return selected;
}

export function planClipTrackMove<TTrack extends TrackMoveTrack>(
	tracks: TTrack[],
	clipIds: string[],
	direction: ClipTrackMoveDirection
): ClipTrackMovePlan {
	if (clipIds.length === 0) return { ok: false, reason: 'no-selection' };
	const selectedIds = expandMoveSelection(tracks, clipIds);
	if (selectedIds.size === 0) return { ok: false, reason: 'no-selection' };

	const clipById = new Map<string, TrackMoveClip>();
	for (const track of tracks) {
		for (const clip of track.clips) clipById.set(clip.id, clip);
	}

	const moves: ClipTrackMove[] = [];
	const noTargetReason = direction < 0 ? 'no-track-above' : 'no-track-below';

	for (let trackIndex = 0; trackIndex < tracks.length; trackIndex += 1) {
		const sourceTrack = tracks[trackIndex];
		for (const clip of sourceTrack.clips) {
			if (!selectedIds.has(clip.id)) continue;
			if (sourceTrack.locked) return { ok: false, reason: 'source-locked' };
			const targetTrack = tracks[trackIndex + direction];
			if (!targetTrack) return { ok: false, reason: noTargetReason };
			if (targetTrack.locked) return { ok: false, reason: 'target-locked' };
			const sourceIsAudio = sourceTrack.type === 'audio';
			const targetIsAudio = !isVisualTrackType(targetTrack.type);
			if (sourceIsAudio !== targetIsAudio) {
				return { ok: false, reason: 'target-incompatible' };
			}
			moves.push({
				clipId: clip.id,
				fromTrackId: sourceTrack.id,
				toTrackId: targetTrack.id,
				startTime: clip.startTime
			});
		}
	}

	const movingIds = new Set(moves.map((move) => move.clipId));
	const movesByTarget = new Map<string, ClipTrackMove[]>();
	for (const move of moves) {
		const incoming = movesByTarget.get(move.toTrackId) ?? [];
		incoming.push(move);
		movesByTarget.set(move.toTrackId, incoming);
	}

	for (const track of tracks) {
		const incoming = movesByTarget.get(track.id);
		if (!incoming) continue;
		const occupied = track.clips
			.filter((clip) => !movingIds.has(clip.id))
			.map((clip) => ({ start: clip.startTime, end: clip.startTime + clip.duration }));
		for (const move of incoming) {
			const clip = clipById.get(move.clipId);
			if (!clip) return { ok: false, reason: 'target-overlap' };
			const start = move.startTime;
			const end = start + clip.duration;
			const overlaps = occupied.some(
				(interval) =>
					start < interval.end - OVERLAP_EPSILON && end > interval.start + OVERLAP_EPSILON
			);
			if (overlaps) return { ok: false, reason: 'target-overlap' };
			occupied.push({ start, end });
		}
	}

	return { ok: true, moves };
}
