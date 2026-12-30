// Pure geometry helpers for timeline rubber-band (marquee) selection. Kept
// free of Svelte and DOM imports so the rectangle and hit testing can be
// exercised directly in unit tests.

export type MarqueePoint = {
	x: number;
	y: number;
};

export type MarqueeRect = {
	left: number;
	top: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
};

export type MarqueeClipLike = {
	id: string;
	startTime: number;
	duration: number;
};

export type MarqueeTrackLike = {
	locked?: boolean;
	clips: readonly MarqueeClipLike[];
};

export type MarqueeGeometry = {
	rulerHeight: number;
	trackHeight: number;
	pixelsPerSecond: number;
};

function finite(value: number, fallback = 0): number {
	return Number.isFinite(value) ? value : fallback;
}

/** Build an origin-independent rectangle from the drag start and end points. */
export function normalizeMarqueeRect(start: MarqueePoint, end: MarqueePoint): MarqueeRect {
	const startX = finite(start.x);
	const startY = finite(start.y);
	const endX = finite(end.x);
	const endY = finite(end.y);
	const left = Math.min(startX, endX);
	const top = Math.min(startY, endY);
	const right = Math.max(startX, endX);
	const bottom = Math.max(startY, endY);
	return {
		left,
		top,
		right,
		bottom,
		width: right - left,
		height: bottom - top
	};
}

/**
 * Clips whose rectangle overlaps the marquee in content coordinates, in track
 * and clip order. Locked tracks are skipped, matching click selection, and any
 * base selection is kept first so additive (Shift/Ctrl) drags keep it.
 */
export function getMarqueeSelectedClipIds(
	tracks: readonly MarqueeTrackLike[],
	rect: MarqueeRect,
	geometry: MarqueeGeometry,
	options: { base?: readonly string[] } = {}
): string[] {
	const base = [
		...new Set((options.base ?? []).filter((id) => typeof id === 'string' && id.length > 0))
	];

	const pixelsPerSecond = finite(geometry.pixelsPerSecond);
	const trackHeight = finite(geometry.trackHeight);
	const rulerHeight = finite(geometry.rulerHeight);
	const rectLeft = finite(rect.left);
	const rectTop = finite(rect.top);
	const rectRight = finite(rect.right);
	const rectBottom = finite(rect.bottom);
	if (pixelsPerSecond <= 0 || trackHeight <= 0 || rectRight <= rectLeft || rectBottom <= rectTop) {
		return base;
	}

	const selected = [...base];
	for (let trackIndex = 0; trackIndex < tracks.length; trackIndex += 1) {
		const track = tracks[trackIndex];
		if (!track || track.locked) continue;
		const laneTop = rulerHeight + trackIndex * trackHeight;
		const laneBottom = laneTop + trackHeight;
		if (!(laneBottom > rectTop && laneTop < rectBottom)) continue;
		for (const clip of track.clips) {
			if (!clip || typeof clip.id !== 'string' || clip.id.length === 0) continue;
			if (
				!Number.isFinite(clip.startTime) ||
				!Number.isFinite(clip.duration) ||
				clip.duration <= 0
			) {
				continue;
			}
			const clipLeft = clip.startTime * pixelsPerSecond;
			const clipRight = (clip.startTime + clip.duration) * pixelsPerSecond;
			if (!(clipRight > rectLeft && clipLeft < rectRight)) continue;
			if (!selected.includes(clip.id)) selected.push(clip.id);
		}
	}
	return selected;
}
