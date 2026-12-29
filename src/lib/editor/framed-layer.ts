import { getMediaFitRect, type ClipFraming } from './framing';
import { drawRegionMask } from './region-mask';
import type { ClipRegionMask } from './timeline';
import { applyBackgroundMask, type AlphaMask } from '$lib/background-removal/mask';

// shared composite for preview and export: fit the media into the output frame
// with the framing crop, then bake the regional mask on top. Both the preview
// canvas layer and the exporter call this so the pixels match.

export function drawFramedMedia(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number,
	width: number,
	height: number,
	framing: ClipFraming,
	mask?: ClipRegionMask,
	backgroundMask?: { mask: AlphaMask; feather: number } | null
) {
	if (sourceWidth <= 0 || sourceHeight <= 0) return;
	ctx.clearRect(0, 0, width, height);
	const rect = getMediaFitRect(sourceWidth, sourceHeight, width, height, framing);
	ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
	if (backgroundMask) {
		// read only the fitted media region so the cutout alpha lands on the
		// media pixels and leaves overlays outside the rect untouched
		const left = Math.max(0, Math.floor(rect.x));
		const top = Math.max(0, Math.floor(rect.y));
		const right = Math.min(width, Math.ceil(rect.x + rect.width));
		const bottom = Math.min(height, Math.ceil(rect.y + rect.height));
		if (right > left && bottom > top) {
			const region = ctx.getImageData(left, top, right - left, bottom - top);
			applyBackgroundMask(
				region,
				backgroundMask.mask,
				{
					x: rect.x - left,
					y: rect.y - top,
					width: rect.width,
					height: rect.height
				},
				backgroundMask.feather
			);
			ctx.putImageData(region, left, top);
		}
	}
	if (!mask) return;

	// snapshot the composed frame so blur/pixelate read the already fitted media
	const frame = document.createElement('canvas');
	frame.width = width;
	frame.height = height;
	const frameContext = frame.getContext('2d');
	if (!frameContext) return;
	frameContext.drawImage(ctx.canvas, 0, 0);
	drawRegionMask(ctx, mask, width, height, frame);
}
