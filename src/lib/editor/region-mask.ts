import type { ClipRegionMask } from './timeline';
import { clampRegionMaskRect, clampRegionMaskUnit, MAX_REGION_MASK_BLUR } from './timeline';

// regional privacy mask: the rect or ellipse area is blurred, pixelated or filled
// with a solid colour. The preview canvas layer and the export compositor both
// call these helpers so both render the exact same pixels.

export function getRegionMaskBox(
	mask: ClipRegionMask,
	width: number,
	height: number
): { x: number; y: number; w: number; h: number } {
	const region = clampRegionMaskRect(mask);
	return {
		x: region.x * width,
		y: region.y * height,
		w: region.w * width,
		h: region.h * height
	};
}

type AnyContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** trace the mask shape at its current position */
export function traceRegionMaskPath(ctx: AnyContext, mask: ClipRegionMask, width: number, height: number) {
	const box = getRegionMaskBox(mask, width, height);
	ctx.beginPath();
	if (mask.shape === 'ellipse') {
		ctx.ellipse(
			box.x + box.w / 2,
			box.y + box.h / 2,
			box.w / 2,
			box.h / 2,
			0,
			0,
			Math.PI * 2
		);
	} else {
		ctx.rect(box.x, box.y, box.w, box.h);
	}
}

/**
 * Build an alpha-only mask canvas: opaque where the effect must show, transparent
 * where the original frame stays. `feather` grows a soft gradient inside the
 * shape, `invert` swaps inside and outside.
 */
function buildAlphaMask(mask: ClipRegionMask, width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width));
	canvas.height = Math.max(1, Math.round(height));
	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;
	const box = getRegionMaskBox(mask, width, height);
	const feather = clampRegionMaskUnit(mask.feather, 0) * Math.min(box.w, box.h) * 0.5;

	if (mask.invert) {
		// paint everything, then punch the soft hole of the region
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.globalCompositeOperation = 'destination-out';
	} else {
		ctx.fillStyle = '#fff';
	}

	if (feather <= 0.5) {
		traceRegionMaskPath(ctx, mask, width, height);
		ctx.fill();
		return canvas;
	}

	// gradient clipped to the shape: flat core, soft edge toward the border
	const inner = Math.max(
		0,
		mask.shape === 'ellipse'
			? Math.min(box.w / 2, box.h / 2) - feather
			: Math.min(box.w, box.h) / 2 - feather
	);
	const cx = box.x + box.w / 2;
	const cy = box.y + box.h / 2;
	const outer = mask.shape === 'ellipse' ? Math.min(box.w, box.h) / 2 : Math.min(box.w, box.h) / 2;
	ctx.save();
	traceRegionMaskPath(ctx, mask, width, height);
	ctx.clip();
	const gradient = ctx.createRadialGradient(cx, cy, Math.max(0, inner), cx, cy, Math.max(inner + 0.01, outer));
	gradient.addColorStop(0, 'rgba(255,255,255,1)');
	gradient.addColorStop(1, 'rgba(255,255,255,0)');
	ctx.fillStyle = gradient;
	ctx.fillRect(box.x, box.y, box.w, box.h);
	ctx.restore();
	return canvas;
}

/** draw the blurred / pixelated / solid region on top of the already drawn frame */
export function drawRegionMask(
	ctx: AnyContext,
	mask: ClipRegionMask,
	width: number,
	height: number,
	source: CanvasImageSource
) {
	const box = getRegionMaskBox(mask, width, height);
	if (box.w < 1 || box.h < 1) return;
	const amount = Math.min(
		MAX_REGION_MASK_BLUR,
		Math.max(1, Number.isFinite(mask.blurAmount) ? mask.blurAmount : 18)
	);

	// effect layer: the masked area of the frame, transformed by the mask mode
	const effect = document.createElement('canvas');
	effect.width = Math.max(1, Math.round(box.w));
	effect.height = Math.max(1, Math.round(box.h));
	const effectCtx = effect.getContext('2d');
	if (!effectCtx) return;

	if (mask.mode === 'solid') {
		effectCtx.fillStyle = /^#[0-9a-f]{3,8}$/i.test(mask.color) ? mask.color : '#000000';
		effectCtx.fillRect(0, 0, effect.width, effect.height);
	} else if (mask.mode === 'pixelate') {
		// shrink then upscale with smoothing off for blocky pixels
		const block = Math.max(1, Math.round(amount));
		const smallWidth = Math.max(1, Math.round(effect.width / block));
		const smallHeight = Math.max(1, Math.round(effect.height / block));
		const small = document.createElement('canvas');
		small.width = smallWidth;
		small.height = smallHeight;
		const smallCtx = small.getContext('2d');
		if (!smallCtx) return;
		smallCtx.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, smallWidth, smallHeight);
		effectCtx.imageSmoothingEnabled = false;
		effectCtx.drawImage(small, 0, 0, smallWidth, smallHeight, 0, 0, effect.width, effect.height);
	} else {
		// blur: blur the region in place, sampling a padded area so edges stay soft
		const pad = Math.ceil(amount * 2);
		const paddedWidth = effect.width + pad * 2;
		const paddedHeight = effect.height + pad * 2;
		effectCtx.filter = `blur(${amount * 0.5}px)`;
		effectCtx.drawImage(
			source,
			box.x - pad,
			box.y - pad,
			paddedWidth,
			paddedHeight,
			-pad,
			-pad,
			paddedWidth,
			paddedHeight
		);
		effectCtx.filter = 'none';
	}

	// composite through the alpha mask so feather and invert apply to every mode
	const alpha = buildAlphaMask(mask, width, height);
	const alphaCtx = alpha.getContext('2d');
	if (!alphaCtx) return;
	effectCtx.globalCompositeOperation = 'destination-in';
	effectCtx.drawImage(alpha, box.x, box.y, box.w, box.h, 0, 0, effect.width, effect.height);
	effectCtx.globalCompositeOperation = 'source-over';
	ctx.save();
	ctx.drawImage(effect, box.x, box.y);
	ctx.restore();
}

/** true when the clip has a mask that must be composited */
export function hasRegionMask(mask: ClipRegionMask | undefined): mask is ClipRegionMask {
	return Boolean(mask);
}
