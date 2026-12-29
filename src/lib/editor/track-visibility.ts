// Pure helpers for track visibility (hiding visual tracks). Kept free of
// Svelte/runtime imports so they can be exercised directly in unit tests.

export type TrackVisibilityType = 'video' | 'audio' | 'subtitle' | 'adjustment';

type VisibilityTrack = {
	id: string;
	type: TrackVisibilityType;
	hidden?: boolean;
};

/** Audio tracks are controlled by mute/solo; every other track carries visual clips. */
export function isVisualTrackType(type: TrackVisibilityType): boolean {
	return type !== 'audio';
}

export function isVisualTrack(track: Pick<VisibilityTrack, 'type'>): boolean {
	return isVisualTrackType(track.type);
}

/** Only visual tracks can be hidden; audio tracks ignore the flag. */
export function isTrackVisuallyHidden(
	track: Pick<VisibilityTrack, 'type' | 'hidden'>
): boolean {
	return isVisualTrack(track) && track.hidden === true;
}

/** Old projects without the field stay visible; only an explicit true hides. */
export function sanitizeTrackHidden(value: unknown): boolean {
	return value === true;
}

/** Flip hidden on one visual track; returns the original array when no-op. */
export function toggleTrackVisibility<T extends VisibilityTrack>(
	tracks: T[],
	trackId: string
): T[] {
	const index = tracks.findIndex((track) => track.id === trackId);
	if (index === -1) return tracks;
	const target = tracks[index];
	if (!target || !isVisualTrack(target)) return tracks;
	return tracks.map((track, trackIndex) =>
		trackIndex === index ? { ...track, hidden: !track.hidden } : track
	);
}
