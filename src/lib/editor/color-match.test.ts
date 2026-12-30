/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	applyColorAdjustToRgb,
	computeAverageColor,
	computeColorMatchAdjustment,
	COLOR_MATCH_MAX,
	COLOR_MATCH_MIN,
	type ColorMatchAverage,
	type ColorMatchFields
} from './color-match';

function frameFromPixels(
	pixels: [number, number, number, number?][],
	width = pixels.length,
	height = 1
): { data: Uint8ClampedArray; width: number; height: number } {
	const data = new Uint8ClampedArray(Math.max(width * height, pixels.length) * 4);
	pixels.forEach(([red, green, blue, alpha = 255], index) => {
		const offset = index * 4;
		data[offset] = red;
		data[offset + 1] = green;
		data[offset + 2] = blue;
		data[offset + 3] = alpha;
	});
	return { data, width, height };
}

function average(red: number, green: number, blue: number): ColorMatchAverage {
	return {
		red,
		green,
		blue,
		luma: 0.2126 * red + 0.7152 * green + 0.0722 * blue
	};
}

function matchedColor(
	target: ColorMatchAverage,
	reference: ColorMatchAverage,
	fields: ColorMatchFields,
	extra: { contrast?: number; hue?: number } = {}
) {
	return applyColorAdjustToRgb({ ...extra, ...fields }, target);
}

function distance(
	color: { red: number; green: number; blue: number },
	reference: ColorMatchAverage
): number {
	return Math.hypot(
		color.red - reference.red,
		color.green - reference.green,
		color.blue - reference.blue
	);
}

function expectInBounds(fields: ColorMatchFields) {
	for (const value of Object.values(fields)) {
		expect(Number.isFinite(value)).toBe(true);
		expect(value).toBeGreaterThanOrEqual(COLOR_MATCH_MIN);
		expect(value).toBeLessThanOrEqual(COLOR_MATCH_MAX);
	}
}

describe('color match', () => {
	test('averages RGB and linear luma while skipping transparent pixels', () => {
		const frame = frameFromPixels(
			[
				[255, 0, 0, 255],
				[0, 128, 255, 255],
				[0, 0, 0, 0]
			],
			3,
			1
		);
		const result = computeAverageColor(frame);
		expect(result.red).toBeCloseTo(127.5 / 255, 6);
		expect(result.green).toBeCloseTo(64 / 255, 6);
		expect(result.blue).toBeCloseTo(127.5 / 255, 6);
		expect(result.luma).toBeCloseTo(
			0.2126 * result.red + 0.7152 * result.green + 0.0722 * result.blue,
			6
		);
		expect(computeAverageColor(frameFromPixels([[0, 0, 0, 0]], 1, 1))).toEqual({
			red: 0,
			green: 0,
			blue: 0,
			luma: 0
		});
	});

	test('returns a neutral adjustment when target and reference already match', () => {
		const target = average(0.35, 0.5, 0.7);
		const fields = computeColorMatchAdjustment(target, target, null);
		expect(fields).toEqual({ temperature: 0, tint: 0, brightness: 0, saturation: 0 });
		expectInBounds(fields);
	});

	test('brightens a dark target toward a bright reference', () => {
		// asymmetric: neutral target vs a brighter neutral reference
		const target = average(0.3, 0.3, 0.3);
		const reference = average(0.54, 0.54, 0.54);
		const fields = computeColorMatchAdjustment(target, reference, null);
		expect(fields.brightness).toBeGreaterThan(20);
		expectInBounds(fields);
		expect(distance(matchedColor(target, reference, fields), reference)).toBeLessThan(
			distance(target, reference)
		);
		// the solved brightness should land much closer, not stop at the first step
		expect(distance(matchedColor(target, reference, fields), reference)).toBeLessThan(0.05);
	});

	test('moves a cool target toward a warm reference', () => {
		const target = average(0.25, 0.35, 0.75);
		const reference = average(0.8, 0.48, 0.17);
		const fields = computeColorMatchAdjustment(target, reference, null);
		expect(fields).not.toEqual({ temperature: 0, tint: 0, brightness: 0, saturation: 0 });
		expectInBounds(fields);
		expect(distance(matchedColor(target, reference, fields), reference)).toBeLessThan(0.05);
	});

	test('raises saturation on a muted target toward a vivid reference', () => {
		const target = average(0.55, 0.4, 0.38);
		const reference = average(0.85, 0.18, 0.16);
		const fields = computeColorMatchAdjustment(target, reference, null);
		expect(fields.saturation).toBeGreaterThan(0);
		expectInBounds(fields);
		expect(distance(matchedColor(target, reference, fields), reference)).toBeLessThan(
			distance(target, reference) * 0.8
		);
	});

	test('clamps to the slider bounds for unreachable references', () => {
		const darkFields = computeColorMatchAdjustment(
			average(0.02, 0.02, 0.02),
			average(0.9, 0.9, 0.9),
			null
		);
		expectInBounds(darkFields);
		expect(darkFields.brightness).toBe(COLOR_MATCH_MAX);
		const blackFields = computeColorMatchAdjustment(average(0, 0, 0), average(1, 1, 1), null);
		expectInBounds(blackFields);
	});

	test('keeps existing contrast and hue fixed while matching from current values', () => {
		const target = average(0.2, 0.3, 0.4);
		const reference = average(0.35, 0.3, 0.22);
		const current = {
			temperature: 30,
			tint: -10,
			brightness: 15,
			saturation: 10,
			contrast: 20,
			hue: 12
		};
		const fields = computeColorMatchAdjustment(target, reference, current);
		expectInBounds(fields);
		const before = applyColorAdjustToRgb(current, target);
		const after = applyColorAdjustToRgb({ ...current, ...fields }, target);
		expect(distance(after, reference)).toBeLessThan(distance(before, reference));
		// only the four match fields are returned; contrast and hue stay in place
		expect(Object.keys(fields).sort()).toEqual(['brightness', 'saturation', 'temperature', 'tint']);
	});

	test('normalizes non-finite values and leaves neutral RGB untouched', () => {
		const fields = computeColorMatchAdjustment(average(0.4, 0.4, 0.4), average(0.4, 0.4, 0.4), {
			temperature: Number.NaN,
			tint: Number.POSITIVE_INFINITY,
			brightness: Number.NEGATIVE_INFINITY,
			saturation: Number.NaN
		});
		expect(fields).toEqual({ temperature: 0, tint: 0, brightness: 0, saturation: 0 });
		expect(applyColorAdjustToRgb(undefined, { red: 0.2, green: 0.4, blue: 0.6 })).toEqual({
			red: 0.2,
			green: 0.4,
			blue: 0.6
		});
	});
});
