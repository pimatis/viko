// Pure planning for aligning, distributing and equalizing selected clips.
// Locked tracks are never modified. Align and equalize use every selected
// clip (including locked ones) to compute the target, while distribute blocks
// when a locked clip would need to move out of its slot. Any resulting overlap
// on a track blocks the whole action instead of clipping individual clips.

export type AlignableClip = {
	id: string;
	startTime: number;
	duration: number;
};

export type AlignableTrack = {
	id: string;
	locked: boolean;
	clips: AlignableClip[];
};

export type ClipAlignMode = 'start' | 'end';

export type ClipLayoutBlockReason =
	'no-selection' | 'too-few-clips' | 'overlap' | 'does-not-fit' | 'locked';

export type ClipLayoutResult<TTrack extends AlignableTrack> =
	| { ok: true; tracks: TTrack[]; changed: boolean; changedClipIds: string[] }
	| { ok: false; reason: ClipLayoutBlockReason };

type SelectedEntry<TTrack extends AlignableTrack> = {
	track: TTrack;
	clip: AlignableClip;
	trackIndex: number;
	clipIndex: number;
};

type ClipPatch = { startTime?: number; duration?: number };

const EPSILON = 1e-6;
const DEFAULT_FRAME_RATE = 30;

function sanitizeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : DEFAULT_FRAME_RATE;
}

function frameAt(time: number, frameRate: number): number {
	return Math.round(Math.max(0, time) * frameRate);
}

function snapToFrame(time: number, frameRate: number): number {
	return frameAt(time, frameRate) / frameRate;
}

function floorToFrame(time: number, frameRate: number): number {
	return Math.floor((Math.max(0, time) + EPSILON) * frameRate) / frameRate;
}

function ceilToFrame(time: number, frameRate: number): number {
	return Math.ceil((Math.max(0, time) - EPSILON) * frameRate) / frameRate;
}

function collectSelected<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	clipIds: string[]
): SelectedEntry<TTrack>[] {
	const requested = new Set(clipIds);
	const entries: SelectedEntry<TTrack>[] = [];
	tracks.forEach((track, trackIndex) => {
		track.clips.forEach((clip, clipIndex) => {
			if (requested.has(clip.id)) entries.push({ track, clip, trackIndex, clipIndex });
		});
	});
	return entries;
}

function selectionBlockReason<TTrack extends AlignableTrack>(
	entries: SelectedEntry<TTrack>[]
): ClipLayoutBlockReason | null {
	if (entries.length === 0) return 'no-selection';
	if (entries.length < 2) return 'too-few-clips';
	return null;
}

function applyPatches<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	patches: Map<string, ClipPatch>
): TTrack[] {
	return tracks.map((track) => {
		if (track.locked) return track;
		let changed = false;
		const clips = track.clips.map((clip) => {
			const patch = patches.get(clip.id);
			if (!patch) return clip;
			changed = true;
			return { ...clip, ...patch };
		});
		return changed ? { ...track, clips } : track;
	});
}

// A moved selected clip must not land on a clip on the same track that is not
// part of the selection. Selected clips may meet each other when aligned.
function changedClipOverlapsUnselected<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	selectedIds: Set<string>,
	patches: Map<string, ClipPatch>
): boolean {
	for (const track of tracks) {
		if (track.locked) continue;
		for (const clip of track.clips) {
			if (!patches.has(clip.id)) continue;
			const start = clip.startTime;
			const end = start + clip.duration;
			for (const other of track.clips) {
				if (selectedIds.has(other.id)) continue;
				const otherStart = other.startTime;
				const otherEnd = otherStart + other.duration;
				if (start < otherEnd - EPSILON && end > otherStart + EPSILON) return true;
			}
		}
	}
	return false;
}

function selectedIdSet<TTrack extends AlignableTrack>(
	entries: SelectedEntry<TTrack>[]
): Set<string> {
	return new Set(entries.map((entry) => entry.clip.id));
}

export function alignClips<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	clipIds: string[],
	mode: ClipAlignMode,
	frameRate = DEFAULT_FRAME_RATE
): ClipLayoutResult<TTrack> {
	const entries = collectSelected(tracks, clipIds);
	const blocked = selectionBlockReason(entries);
	if (blocked) return { ok: false, reason: blocked };

	const fps = sanitizeFrameRate(frameRate);
	let anchor = mode === 'start' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
	for (const { clip } of entries) {
		if (mode === 'start') anchor = Math.min(anchor, clip.startTime);
		else anchor = Math.max(anchor, clip.startTime + clip.duration);
	}

	const patches = new Map<string, ClipPatch>();
	const changedClipIds: string[] = [];
	for (const { track, clip } of entries) {
		if (track.locked) continue;
		const target =
			mode === 'start'
				? snapToFrame(anchor, fps)
				: snapToFrame(Math.max(0, anchor - clip.duration), fps);
		if (Math.abs(target - clip.startTime) <= EPSILON) continue;
		patches.set(clip.id, { startTime: target });
		changedClipIds.push(clip.id);
	}
	if (patches.size === 0) return { ok: true, tracks, changed: false, changedClipIds: [] };

	const nextTracks = applyPatches(tracks, patches);
	if (changedClipOverlapsUnselected(nextTracks, selectedIdSet(entries), patches)) {
		return { ok: false, reason: 'overlap' };
	}
	return { ok: true, tracks: nextTracks, changed: true, changedClipIds };
}

