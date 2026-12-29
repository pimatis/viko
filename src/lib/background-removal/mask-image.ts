import type { AlphaMask } from './mask';

// decoded masks are reused across preview redraws and export frames; the cache
// is keyed by the stored PNG data URL so only a changed mask is decoded again
const maskCache = new Map<string, Promise<AlphaMask>>();

/** Encode an alpha mask as a small white PNG with the mask in its alpha channel. */
export function encodeMaskImageDataUrl(mask: AlphaMask): string {
	const width = Math.max(1, Math.round(mask.width));
	const height = Math.max(1, Math.round(mask.height));
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas is unavailable');
	const imageData = context.createImageData(width, height);
	const data = imageData.data;
	const pixels = width * height;
	for (let index = 0; index < pixels; index += 1) {
		const offset = index * 4;
		data[offset] = 255;
		data[offset + 1] = 255;
		data[offset + 2] = 255;
		data[offset + 3] = mask.alpha[index] ?? 0;
	}
	context.putImageData(imageData, 0, 0);
	return canvas.toDataURL('image/png');
}

async function decodeMaskImage(dataUrl: string): Promise<AlphaMask> {
	const image = new Image();
	image.decoding = 'async';
	image.src = dataUrl;
	if (typeof image.decode === 'function') {
		try {
			await image.decode();
		} catch {
			// fall back to the load event below; some engines reject decode for data URLs
		}
	}
	if (!image.complete || image.naturalWidth <= 0) {
		await new Promise<void>((resolve, reject) => {
			if (image.complete && image.naturalWidth > 0) {
				resolve();
				return;
			}
			image.addEventListener('load', () => resolve(), { once: true });
			image.addEventListener('error', () => reject(new Error('Mask image could not be decoded')), {
				once: true
			});
		});
	}
	const width = image.naturalWidth;
	const height = image.naturalHeight;
	if (width <= 0 || height <= 0) throw new Error('Mask image is empty');
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Canvas is unavailable');
	context.drawImage(image, 0, 0);
	const pixels = context.getImageData(0, 0, width, height).data;
	const alpha = new Uint8Array(width * height);
	for (let index = 0; index < alpha.length; index += 1) {
		alpha[index] = pixels[index * 4 + 3];
	}
	return { width, height, alpha };
}

export function loadBackgroundMask(dataUrl: string): Promise<AlphaMask> {
	const cached = maskCache.get(dataUrl);
	if (cached) return cached;
	const decoded = decodeMaskImage(dataUrl).catch((error) => {
		maskCache.delete(dataUrl);
		throw error;
	});
	maskCache.set(dataUrl, decoded);
	return decoded;
}
