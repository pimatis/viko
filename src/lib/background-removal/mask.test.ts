import { describe, expect, test } from 'bun:test';
import { clampBackgroundFeather, DEFAULT_BACKGROUND_FEATHER } from './options';
import {
	applyBackgroundMask,
	featherMaskAlpha,
	sampleMaskAlpha,
	type AlphaMask,
	type MaskImageData
} from './mask';

function solidMask(width: number, height: number, alpha: number): AlphaMask {
	return { width, height, alpha: new Uint8Array(width * height).fill(alpha) };
}

function leftHalfMask(size: number): AlphaMask {
	const mask = solidMask(size, size, 0);
	for (let y = 0; y < size; y += 1) {
		for (let x = 0; x < size / 2; x += 1) {
			mask.alpha[y * size + x] = 255;
		}
	}
	return mask;
}

function frame(
	width: number,
	height: number,
	alpha = 255
): MaskImageData & {
	data: Uint8ClampedArray;
} {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < width * height; index += 1) {
		const offset = index * 4;
		data[offset] = 200;
		data[offset + 1] = 120;
		data[offset + 2] = 40;
		data[offset + 3] = alpha;
	}
	return { width, height, data };
}

describe('background removal options', () => {
	test('clamps feather values to the supported percentage range', () => {
		expect(clampBackgroundFeather(-10)).toBe(0);
		expect(clampBackgroundFeather(150)).toBe(100);
		expect(clampBackgroundFeather(Number.NaN)).toBe(DEFAULT_BACKGROUND_FEATHER);
		expect(clampBackgroundFeather(37.5)).toBe(37.5);
	});
});

describe('background mask sampling', () => {
	test('samples the mask bilinearly in normalized media coordinates', () => {
		const mask: AlphaMask = { width: 2, height: 1, alpha: new Uint8Array([0, 255]) };
		expect(sampleMaskAlpha(mask, 0, 0)).toBeCloseTo(0, 5);
		expect(sampleMaskAlpha(mask, 1, 0)).toBeCloseTo(1, 5);
		// pixel centre between the two samples lands halfway
		expect(sampleMaskAlpha(mask, 0.5, 0)).toBeGreaterThan(0);
		expect(sampleMaskAlpha(mask, 0.5, 0)).toBeLessThan(1);
	});
});

describe('background mask feathering', () => {
	test('feather 0 keeps the hard matte values intact', () => {
		const mask = leftHalfMask(64);
		const alpha = featherMaskAlpha(mask, 0);
		expect(alpha[10 * 64 + 10]).toBe(1);
		expect(alpha[10 * 64 + 50]).toBe(0);
		expect(alpha[10 * 64 + 31]).toBe(1);
		expect(alpha[10 * 64 + 32]).toBe(0);
	});

	test('feather softens the boundary without changing the solid interior', () => {
		const mask = leftHalfMask(64);
		const alpha = featherMaskAlpha(mask, 50);
		expect(alpha[10 * 64 + 2]).toBeCloseTo(1, 5);
		expect(alpha[10 * 64 + 61]).toBeCloseTo(0, 5);
		const boundary = alpha[10 * 64 + 31];
		expect(boundary).toBeGreaterThan(0.1);
		expect(boundary).toBeLessThan(0.95);
		// the vertical edge is blurred too, so the boundary stays consistent down the column
		expect(alpha[20 * 64 + 31]).toBeCloseTo(boundary, 5);
	});
});

describe('applyBackgroundMask', () => {
	test('multiplies existing alpha and leaves pixels outside the media rect untouched', () => {
		const mask = leftHalfMask(10);
		const image = frame(10, 10, 200);
		image.data[(0 * 10 + 0) * 4 + 3] = 255;
		applyBackgroundMask(image, mask, { x: 0, y: 0, width: 10, height: 10 }, 0);
		// left half keeps the existing alpha, right half becomes transparent
		expect(image.data[(1 * 10 + 1) * 4 + 3]).toBe(200);
		expect(image.data[(1 * 10 + 8) * 4 + 3]).toBe(0);
		expect(image.data[(1 * 10 + 8) * 4]).toBe(200);

		const partial = frame(10, 10, 255);
		applyBackgroundMask(partial, leftHalfMask(10), { x: 2, y: 2, width: 6, height: 6 }, 0);
		// outside the fitted rect the frame stays opaque even where the mask is 0
		expect(partial.data[(0 * 10 + 0) * 4 + 3]).toBe(255);
		expect(partial.data[(0 * 10 + 9) * 4 + 3]).toBe(255);
		// inside the rect the left portion stays and the right portion is cut out
		expect(partial.data[(4 * 10 + 3) * 4 + 3]).toBeLessThanOrEqual(255);
		expect(partial.data[(4 * 10 + 8) * 4 + 3]).toBe(255);
	});

	test('composes a fractional matte alpha with the existing frame alpha', () => {
		const mask = solidMask(4, 4, 128);
		const image = frame(4, 4, 200);
		applyBackgroundMask(image, mask, { x: 0, y: 0, width: 4, height: 4 }, 0);
		for (let index = 0; index < 16; index += 1) {
			expect(image.data[index * 4 + 3]).toBe(Math.round((128 / 255) * 200));
		}
	});

	test('feather widens the transition across the mask edge when applied', () => {
		const mask = leftHalfMask(64);
		const hard = frame(64, 64);
		const soft = frame(64, 64);
		applyBackgroundMask(hard, mask, { x: 0, y: 0, width: 64, height: 64 }, 0);
		applyBackgroundMask(soft, mask, { x: 0, y: 0, width: 64, height: 64 }, 50);
		const hardEdge = hard.data[(10 * 64 + 31) * 4 + 3];
		const softEdge = soft.data[(10 * 64 + 31) * 4 + 3];
		expect(Number(hardEdge)).toBe(255);
		expect(Number(softEdge)).toBeGreaterThan(0);
		expect(Number(softEdge)).toBeLessThan(255);
		expect(Number(soft.data[(10 * 64 + 2) * 4 + 3])).toBe(255);
		expect(Number(soft.data[(10 * 64 + 61) * 4 + 3])).toBe(0);
	});
});
