// Pure planning for joining adjacent clips cut from the same media asset.
// Clips must sit on one unlocked track, touch edge to edge, share the same
// asset, constant speed, direction (reversed/frozen) and style/transform, and
// have a continuous source range. The first clip's properties are kept while
// its duration grows to cover every joined piece.

export type JoinableClip = {
	id: string;
	name?: string;
	startTime: number;
	duration: number;
	assetId?: string;
	sourceStart?: number;
	speed?: number;
	reversed?: boolean;
	frozen?: boolean;
	keyframes?: readonly { property?: string }[];
	visualTransform?: unknown;
	visualStyle?: unknown;
	effects?: unknown;
	colorLabel?: unknown;
	opacity?: number;
	colorAdjust?: unknown;
	colorGrade?: unknown;
	chromaKey?: unknown;
	mask?: unknown;
	backgroundRemoval?: unknown;
	framingMode?: string;
	framingZoom?: number;
	framingX?: number;
	framingY?: number;
	autoReframe?: unknown;
	textStyle?: unknown;
	textAnimation?: unknown;
	shapeStyle?: unknown;
	sticker?: string;
	stickerColor?: string;
	caption?: boolean;
	volume?: number;
	audioMuted?: boolean;
	audioFadeIn?: number;
	audioFadeOut?: number;
	audioEnhance?: unknown;
	duckSource?: boolean;
	duckAmountDb?: number;
};

export type JoinableTrack<TClip extends JoinableClip = JoinableClip> = {
	id: string;
	locked: boolean;
	clips: TClip[];
};

export type JoinClipsBlockReason =
	| 'no-selection'
	| 'too-few-clips'
	| 'different-tracks'
	| 'locked'
	| 'different-asset'
	| 'gap'
	| 'source-discontinuity'
	| 'speed-mismatch'
	| 'speed-curve'
	| 'direction-mismatch'
	| 'style-mismatch';

export type JoinAdjacentClipsResult<
	TClip extends JoinableClip = JoinableClip,
	TTrack extends JoinableTrack<TClip> = JoinableTrack<TClip>
> =
	| { ok: true; tracks: TTrack[]; clip: TClip; removedClipIds: string[] }
	| { ok: false; reason: JoinClipsBlockReason };

const EPSILON = 1e-4;

function speedOf(clip: JoinableClip): number {
	return clip.speed ?? 1;
}

function sourceOffset(clip: JoinableClip, clipTime: number): number {
	const time = Math.min(clip.duration, Math.max(0, clipTime));
	return time * speedOf(clip);
}

function sourceTimeAt(clip: JoinableClip, clipTime: number): number {
	const sourceStart = clip.sourceStart ?? 0;
	if (clip.frozen === true) return sourceStart;
	const offset = sourceOffset(clip, clipTime);
	if (clip.reversed === true) {
		return sourceStart + sourceOffset(clip, clip.duration) - offset;
	}
	return sourceStart + offset;
}

function hasSpeedCurve(clip: JoinableClip): boolean {
	return (clip.keyframes ?? []).some((keyframe) => keyframe.property === 'speed');
}

function valuesEqual(left: unknown, right: unknown): boolean {
	if (left === right) return true;
	if (Array.isArray(left) || Array.isArray(right)) {
		if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
			return false;
		}
		return left.every((item, index) => valuesEqual(item, right[index]));
	}
	if (left && right && typeof left === 'object' && typeof right === 'object') {
		const leftRecord = left as Record<string, unknown>;
		const rightRecord = right as Record<string, unknown>;
		const leftKeys = Object.keys(leftRecord).filter((key) => leftRecord[key] !== undefined);
		const rightKeys = Object.keys(rightRecord).filter((key) => rightRecord[key] !== undefined);
		if (leftKeys.length !== rightKeys.length) return false;
		return leftKeys.every((key) => valuesEqual(leftRecord[key], rightRecord[key]));
	}
	return false;
}

