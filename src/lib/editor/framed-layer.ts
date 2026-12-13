import { getMediaFitRect, type ClipFraming } from './framing';
import { drawRegionMask } from './region-mask';
import type { ClipRegionMask } from './timeline';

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
	mask?: ClipRegionMask
) {
	if (sourceWidth <= 0 || sourceHeight <= 0) return;
	ctx.clearRect(0, 0, width, height);
	const rect = getMediaFitRect(sourceWidth, sourceHeight, width, height, framing);
	ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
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
