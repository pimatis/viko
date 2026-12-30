// Pure projection helpers for the timeline minimap. Kept free of Svelte and
// DOM imports so every mapping can be exercised directly in unit tests.
import { getClipColorHex } from './clip-color-label';

export const MAX_MINIMAP_LANES = 5;

// Calm fallback tones for clips without a colour label, grouped by clip kind.
export const MINIMAP_CLIP_TONES = {
	video: '#6b93d6',
	audio: '#58a98a',
	text: '#d2a24c',
	shape: '#9a82cf',
	sticker: '#cf7ba3',
	adjustment: '#7f8da3',
	default: '#7f8da3'
} as const;

export type MinimapClipLike = {
	id: string;
	startTime: number;
	duration: number;
	colorLabel?: string | null;
	assetId?: string | null;
	textStyle?: unknown;
	shapeStyle?: unknown;
	sticker?: unknown;
};

export type MinimapTrackLike = {
	id: string;
	type?: string;
	clips: readonly MinimapClipLike[];
};

export type MinimapBlock = {
	clipId: string;
	trackId: string;
	trackIndex: number;
	lane: number;
	startTime: number;
	endTime: number;
	left: number;
	width: number;
	color: string;
	clipped: boolean;
};

export type MinimapWindow = {
	left: number;
	width: number;
	right: number;
};

function finite(value: number, fallback = 0): number {
	return Number.isFinite(value) ? value : fallback;
}

function positive(value: number): number {
	return Number.isFinite(value) && value > 0 ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

/** Colour label wins; otherwise the clip kind picks a quiet fallback tone. */
export function resolveMinimapClipColor(
	clip: Pick<MinimapClipLike, 'colorLabel' | 'assetId' | 'textStyle' | 'shapeStyle' | 'sticker'>,
	trackType?: string
): string {
	const labeled = getClipColorHex(clip.colorLabel);
	if (labeled) return labeled;
	if (clip.textStyle) return MINIMAP_CLIP_TONES.text;
	if (clip.shapeStyle) return MINIMAP_CLIP_TONES.shape;
	if (clip.sticker) return MINIMAP_CLIP_TONES.sticker;
	if (trackType === 'audio') return MINIMAP_CLIP_TONES.audio;
	if (trackType === 'adjustment') return MINIMAP_CLIP_TONES.adjustment;
	if (clip.assetId) return MINIMAP_CLIP_TONES.video;
	return MINIMAP_CLIP_TONES.default;
}

/** Number of thin lanes the minimap uses for a track list (capped at 5). */
export function getMinimapLaneCount(trackCount: number): number {
	if (!Number.isFinite(trackCount) || trackCount <= 0) return 0;
	return Math.min(Math.ceil(trackCount), MAX_MINIMAP_LANES);
}

/** Extra tracks beyond the cap share the last lane instead of disappearing. */
export function getMinimapLane(trackIndex: number, trackCount: number): number {
	const lanes = getMinimapLaneCount(trackCount);
	if (lanes <= 0) return 0;
	const index = Number.isFinite(trackIndex) ? Math.max(0, Math.floor(trackIndex)) : 0;
	return Math.min(index, lanes - 1);
}

/** Map a timeline time in seconds to a horizontal minimap pixel position. */
export function timeToMinimapX(
	time: number,
	totalDuration: number,
	minimapWidth: number
): number {
	const duration = positive(totalDuration);
	const width = positive(minimapWidth);
	if (duration <= 0 || width <= 0) return 0;
	const clampedTime = clamp(finite(time), 0, duration);
	return (clampedTime / duration) * width;
}

/** Map a horizontal minimap pixel position back to a timeline time in seconds. */
export function minimapXToTime(
	x: number,
	totalDuration: number,
	minimapWidth: number
): number {
	const duration = positive(totalDuration);
	const width = positive(minimapWidth);
	if (duration <= 0 || width <= 0) return 0;
	const clampedX = clamp(finite(x), 0, width);
	return (clampedX / width) * duration;
}

/** Project one clip to minimap pixels, cropping it to the visible span. */
export function projectMinimapBlock(
	clip: { id: string; startTime: number; duration: number },
	options: {
		totalDuration: number;
		minimapWidth: number;
		trackId: string;
		trackIndex: number;
		trackCount: number;
		color: string;
	}
): MinimapBlock | null {
	const totalDuration = positive(options.totalDuration);
	const minimapWidth = positive(options.minimapWidth);
	if (totalDuration <= 0 || minimapWidth <= 0) return null;
	const start = finite(clip.startTime);
	const duration = finite(clip.duration);
	if (duration <= 0) return null;
	const end = start + duration;
	if (end <= 0 || start >= totalDuration) return null;
	const clampedStart = clamp(start, 0, totalDuration);
	const clampedEnd = clamp(end, 0, totalDuration);
	const left = timeToMinimapX(clampedStart, totalDuration, minimapWidth);
	const right = timeToMinimapX(clampedEnd, totalDuration, minimapWidth);
	const width = Math.max(0, right - left);
	if (width <= 0) return null;
	return {
		clipId: clip.id,
		trackId: options.trackId,
		trackIndex: options.trackIndex,
		lane: getMinimapLane(options.trackIndex, options.trackCount),
		startTime: clampedStart,
		endTime: clampedEnd,
		left,
		width,
		color: options.color,
		clipped: start < 0 || end > totalDuration
	};
}

/** Build every visible minimap block for the full track list. */
export function buildMinimapBlocks(
	tracks: readonly MinimapTrackLike[],
	totalDuration: number,
	minimapWidth: number
): MinimapBlock[] {
	const blocks: MinimapBlock[] = [];
	const trackCount = tracks.length;
	for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
		const track = tracks[trackIndex];
		if (!track) continue;
		for (const clip of track.clips) {
			const block = projectMinimapBlock(clip, {
				totalDuration,
				minimapWidth,
				trackId: track.id,
				trackIndex,
				trackCount,
				color: resolveMinimapClipColor(clip, track.type)
			});
			if (block) blocks.push(block);
		}
	}
	return blocks;
}