function styleSnapshot(clip: JoinableClip): Record<string, unknown> {
	return {
		visualTransform: clip.visualTransform,
		visualStyle: clip.visualStyle,
		effects: clip.effects,
		colorLabel: clip.colorLabel,
		opacity: clip.opacity,
		colorAdjust: clip.colorAdjust,
		colorGrade: clip.colorGrade,
		chromaKey: clip.chromaKey,
		mask: clip.mask,
		backgroundRemoval: clip.backgroundRemoval,
		framingMode: clip.framingMode,
		framingZoom: clip.framingZoom,
		framingX: clip.framingX,
		framingY: clip.framingY,
		autoReframe: clip.autoReframe,
		textStyle: clip.textStyle,
		textAnimation: clip.textAnimation,
		shapeStyle: clip.shapeStyle,
		sticker: clip.sticker,
		stickerColor: clip.stickerColor,
		caption: clip.caption,
		volume: clip.volume,
		audioMuted: clip.audioMuted,
		audioFadeIn: clip.audioFadeIn,
		audioFadeOut: clip.audioFadeOut,
		audioEnhance: clip.audioEnhance,
		duckSource: clip.duckSource,
		duckAmountDb: clip.duckAmountDb
	};
}

function pairBlockReason(
	previous: JoinableClip,
	next: JoinableClip
): JoinClipsBlockReason | null {
	if (!previous.assetId || previous.assetId !== next.assetId) return 'different-asset';
	const previousEnd = previous.startTime + previous.duration;
	if (Math.abs(next.startTime - previousEnd) > EPSILON) return 'gap';
	if ((previous.reversed === true) !== (next.reversed === true)) return 'direction-mismatch';
	if ((previous.frozen === true) !== (next.frozen === true)) return 'direction-mismatch';
	if (Math.abs(speedOf(previous) - speedOf(next)) > 1e-6) return 'speed-mismatch';
	if (hasSpeedCurve(previous) || hasSpeedCurve(next)) return 'speed-curve';
	const previousSourceEnd = sourceTimeAt(previous, previous.duration);
	const nextSourceStart = sourceTimeAt(next, 0);
	if (Math.abs(previousSourceEnd - nextSourceStart) > EPSILON) return 'source-discontinuity';
	if (!valuesEqual(styleSnapshot(previous), styleSnapshot(next))) return 'style-mismatch';
	return null;
}

export function joinAdjacentClips<
	TClip extends JoinableClip,
	TTrack extends JoinableTrack<TClip>
>(tracks: TTrack[], clipIds: string[]): JoinAdjacentClipsResult<TClip, TTrack> {
	if (clipIds.length === 0) return { ok: false, reason: 'no-selection' };
	const wanted = new Set(clipIds);
	const entries: { track: TTrack; clip: TClip; order: number }[] = [];
	let order = 0;
	for (const track of tracks) {
		for (const clip of track.clips) {
			if (wanted.has(clip.id)) entries.push({ track, clip, order });
			order += 1;
		}
	}
	if (entries.length < 2) return { ok: false, reason: 'too-few-clips' };

	const track = entries[0].track;
	if (entries.some((entry) => entry.track.id !== track.id)) {
		return { ok: false, reason: 'different-tracks' };
	}
	if (track.locked) return { ok: false, reason: 'locked' };

	entries.sort((left, right) => left.clip.startTime - right.clip.startTime || left.order - right.order);
	for (let index = 1; index < entries.length; index += 1) {
		const reason = pairBlockReason(entries[index - 1].clip, entries[index].clip);
		if (reason) return { ok: false, reason };
	}

	const first = entries[0].clip;
	const last = entries[entries.length - 1].clip;
	const totalDuration = entries.reduce((sum, entry) => sum + entry.clip.duration, 0);
	const joined: TClip = {
		...first,
		duration: totalDuration,
		// reversed playback stores the lowest reached source time, which lives on
		// the last piece; forward playback keeps the first piece's source start
		sourceStart:
			first.frozen === true || first.reversed !== true ? first.sourceStart : last.sourceStart
	};
	const selectedIds = new Set(entries.map((entry) => entry.clip.id));
	const nextTrack: TTrack = {
		...track,
		clips: track.clips.flatMap((clip) => {
			if (clip.id === first.id) return [joined];
			if (selectedIds.has(clip.id)) return [];
			return [clip];
		})
	};
	const nextTracks = tracks.map((candidate) => (candidate.id === track.id ? nextTrack : candidate));
	return {
		ok: true,
		tracks: nextTracks,
		clip: joined,
		removedClipIds: entries.filter((entry) => entry.clip.id !== first.id).map((entry) => entry.clip.id)
	};
}

export function canJoinClips(tracks: JoinableTrack[], clipIds: string[]): boolean {
	return joinAdjacentClips(tracks, clipIds).ok;
}
