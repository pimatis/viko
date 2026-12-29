import {
	MAX_TIMELINE_ZOOM,
	MIN_TIMELINE_ZOOM,
	TIMELINE_PIXELS_PER_SECOND_PER_ZOOM
} from './toolbar';

export type TimelineFitTargetMode = 'in-out' | 'content' | 'empty';

export type TimelineFitTarget = {
	start: number;
	end: number;
	mode: TimelineFitTargetMode;
};

export type TimelineFitZoomOptions = {
	/** Start of the range to fit, in seconds. */
	start: number;
	/** End of the range to fit, in seconds. */
	end: number;
	/** Project frame rate; the range is snapped outward to whole frames. */
	frameRate: number;
	/** Width of the visible timeline viewport in pixels. */
	viewportWidth: number;
	/** Space kept clear on the right of the fitted range, in pixels. */
	paddingPx?: number;
	/** Zoom bounds, defaulting to the editor's timeline zoom limits. */
	minZoom?: number;
	maxZoom?: number;
};

export type TimelineFitZoomResult = {
	/** Zoom level to apply, always within the requested bounds. */
	zoom: number;
	/** Frame-snapped start of the fitted range, in seconds. */
	start: number;
	/** Frame-snapped end of the fitted range, in seconds. */
	end: number;
	/** Duration of the fitted range in whole frames. */
	durationFrames: number;
	/** Which bound, if any, stopped the computed zoom. */
	limit: 'min' | 'max' | null;
};

const DEFAULT_FRAME_RATE = 30;
const DEFAULT_PADDING_PX = 24;

function finiteNumber(value: number, fallback: number): number {
	return Number.isFinite(value) ? value : fallback;
}

function finitePositive(value: number, fallback: number): number {
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Pick the range the fit-timeline action frames: the active in/out range when
 * it has a positive span, otherwise all timeline content, otherwise the empty
 * timeline's default duration so the action still has a sensible target.
 */
export function resolveTimelineFitTarget(options: {
	playbackRange?: { start: number; end: number; hasRange: boolean } | null;
	contentEnd: number;
	fallbackDuration: number;
}): TimelineFitTarget {
	const range = options.playbackRange;
	if (range?.hasRange) {
		const start = Math.max(0, finiteNumber(range.start, 0));
		const end = Math.max(start, finiteNumber(range.end, start));
		if (end > start) return { start, end, mode: 'in-out' };
	}
	const contentEnd = Math.max(0, finiteNumber(options.contentEnd, 0));
	if (contentEnd > 0) return { start: 0, end: contentEnd, mode: 'content' };
	const fallbackDuration = finitePositive(options.fallbackDuration, 1);
	return { start: 0, end: fallbackDuration, mode: 'empty' };
}

/**
 * Compute the timeline zoom that fits a time range inside a viewport width.
 * The range is snapped outward to whole frames so a clip edge on the last
 * frame never lands outside the viewport, and the result is clamped to the
 * timeline's zoom limits. Pure and side-effect free for direct testing.
 */
export function fitTimelineZoom(options: TimelineFitZoomOptions): TimelineFitZoomResult {
	const frameRate = finitePositive(options.frameRate, DEFAULT_FRAME_RATE);
	const rawStart = Math.max(0, finiteNumber(options.start, 0));
	const rawEnd = Math.max(rawStart, finiteNumber(options.end, rawStart));
	const startFrame = Math.floor(rawStart * frameRate + 1e-9);
	const endFrame = Math.max(startFrame + 1, Math.ceil(rawEnd * frameRate - 1e-9));
	const start = startFrame / frameRate;
	const end = endFrame / frameRate;
	const durationFrames = endFrame - startFrame;

	const viewportWidth = Math.max(0, finiteNumber(options.viewportWidth, 0));
	const paddingPx = Math.max(
		0,
		finiteNumber(options.paddingPx ?? DEFAULT_PADDING_PX, DEFAULT_PADDING_PX)
	);
	const usableWidth = Math.max(1, viewportWidth - paddingPx);
	const minZoom = finitePositive(options.minZoom ?? MIN_TIMELINE_ZOOM, MIN_TIMELINE_ZOOM);
	const maxZoom = Math.max(
		minZoom,
		finitePositive(options.maxZoom ?? MAX_TIMELINE_ZOOM, MAX_TIMELINE_ZOOM)
	);

	const durationSeconds = durationFrames / frameRate;
	const rawZoom = usableWidth / (durationSeconds * TIMELINE_PIXELS_PER_SECOND_PER_ZOOM);
	// floor to a whole percent: the readout stays tidy and rounding up would
	// push the last frame past the right edge
	const zoom = Math.min(maxZoom, Math.max(minZoom, Math.floor(rawZoom)));
	const limit = rawZoom > maxZoom ? 'max' : rawZoom < minZoom ? 'min' : null;

	return { zoom, start, end, durationFrames, limit };
}
