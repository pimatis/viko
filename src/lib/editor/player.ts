import type { MessageKey } from '$lib/i18n/en';
import type { MediaAsset } from './sidebar';
import type { Clip, Track, TrackType, VisualTransform } from './timeline';
import { FRAME_RATE, getClipSourceTime, getClipSpeedAt, orderTracksForRender } from './timeline';
import { isTrackVisuallyHidden } from './track-visibility';
import { MAX_PLAYBACK_SPEED, MIN_PLAYBACK_SPEED } from './speed-ramp';
import { getClipPairTransitionProgress, type TransitionRole } from '$lib/effects';

export type PlayerAspectRatio = { width: number; height: number };

export type PlayerAspectRatioPresetId = '16:9' | '9:16' | '1:1' | '4:3' | '4:5';
export type PlayerAspectRatioMode = PlayerAspectRatioPresetId | 'auto' | 'custom';

export const PLAYER_ASPECT_RATIOS: Record<PlayerAspectRatioPresetId, PlayerAspectRatio> = {
	'16:9': { width: 16, height: 9 },
	'9:16': { width: 9, height: 16 },
	'1:1': { width: 1, height: 1 },
	'4:3': { width: 4, height: 3 },
	'4:5': { width: 4, height: 5 }
};

export const PLAYER_ASPECT_RATIO_PRESETS = Object.keys(
	PLAYER_ASPECT_RATIOS
) as PlayerAspectRatioPresetId[];

export type SocialTemplateId = 'reels' | 'portrait' | 'square' | 'landscape';

export type SocialTemplate = {
	id: SocialTemplateId;
	name: MessageKey;
	platform: MessageKey;
	ratioLabel: PlayerAspectRatioPresetId;
	resolutionLabel: string;
	ratio: PlayerAspectRatio;
	description: MessageKey;
};

export const SOCIAL_TEMPLATES: SocialTemplate[] = [
	{
		id: 'reels',
		name: 'reelsShorts',
		platform: 'instagramTiktokYoutube',
		ratioLabel: '9:16',
		resolutionLabel: '1080×1920',
		ratio: { width: 9, height: 16 },
		description: 'verticalVideoForInstagramReelsTiktokAndYoutubeShorts'
	},
	{
		id: 'portrait',
		name: 'portrait',
		platform: 'instagramFacebookFeed',
		ratioLabel: '4:5',
		resolutionLabel: '1080×1350',
		ratio: { width: 4, height: 5 },
		description: 'tallFeedPostThatFillsMostOfAMobileScreen'
	},
	{
		id: 'square',
		name: 'square',
		platform: 'instagramFacebookFeed',
		ratioLabel: '1:1',
		resolutionLabel: '1080×1080',
		ratio: { width: 1, height: 1 },
		description: 'classicSquarePostForFeedsAndCarousels'
	},
	{
		id: 'landscape',
		name: 'landscape',
		platform: 'youtubeDesktop',
		ratioLabel: '16:9',
		resolutionLabel: '1920×1080',
		ratio: { width: 16, height: 9 },
		description: 'widescreenFormatForYoutubeAndDesktopPlayback'
	}
];

/** fit the template ratio inside a square thumbnail box, in px */
export function getTemplatePreviewSize(
	template: SocialTemplate,
	maxSide = 30
): { width: number; height: number } {
	const ratio = template.ratio.width / template.ratio.height;
	if (ratio >= 1) {
		return { width: maxSide, height: Math.max(2, Math.round(maxSide / ratio)) };
	}
	return { width: Math.max(2, Math.round(maxSide * ratio)), height: maxSide };
}

export function detectPlayerAspectRatio(width: number, height: number): PlayerAspectRatio | null {
	if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
	if (width <= 0 || height <= 0) return null;
	return { width: Math.round(width), height: Math.round(height) };
}

export function formatPlayerAspectRatio(ratio: PlayerAspectRatio): string {
	if (!isValidPlayerAspectRatio(ratio)) return '16:9';
	const width = Math.round(ratio.width);
	const height = Math.round(ratio.height);
	const divisor = gcd(width, height);
	const reducedWidth = width / divisor;
	const reducedHeight = height / divisor;
	if (reducedWidth <= 99 && reducedHeight <= 99) return `${reducedWidth}:${reducedHeight}`;
	return `${width}x${height}`;
}

