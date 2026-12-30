// Preview-only playback speed for the transport selector. This rate is applied
// to the timeline clock and every preview media element/buffer; clip speeds,
// clip durations, the project document and exports are never modified.

export const PREVIEW_PLAYBACK_SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;
export type PreviewPlaybackSpeed = (typeof PREVIEW_PLAYBACK_SPEEDS)[number];
export const DEFAULT_PREVIEW_PLAYBACK_SPEED: PreviewPlaybackSpeed = 1;

export function parsePreviewPlaybackSpeed(value: unknown): PreviewPlaybackSpeed | null {
	let numeric = Number.NaN;
	if (typeof value === 'number') {
		numeric = value;
	} else if (typeof value === 'string') {
		const trimmed = value.trim().toLowerCase().replace(/[x×]+$/, '').trim();
		if (trimmed.length > 0) numeric = Number(trimmed);
	}
	if (!Number.isFinite(numeric)) return null;
	return PREVIEW_PLAYBACK_SPEEDS.find((speed) => Math.abs(speed - numeric) < 1e-9) ?? null;
}

/** Convert a selector value such as `"1.5x"` to the timeline playback ratio. */
export function previewSpeedToRate(value: unknown): number {
	return parsePreviewPlaybackSpeed(value) ?? DEFAULT_PREVIEW_PLAYBACK_SPEED;
}

/** Convert a signed shuttle rate back to the positive speed shown in the selector. */
export function rateToPreviewSpeed(rate: number): number {
	if (!Number.isFinite(rate) || rate === 0) return DEFAULT_PREVIEW_PLAYBACK_SPEED;
	return Math.abs(rate);
}

export function formatPreviewPlaybackSpeed(rate: number): string {
	return `${rateToPreviewSpeed(rate)}x`;
}

/**
 * Effective preview media rate: the transport preview speed multiplied by the
 * clip's own speed (or speed curve value) at the current clip time. Negative
 * preview rates come from backward JKL shuttling and stay signed here; the
 * media sync layer clamps them to 0 and seeks frame by frame.
 */
export function combinePreviewPlaybackRate(previewRate: number, clipSpeed = 1): number {
	const preview = Number.isFinite(previewRate)
		? previewRate
		: DEFAULT_PREVIEW_PLAYBACK_SPEED;
	const clip = Number.isFinite(clipSpeed) ? clipSpeed : 1;
	return preview * clip;
}