export function distributeClips<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	clipIds: string[],
	frameRate = DEFAULT_FRAME_RATE
): ClipLayoutResult<TTrack> {
	const entries = collectSelected(tracks, clipIds);
	const blocked = selectionBlockReason(entries);
	if (blocked) return { ok: false, reason: blocked };

	if (entries.length === 2) return { ok: true, tracks, changed: false, changedClipIds: [] };

	const fps = sanitizeFrameRate(frameRate);
	const sorted = [...entries].sort(
		(left, right) =>
			left.clip.startTime - right.clip.startTime ||
			left.trackIndex - right.trackIndex ||
			left.clipIndex - right.clipIndex
	);
	const first = sorted[0].clip;
	const last = sorted[sorted.length - 1].clip;
	let occupied = 0;
	for (let index = 0; index < sorted.length - 1; index += 1) {
		occupied += sorted[index].clip.duration;
	}
	const gap = (last.startTime - first.startTime - occupied) / (sorted.length - 1);
	if (gap < -EPSILON) return { ok: false, reason: 'does-not-fit' };

	// frame-snapped ideal start for every clip in sorted order
	const targets = new Map<string, number>();
	targets.set(first.id, first.startTime);
	let previousStart = first.startTime;
	let previousDuration = first.duration;
	let elapsed = 0;
	for (let index = 1; index < sorted.length - 1; index += 1) {
		const clip = sorted[index].clip;
		elapsed += previousDuration;
		const ideal = first.startTime + elapsed + index * Math.max(0, gap);
		let target = floorToFrame(ideal, fps);
		const minStart = ceilToFrame(previousStart + previousDuration, fps);
		if (target < minStart - EPSILON) target = minStart;
		if (target + clip.duration > last.startTime + EPSILON) {
			return { ok: false, reason: 'does-not-fit' };
		}
		targets.set(clip.id, target);
		previousStart = target;
		previousDuration = clip.duration;
	}
	targets.set(last.id, last.startTime);

	// a locked clip that would have to leave its slot blocks distribution
	for (const entry of sorted) {
		const target = targets.get(entry.clip.id);
		if (target === undefined || !entry.track.locked) continue;
		if (Math.abs(target - entry.clip.startTime) > EPSILON) {
			return { ok: false, reason: 'locked' };
		}
	}

	const patches = new Map<string, ClipPatch>();
	const changedClipIds: string[] = [];
	for (const entry of sorted) {
		if (entry.track.locked) continue;
		const target = targets.get(entry.clip.id);
		if (target === undefined) continue;
		if (Math.abs(target - entry.clip.startTime) <= EPSILON) continue;
		patches.set(entry.clip.id, { startTime: target });
		changedClipIds.push(entry.clip.id);
	}
	if (patches.size === 0) return { ok: true, tracks, changed: false, changedClipIds: [] };

	const nextTracks = applyPatches(tracks, patches);
	if (changedClipOverlapsUnselected(nextTracks, selectedIdSet(entries), patches)) {
		return { ok: false, reason: 'overlap' };
	}
	return { ok: true, tracks: nextTracks, changed: true, changedClipIds };
}

export function equalizeDurations<TTrack extends AlignableTrack>(
	tracks: TTrack[],
	clipIds: string[],
	frameRate = DEFAULT_FRAME_RATE
): ClipLayoutResult<TTrack> {
	const entries = collectSelected(tracks, clipIds);
	const blocked = selectionBlockReason(entries);
	if (blocked) return { ok: false, reason: blocked };

	const fps = sanitizeFrameRate(frameRate);
	const shortest = Math.min(...entries.map((entry) => entry.clip.duration));
	const targetDuration = Math.max(1 / fps, floorToFrame(shortest, fps));

	const patches = new Map<string, ClipPatch>();
	const changedClipIds: string[] = [];
	for (const { track, clip } of entries) {
		if (track.locked) continue;
		if (Math.abs(clip.duration - targetDuration) <= EPSILON) continue;
		patches.set(clip.id, { duration: targetDuration });
		changedClipIds.push(clip.id);
	}
	if (patches.size === 0) return { ok: true, tracks, changed: false, changedClipIds: [] };

	const nextTracks = applyPatches(tracks, patches);
	if (changedClipOverlapsUnselected(nextTracks, selectedIdSet(entries), patches)) {
		return { ok: false, reason: 'overlap' };
	}
	return { ok: true, tracks: nextTracks, changed: true, changedClipIds };
}