function gcd(left: number, right: number): number {
	let a = Math.max(1, Math.round(left));
	let b = Math.max(1, Math.round(right));
	while (b !== 0) {
		const remainder = a % b;
		a = b;
		b = remainder;
	}
	return Math.max(1, a);
}

function isValidPlayerAspectRatio(ratio: PlayerAspectRatio): boolean {
	return (
		Number.isFinite(ratio.width) &&
		Number.isFinite(ratio.height) &&
		ratio.width > 0 &&
		ratio.height > 0
	);
}

export const PLAYER_PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2] as const;
export { DEFAULT_VISUAL_TRANSFORM } from './timeline';
export const PLAYER_SNAP_TARGETS = [0, 50, 100] as const;

export type InOutPoints = { in: number | null; out: number | null };

export type PlaybackRange = {
	/** Start of the range used by timeline playback, clamped to the timeline. */
	start: number;
	/** End of the range used by timeline playback, clamped to the timeline. */
	end: number;
	hasIn: boolean;
	hasOut: boolean;
	/** True when at least one in/out point is set, so playback is bounded by a range. */
	hasRange: boolean;
};

/**
 * Resolve the playback range from the timeline in/out points. Missing points
 * fall back to the timeline edges, so no points means the full timeline.
 */
export function resolvePlaybackRange(
	inOutPoints: InOutPoints | null | undefined,
	timelineEnd: number
): PlaybackRange {
	const limit = Number.isFinite(timelineEnd) ? Math.max(0, timelineEnd) : 0;
	const rawIn = inOutPoints?.in;
	const rawOut = inOutPoints?.out;
	const inPoint = rawIn !== null && rawIn !== undefined && Number.isFinite(rawIn) ? rawIn : null;
	const outPoint =
		rawOut !== null && rawOut !== undefined && Number.isFinite(rawOut) ? rawOut : null;
	const hasIn = inPoint !== null;
	const hasOut = outPoint !== null;
	if (!hasIn && !hasOut) {
		return { start: 0, end: limit, hasIn, hasOut, hasRange: false };
	}
	const start = hasIn ? Math.min(limit, Math.max(0, inPoint)) : 0;
	const end = hasOut ? Math.min(limit, Math.max(0, outPoint)) : limit;
	return {
		start,
		end: Math.max(start, end),
		hasIn,
		hasOut,
		hasRange: true
	};
}

/**
 * Pick the time playback should start from. A playhead before the in point (or
 * past the out point) moves to the range edge on the first opportunity.
 */
export function resolvePlaybackStartTime(options: {
	currentTime: number;
	direction: 1 | -1;
	range: PlaybackRange;
}): number {
	const { currentTime, direction, range } = options;
	if (direction > 0) {
		if (currentTime >= range.end || currentTime < range.start) return range.start;
		return currentTime;
	}
	if (currentTime <= range.start || currentTime > range.end) return range.end;
	return currentTime;
}

export type PlaybackStep = {
	time: number;
	reachedBoundary: boolean;
	looped: boolean;
};

/**
 * Advance the timeline clock one step inside the playback range. At the out
 * point the clock wraps to the in point while loop is on, otherwise it stops.
 */
export function stepPlaybackTime(options: {
	currentTime: number;
	elapsedSeconds: number;
	playbackRate: number;
	range: PlaybackRange;
	loopEnabled: boolean;
}): PlaybackStep {
	const { currentTime, elapsedSeconds, playbackRate, range, loopEnabled } = options;
	const next = currentTime + elapsedSeconds * playbackRate;
	// playbackRate may be negative (JKL shuttle): clamp inside the play range
	// so backward playback stops at the start instead of running off the clock
	const clamped = Math.max(range.start, Math.min(range.end, next));
	const reachedBoundary = playbackRate >= 0 ? clamped >= range.end : clamped <= range.start;
	if (!reachedBoundary) return { time: clamped, reachedBoundary: false, looped: false };
	if (loopEnabled) {
		return {
			time: playbackRate >= 0 ? range.start : range.end,
			reachedBoundary: true,
			looped: true
		};
	}
	return { time: clamped, reachedBoundary: true, looped: false };
}

export type PlayerLayer = {
	clip: Clip;
	trackId: string;
	trackType: TrackType;
	trackMuted: boolean;
	trackSolo: boolean;
	anyTrackSolo: boolean;
	trackLocked: boolean;
	trackHidden: boolean;
	asset: MediaAsset | null;
	sourceTime: number;
	clipTime: number;
	// speed curve value at clipTime, already limited to the rate range a media
	// element accepts, so the player and the export read the same number
	playbackSpeed?: number;
	transitionRole?: TransitionRole;
	transitionProgress?: number;
	transitionPresetId?: string;
};

