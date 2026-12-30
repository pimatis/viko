// Pure planning for closing gaps between clips and inserting a gap after the
// playhead. Clips on locked tracks are never touched. When clipIds is empty the
// action applies to every unlocked track; otherwise only tracks that hold a
// selected clip are affected. All resulting starts and durations are snapped to
// project frame boundaries.

export type GapClip = {
	id: string;
	startTime: number;
	duration: number;
};

export type GapTrack<TClip extends GapClip = GapClip> = {
	id: string;
	locked: boolean;
	clips: TClip[];
};

export type CloseGapsResult<TTrack extends GapTrack = GapTrack> = {
	tracks: TTrack[];
	changed: boolean;
	gapsClosed: number;
	secondsSaved: number;
	changedClipIds: string[];
};

export type InsertGapBlockReason = 'invalid-duration';

export type InsertGapResult<TTrack extends GapTrack = GapTrack> =
	| {
			ok: true;
			tracks: TTrack[];
			changed: boolean;
			shiftedCount: number;
			duration: number;
			changedClipIds: string[];
	  }
	| { ok: false; reason: InsertGapBlockReason };

export const MIN_GAP_DURATION = 0.1;
export const MAX_GAP_DURATION = 10;
export const DEFAULT_GAP_DURATION = 1;

const DEFAULT_FRAME_RATE = 30;
const EPSILON = 1e-6;

function sanitizeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : DEFAULT_FRAME_RATE;
}

function snapToFrame(time: number, frameRate: number): number {
	return Math.round(Math.max(0, time) * frameRate) / frameRate;
}

// Reject zero, negative and non-finite durations. Positive input is clamped to
// the supported 0.1..10 second range.
export function sanitizeGapDuration(value: number): number | null {
	if (!Number.isFinite(value) || value <= 0) return null;
	return Math.min(MAX_GAP_DURATION, Math.max(MIN_GAP_DURATION, value));
}

function targetTrackIds<TTrack extends GapTrack>(tracks: TTrack[], clipIds: string[]): Set<string> {
	if (clipIds.length === 0) {
		return new Set(tracks.filter((track) => !track.locked).map((track) => track.id));
	}
	const selected = new Set(clipIds);
	return new Set(
		tracks
			.filter(
				(track) => !track.locked && track.clips.some((clip) => selected.has(clip.id))
			)
			.map((track) => track.id)
	);
}

export function closeClipGaps<TTrack extends GapTrack>(
	tracks: TTrack[],
	clipIds: string[] = [],
	frameRate = DEFAULT_FRAME_RATE
): CloseGapsResult<TTrack> {
	const fps = sanitizeFrameRate(frameRate);
	const targets = targetTrackIds(tracks, clipIds);
	let gapsClosed = 0;
	let secondsSaved = 0;
	const changedClipIds: string[] = [];

	const nextTracks = tracks.map((track) => {
		if (!targets.has(track.id)) return track;
		const ordered = track.clips
			.map((clip, index) => ({ clip, index }))
			.sort((left, right) => left.clip.startTime - right.clip.startTime || left.index - right.index)
			.map((entry) => entry.clip);
		if (ordered.length < 2) return track;

		const originalEnd = ordered.reduce(
			(max, clip) => Math.max(max, clip.startTime + clip.duration),
			0
		);
		let changed = false;
		const nextClips: TTrack['clips'] = [ordered[0]];
		let previousEnd = ordered[0].startTime + ordered[0].duration;
		for (let index = 1; index < ordered.length; index += 1) {
			const clip = ordered[index];
			const gap = clip.startTime - previousEnd;
			if (gap > EPSILON) {
				const target = snapToFrame(previousEnd, fps);
				const saved = clip.startTime - target;
				if (saved > EPSILON) {
					nextClips.push({ ...clip, startTime: target });
					gapsClosed += 1;
					changedClipIds.push(clip.id);
					changed = true;
					previousEnd = target + clip.duration;
					continue;
				}
			}
			nextClips.push(clip);
			previousEnd = Math.max(previousEnd, clip.startTime + clip.duration);
		}
		if (!changed) return track;
		const nextEnd = nextClips.reduce(
			(max, clip) => Math.max(max, clip.startTime + clip.duration),
			0
		);
		secondsSaved += Math.max(0, originalEnd - nextEnd);
		return { ...track, clips: nextClips };
	});

	if (gapsClosed === 0) {
		return { tracks, changed: false, gapsClosed: 0, secondsSaved: 0, changedClipIds: [] };
	}
	return { tracks: nextTracks, changed: true, gapsClosed, secondsSaved, changedClipIds };
}

export function insertGapAtPlayhead<TTrack extends GapTrack>(
	tracks: TTrack[],
	clipIds: string[],
	playhead: number,
	seconds: number,
	frameRate = DEFAULT_FRAME_RATE
): InsertGapResult<TTrack> {
	const sanitized = sanitizeGapDuration(seconds);
	if (sanitized === null) return { ok: false, reason: 'invalid-duration' };

	const fps = sanitizeFrameRate(frameRate);
	const duration = snapToFrame(sanitized, fps);
	if (duration <= 0) return { ok: false, reason: 'invalid-duration' };
	const at = Number.isFinite(playhead) ? Math.max(0, playhead) : 0;
	const targets = targetTrackIds(tracks, clipIds);
	const changedClipIds: string[] = [];

	const nextTracks = tracks.map((track) => {
		if (!targets.has(track.id)) return track;
		let changed = false;
		const clips = track.clips.map((clip) => {
			if (clip.startTime < at - EPSILON) return clip;
			changed = true;
			changedClipIds.push(clip.id);
			return { ...clip, startTime: snapToFrame(clip.startTime + duration, fps) };
		});
		if (!changed) return track;
		return { ...track, clips };
	});

	if (changedClipIds.length === 0) {
		return { ok: true, tracks, changed: false, shiftedCount: 0, duration, changedClipIds: [] };
	}
	return {
		ok: true,
		tracks: nextTracks,
		changed: true,
		shiftedCount: changedClipIds.length,
		duration,
		changedClipIds
	};
}
