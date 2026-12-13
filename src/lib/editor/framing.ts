import type { Clip } from './timeline';

export type ClipFramingMode = 'fit' | 'fill';

export type ClipFraming = {
	mode: ClipFramingMode;
	/** 1 = media exactly fitted, 3 = zoomed in three times */
	zoom: number;
	/** horizontal offset as a percentage of the frame width, -50 to 50 */
	x: number;
	/** vertical offset as a percentage of the frame height, -50 to 50 */
	y: number;
};

export const DEFAULT_CLIP_FRAMING: ClipFraming = { mode: 'fit', zoom: 1, x: 0, y: 0 };
export const MIN_FRAMING_ZOOM = 1;
export const MAX_FRAMING_ZOOM = 3;
export const MAX_FRAMING_OFFSET = 50;

export function clampFramingZoom(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
	return Math.min(MAX_FRAMING_ZOOM, Math.max(MIN_FRAMING_ZOOM, value));
}

export function clampFramingOffset(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
	return Math.min(MAX_FRAMING_OFFSET, Math.max(-MAX_FRAMING_OFFSET, value));
}

export function getClipFraming(clip: Pick<Clip, 'framingMode' | 'framingZoom' | 'framingX' | 'framingY'>): ClipFraming {
	return {
		mode: clip.framingMode === 'fill' ? 'fill' : 'fit',
		zoom: clampFramingZoom(clip.framingZoom),
		x: clampFramingOffset(clip.framingX),
		y: clampFramingOffset(clip.framingY)
	};
}

export function hasCustomFraming(clip: Clip): boolean {
	const framing = getClipFraming(clip);
	return framing.mode !== 'fit' || framing.zoom !== 1 || framing.x !== 0 || framing.y !== 0;
}

/**
 * Where the media rectangle lands inside the output frame.
 * fit = whole image visible with letterboxing, fill = cover and crop the overflow.
 * pan and zoom are applied around the frame centre.
 */
export function getMediaFitRect(
	mediaWidth: number,
	mediaHeight: number,
	canvasWidth: number,
	canvasHeight: number,
	framing: ClipFraming = DEFAULT_CLIP_FRAMING
): { x: number; y: number; width: number; height: number } {
	const safeWidth = Number.isFinite(mediaWidth) && mediaWidth > 0 ? mediaWidth : canvasWidth;
	const safeHeight = Number.isFinite(mediaHeight) && mediaHeight > 0 ? mediaHeight : canvasHeight;
	const containScale = Math.min(canvasWidth / safeWidth, canvasHeight / safeHeight);
	const coverScale = Math.max(canvasWidth / safeWidth, canvasHeight / safeHeight);
	const baseScale = framing.mode === 'fill' ? coverScale : containScale;
	const scale = baseScale * framing.zoom;
	const width = safeWidth * scale;
	const height = safeHeight * scale;
	return {
		x: (canvasWidth - width) / 2 + (framing.x / 100) * canvasWidth,
		y: (canvasHeight - height) / 2 + (framing.y / 100) * canvasHeight,
		width,
		height
	};
}
