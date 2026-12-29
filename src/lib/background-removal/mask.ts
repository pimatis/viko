import { clampBackgroundFeather, getBackgroundFeatherRadius } from './options';

export type AlphaMask = {
	width: number;
	height: number;
	/** one byte per pixel, 255 = foreground */
	alpha: Uint8Array;
};

export type MaskRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export type MaskImageData = {
	data: Uint8ClampedArray | Uint8Array | number[];
	width: number;
	height: number;
};

const featherCache = new WeakMap<AlphaMask, Map<number, Float32Array>>();

function boxBlurSeparable(
	source: Float32Array,
	width: number,
	height: number,
	radius: number
): Float32Array {
	const horizontal = new Float32Array(width * height);
	const output = new Float32Array(width * height);
	const window = radius * 2 + 1;

	for (let y = 0; y < height; y += 1) {
		const row = y * width;
		for (let x = 0; x < width; x += 1) {
			let sum = 0;
			for (let dx = -radius; dx <= radius; dx += 1) {
				const sx = Math.min(width - 1, Math.max(0, x + dx));
				sum += source[row + sx];
			}
			horizontal[row + x] = sum / window;
		}
	}

	for (let x = 0; x < width; x += 1) {
		for (let y = 0; y < height; y += 1) {
			let sum = 0;
			for (let dy = -radius; dy <= radius; dy += 1) {
				const sy = Math.min(height - 1, Math.max(0, y + dy));
				sum += horizontal[sy * width + x];
			}
			output[y * width + x] = sum / window;
		}
	}
	return output;
}

/** Smooth an alpha mask with a separable box blur; values are normalised 0..1. */
export function featherMaskAlpha(mask: AlphaMask, feather: number): Float32Array {
	const width = Math.max(1, Math.round(mask.width));
	const height = Math.max(1, Math.round(mask.height));
	const base = new Float32Array(width * height);
	const length = Math.min(mask.alpha.length, width * height);
	for (let index = 0; index < length; index += 1) {
		base[index] = mask.alpha[index] / 255;
	}
	const radius = getBackgroundFeatherRadius(feather, width, height);
	if (radius <= 0) return base;
	return boxBlurSeparable(base, width, height, radius);
}

function getCachedFeatheredMask(mask: AlphaMask, feather: number): Float32Array {
	let byFeather = featherCache.get(mask);
	if (!byFeather) {
		byFeather = new Map();
		featherCache.set(mask, byFeather);
	}
	const key = clampBackgroundFeather(feather);
	const cached = byFeather.get(key);
	if (cached) return cached;
	const smoothed = featherMaskAlpha(mask, key);
	byFeather.set(key, smoothed);
	return smoothed;
}

function sampleBilinear(
	values: Uint8Array | Float32Array,
	width: number,
	height: number,
	u: number,
	v: number,
	divisor: number
): number {
	const sx = Math.min(width - 1, Math.max(0, u * width - 0.5));
	const sy = Math.min(height - 1, Math.max(0, v * height - 0.5));
	const x0 = Math.floor(sx);
	const y0 = Math.floor(sy);
	const x1 = Math.min(width - 1, x0 + 1);
	const y1 = Math.min(height - 1, y0 + 1);
	const tx = sx - x0;
	const ty = sy - y0;
	const topLeft = values[y0 * width + x0];
	const topRight = values[y0 * width + x1];
	const bottomLeft = values[y1 * width + x0];
	const bottomRight = values[y1 * width + x1];
	const top = topLeft + (topRight - topLeft) * tx;
	const bottom = bottomLeft + (bottomRight - bottomLeft) * tx;
	return (top + (bottom - top) * ty) / divisor;
}

/** Bilinear sample of the raw 8-bit mask at normalised media coordinates. */
export function sampleMaskAlpha(mask: AlphaMask, u: number, v: number): number {
	const width = Math.max(1, Math.round(mask.width));
	const height = Math.max(1, Math.round(mask.height));
	return sampleBilinear(mask.alpha, width, height, u, v, 255);
}

/**
 * Multiply the alpha channel of an already composed frame by a background mask
 * mapped onto the media rect. Both the preview layer and the export compositor
 * call this so the cutout edge, feather and framing match pixel for pixel.
 */
export function applyBackgroundMask(
	imageData: MaskImageData,
	mask: AlphaMask,
	rect: MaskRect,
	feather: number
): void {
	const imageWidth = Math.max(0, Math.round(imageData.width));
	const imageHeight = Math.max(0, Math.round(imageData.height));
	const maskWidth = Math.max(1, Math.round(mask.width));
	const maskHeight = Math.max(1, Math.round(mask.height));
	if (
		imageWidth <= 0 ||
		imageHeight <= 0 ||
		!Number.isFinite(rect.x) ||
		!Number.isFinite(rect.y) ||
		!Number.isFinite(rect.width) ||
		!Number.isFinite(rect.height) ||
		rect.width <= 0 ||
		rect.height <= 0
	) {
		return;
	}

	const featherRadius = getBackgroundFeatherRadius(feather, maskWidth, maskHeight);
	const smoothed = featherRadius > 0 ? getCachedFeatheredMask(mask, feather) : null;
	const values = smoothed ?? mask.alpha;
	const divisor = smoothed ? 1 : 255;

	const left = Math.max(0, Math.floor(rect.x));
	const top = Math.max(0, Math.floor(rect.y));
	const right = Math.min(imageWidth, Math.ceil(rect.x + rect.width));
	const bottom = Math.min(imageHeight, Math.ceil(rect.y + rect.height));
	const data = imageData.data;

	for (let y = top; y < bottom; y += 1) {
		const v = (y + 0.5 - rect.y) / rect.height;
		if (v < 0 || v >= 1) continue;
		for (let x = left; x < right; x += 1) {
			const u = (x + 0.5 - rect.x) / rect.width;
			if (u < 0 || u >= 1) continue;
			const maskValue = sampleBilinear(values, maskWidth, maskHeight, u, v, divisor);
			const offset = (y * imageWidth + x) * 4 + 3;
			const modifier = Math.min(1, Math.max(0, maskValue));
			data[offset] = Math.round(Number(data[offset]) * modifier);
		}
	}
}
