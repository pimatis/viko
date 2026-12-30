// blurred background fill for fit-mode clips: behind a letterboxed clip we draw
// a cover-scaled, blurred and darkened copy of its active frame so the empty
// bars are filled with the clip's own picture instead of plain black.

export type BlurFillSettings = {
	enabled: boolean;
	strength: number;
};

export const BLUR_FILL_DEFAULT_STRENGTH = 50;
export const BLUR_FILL_MIN_STRENGTH = 0;
export const BLUR_FILL_MAX_STRENGTH = 100;
// extra cover scale so the blur samples real image pixels instead of the
// transparent edge of the drawn frame, which would otherwise soften the border
export const BLUR_FILL_OVERSCAN = 1.12;
// black overlay alpha applied on top of the blurred cover copy; the preview
// uses brightness(1 - alpha) so both sides darken by the same amount
export const BLUR_FILL_DARKEN_ALPHA = 0.28;
// blur radius relative to the frame's short edge: the preview and export
// compute the same relative soften whatever the output resolution is
export const BLUR_FILL_RADIUS_RATIO = 0.06;

export const DEFAULT_BLUR_FILL_SETTINGS: BlurFillSettings = {
	enabled: false,
	strength: BLUR_FILL_DEFAULT_STRENGTH
};

/** resolve stored project fields, defaulting older projects to disabled */
export function getBlurFillSettings(
	source?: { blurFillEnabled?: boolean; blurFillStrength?: number } | null
): BlurFillSettings {
	return {
		enabled: source?.blurFillEnabled === true,
		strength: clampBlurFillStrength(source?.blurFillStrength)
	};
}

export function clampBlurFillStrength(
	value: unknown,
	fallback = BLUR_FILL_DEFAULT_STRENGTH
): number {
	const safeFallback = Number.isFinite(fallback)
		? Math.min(BLUR_FILL_MAX_STRENGTH, Math.max(BLUR_FILL_MIN_STRENGTH, fallback))
		: BLUR_FILL_DEFAULT_STRENGTH;
	if (typeof value !== 'number' || !Number.isFinite(value)) return safeFallback;
	return Math.min(BLUR_FILL_MAX_STRENGTH, Math.max(BLUR_FILL_MIN_STRENGTH, value));
}

/** blur radius in output pixels for a given strength and frame size */
export function getBlurFillBlurRadius(
	strength: number,
	frameWidth: number,
	frameHeight: number
): number {
	const safeStrength = clampBlurFillStrength(strength, 0);
	const width = Number.isFinite(frameWidth) ? Math.max(0, frameWidth) : 0;
	const height = Number.isFinite(frameHeight) ? Math.max(0, frameHeight) : 0;
	const shortEdge = Math.min(width, height);
	if (shortEdge <= 0) return 0;
	return (safeStrength / 100) * shortEdge * BLUR_FILL_RADIUS_RATIO;
}

/**
 * Cover rectangle for the blurred copy: the media fills the whole frame and is
 * slightly oversized by `overscan` so blur edges never fade to transparency.
 * The rect is centred and keeps the media aspect ratio.
 */
export function getBlurFillCoverRect(
	mediaWidth: number,
	mediaHeight: number,
	frameWidth: number,
	frameHeight: number,
	overscan = BLUR_FILL_OVERSCAN
): { x: number; y: number; width: number; height: number } {
	const safeFrameWidth = Number.isFinite(frameWidth) && frameWidth > 0 ? frameWidth : 0;
	const safeFrameHeight = Number.isFinite(frameHeight) && frameHeight > 0 ? frameHeight : 0;
	if (safeFrameWidth <= 0 || safeFrameHeight <= 0) {
		return { x: 0, y: 0, width: 0, height: 0 };
	}
	const safeMediaWidth =
		Number.isFinite(mediaWidth) && mediaWidth > 0 ? mediaWidth : safeFrameWidth;
	const safeMediaHeight =
		Number.isFinite(mediaHeight) && mediaHeight > 0 ? mediaHeight : safeFrameHeight;
	const safeOverscan =
		Number.isFinite(overscan) && overscan >= 1 ? overscan : BLUR_FILL_OVERSCAN;
	const scale =
		Math.max(safeFrameWidth / safeMediaWidth, safeFrameHeight / safeMediaHeight) * safeOverscan;
	const width = safeMediaWidth * scale;
	const height = safeMediaHeight * scale;
	return {
		x: (safeFrameWidth - width) / 2,
		y: (safeFrameHeight - height) / 2,
		width,
		height
	};
}