/** Clamp a horizontal scroll offset to the scrollable range. */
export function clampScrollLeft(
	scrollLeft: number,
	totalWidth: number,
	viewportWidth: number
): number {
	const total = Math.max(0, finite(totalWidth));
	const view = Math.max(0, finite(viewportWidth));
	const max = Math.max(0, total - view);
	return clamp(finite(scrollLeft), 0, max);
}

/** Project the visible timeline window onto the minimap bar. */
export function projectMinimapWindow(options: {
	scrollLeft: number;
	viewportWidth: number;
	totalWidth: number;
	minimapWidth: number;
}): MinimapWindow {
	const totalWidth = positive(options.totalWidth);
	const minimapWidth = positive(options.minimapWidth);
	if (totalWidth <= 0 || minimapWidth <= 0) return { left: 0, width: 0, right: 0 };
	const viewportWidth = clamp(positive(options.viewportWidth), 0, totalWidth);
	const scrollLeft = clampScrollLeft(options.scrollLeft, totalWidth, viewportWidth);
	const left = (scrollLeft / totalWidth) * minimapWidth;
	const rawWidth = (viewportWidth / totalWidth) * minimapWidth;
	const width = Math.max(0, Math.min(minimapWidth - left, rawWidth));
	return { left, width, right: left + width };
}

/** Scroll offset that centers the visible window on a minimap click. */
export function minimapClickScrollLeft(options: {
	x: number;
	minimapWidth: number;
	totalWidth: number;
	viewportWidth: number;
}): number {
	const minimapWidth = positive(options.minimapWidth);
	const totalWidth = positive(options.totalWidth);
	if (minimapWidth <= 0 || totalWidth <= 0) return 0;
	const x = clamp(finite(options.x), 0, minimapWidth);
	const center = (x / minimapWidth) * totalWidth;
	const viewportWidth = positive(options.viewportWidth);
	return clampScrollLeft(center - viewportWidth / 2, totalWidth, viewportWidth);
}

/** Scroll offset while dragging the window, scaled from minimap pixels. */
export function minimapDragScrollLeft(options: {
	startScrollLeft: number;
	deltaX: number;
	minimapWidth: number;
	totalWidth: number;
	viewportWidth: number;
}): number {
	const minimapWidth = positive(options.minimapWidth);
	const totalWidth = positive(options.totalWidth);
	if (minimapWidth <= 0 || totalWidth <= 0) {
		return clampScrollLeft(options.startScrollLeft, totalWidth, options.viewportWidth);
	}
	const scale = totalWidth / minimapWidth;
	return clampScrollLeft(
		finite(options.startScrollLeft) + finite(options.deltaX) * scale,
		totalWidth,
		options.viewportWidth
	);
}