export function getActivePlayerLayers(
	tracks: Track[],
	assetsById: ReadonlyMap<string, MediaAsset>,
	currentTime: number
): PlayerLayer[] {
	const activeLayers: PlayerLayer[] = [];
	const anyTrackSolo = tracks.some((track) => track.type === 'audio' && track.solo === true);
	for (const track of orderTracksForRender(tracks)) {
		// muting a subtitle track hides its captions from preview and export
		if (track.type === 'subtitle' && track.muted) continue;
		const sortedClips = [...track.clips].sort((left, right) => left.startTime - right.startTime);
		for (const clip of sortedClips) {
			const clipEnd = clip.startTime + clip.duration;
			if (currentTime < clip.startTime || currentTime >= clipEnd) continue;
			const clipTime = Math.max(0, currentTime - clip.startTime);
			if (clip.sequence) {
				activeLayers.push(...getActivePlayerLayers(clip.sequence.tracks, assetsById, clipTime));
				continue;
			}
			const sourceTime = getClipSourceTime(clip, clipTime);
			const playbackSpeed =
				clip.frozen === true
					? 0
					: Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, getClipSpeedAt(clip, clipTime)));
			activeLayers.push({
				clip,
				trackId: track.id,
				trackType: track.type,
				trackMuted: track.muted,
				trackSolo: track.solo === true,
				anyTrackSolo,
				trackLocked: track.locked,
				trackHidden: isTrackVisuallyHidden(track),
				asset: clip.assetId ? (assetsById.get(clip.assetId) ?? null) : null,
				sourceTime,
				clipTime,
				playbackSpeed
			});
		}

		// annotate overlapping clip pairs with their shared transition state
		for (let i = 0; i < sortedClips.length - 1; i++) {
			const outgoing = sortedClips[i];
			if (!outgoing.clipTransition) continue;
			const incoming = sortedClips.find(
				(clip) => clip.id === outgoing.clipTransition?.incomingClipId
			);
			if (!incoming) continue;
			const progress = getClipPairTransitionProgress(outgoing, incoming, currentTime);
			if (progress === null) continue;
			const presetId = outgoing.clipTransition.presetId;
			const outgoingLayer = activeLayers.find((layer) => layer.clip.id === outgoing.id);
			const incomingLayer = activeLayers.find((layer) => layer.clip.id === incoming.id);
			if (outgoingLayer) {
				outgoingLayer.transitionRole = 'outgoing';
				outgoingLayer.transitionProgress = progress;
				outgoingLayer.transitionPresetId = presetId;
			}
			if (incomingLayer) {
				incomingLayer.transitionRole = 'incoming';
				incomingLayer.transitionProgress = progress;
				incomingLayer.transitionPresetId = presetId;
			}
		}
	}
	return activeLayers;
}

export function snapVisualPosition(
	position: VisualTransform,
	threshold: Pick<VisualTransform, 'x' | 'y'>
): { transform: VisualTransform; guideX: number | null; guideY: number | null } {
	let x = Math.min(150, Math.max(-50, position.x));
	let y = Math.min(150, Math.max(-50, position.y));
	let guideX: number | null = null;
	let guideY: number | null = null;

	for (const target of PLAYER_SNAP_TARGETS) {
		if (Math.abs(x - target) > threshold.x) continue;
		x = target;
		guideX = target;
		break;
	}
	for (const target of PLAYER_SNAP_TARGETS) {
		if (Math.abs(y - target) > threshold.y) continue;
		y = target;
		guideY = target;
		break;
	}

	return {
		transform: {
			x,
			y,
			scale: position.scale,
			rotation: position.rotation,
			flipX: position.flipX,
			flipY: position.flipY,
			blendMode: position.blendMode,
			mask: position.mask
		},
		guideX,
		guideY
	};
}

export function formatPlayerTime(seconds: number): string {
	const safeSeconds = Math.max(0, seconds);
	const hours = Math.floor(safeSeconds / 3600);
	const minutes = Math.floor((safeSeconds % 3600) / 60);
	const wholeSeconds = Math.floor(safeSeconds % 60);
	const frames = Math.floor((safeSeconds % 1) * FRAME_RATE);
	return [hours, minutes, wholeSeconds, frames]
		.map((part) => String(part).padStart(2, '0'))
		.join(':');
}
