import type { ColorAdjust } from './timeline';

// frame average sampling and color-match solving. the preview and export both
// apply ColorAdjust through getColorAdjustFilter, so this module mirrors that
// exact filter chain to find bounded temperature, tint, brightness and
// saturation values that pull the target frame toward the reference frame.
export type ColorMatchAverage = {
	red: number;
	green: number;
	blue: number;
	luma: number;
};

export type ColorMatchFrame = {
	data: ArrayLike<number>;
	width: number;
	height: number;
};

export type ColorMatchFields = Pick<
	ColorAdjust,
	'temperature' | 'tint' | 'brightness' | 'saturation'
>;

export type RgbColor = { red: number; green: number; blue: number };

export const COLOR_MATCH_MIN = -100;
export const COLOR_MATCH_MAX = 100;

type RgbTuple = [number, number, number];
type Matrix3 = [number, number, number, number, number, number, number, number, number];

const SHADOW_LUMA = { red: 0.2126, green: 0.7152, blue: 0.0722 };

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
	return clamp(value, 0, 1);
}

function finiteOrZero(value: number | undefined): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function clampMatchValue(value: number | undefined): number {
	return clamp(finiteOrZero(value), COLOR_MATCH_MIN, COLOR_MATCH_MAX);
}

function clampHue(value: number | undefined): number {
	return clamp(finiteOrZero(value), -180, 180);
}

function applyMatrix(rgb: RgbTuple, matrix: Matrix3): RgbTuple {
	const [red, green, blue] = rgb;
	return [
		clamp01(matrix[0] * red + matrix[1] * green + matrix[2] * blue),
		clamp01(matrix[3] * red + matrix[4] * green + matrix[5] * blue),
		clamp01(matrix[6] * red + matrix[7] * green + matrix[8] * blue)
	];
}

function applyBrightness(rgb: RgbTuple, amount: number): RgbTuple {
	return [clamp01(rgb[0] * amount), clamp01(rgb[1] * amount), clamp01(rgb[2] * amount)];
}

function applyContrast(rgb: RgbTuple, amount: number): RgbTuple {
	const intercept = 0.5 - 0.5 * amount;
	return rgb.map((channel) => clamp01(channel * amount + intercept)) as RgbTuple;
}

function applySaturate(rgb: RgbTuple, amount: number): RgbTuple {
	return applyMatrix(rgb, [
		0.213 + 0.787 * amount,
		0.715 - 0.715 * amount,
		0.072 - 0.072 * amount,
		0.213 - 0.213 * amount,
		0.715 + 0.285 * amount,
		0.072 - 0.072 * amount,
		0.213 - 0.213 * amount,
		0.715 - 0.715 * amount,
		0.072 + 0.928 * amount
	]);
}

function applySepia(rgb: RgbTuple, amount: number): RgbTuple {
	const inverse = 1 - amount;
	return applyMatrix(rgb, [
		0.393 + 0.607 * inverse,
		0.769 - 0.769 * inverse,
		0.189 - 0.189 * inverse,
		0.349 - 0.349 * inverse,
		0.686 + 0.314 * inverse,
		0.168 - 0.168 * inverse,
		0.272 - 0.272 * inverse,
		0.534 - 0.534 * inverse,
		0.131 + 0.869 * inverse
	]);
}

function applyHueRotate(rgb: RgbTuple, degrees: number): RgbTuple {
	const radians = (degrees * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	return applyMatrix(rgb, [
		0.213 + cos * 0.787 - sin * 0.213,
		0.715 - cos * 0.715 - sin * 0.715,
		0.072 - cos * 0.072 + sin * 0.928,
		0.213 - cos * 0.213 + sin * 0.143,
		0.715 + cos * 0.285 + sin * 0.14,
		0.072 - cos * 0.072 - sin * 0.283,
		0.213 - cos * 0.213 - sin * 0.787,
		0.715 - cos * 0.715 + sin * 0.715,
		0.072 + cos * 0.928 + sin * 0.072
	]);
}

// average RGB and linear luma for a sampled frame; transparent pixels are
// ignored so letterboxed or cutout areas do not drag the average toward black
export function computeAverageColor(frame: ColorMatchFrame): ColorMatchAverage {
	const width = Math.max(0, Math.floor(finiteOrZero(frame.width)));
	const height = Math.max(0, Math.floor(finiteOrZero(frame.height)));
	const pixelCount = Math.min(width * height, Math.floor(frame.data.length / 4));
	let red = 0;
	let green = 0;
	let blue = 0;
	let count = 0;
	for (let index = 0; index < pixelCount; index += 1) {
		const offset = index * 4;
		const alpha = frame.data[offset + 3];
		if (alpha <= 0) continue;
		red += frame.data[offset];
		green += frame.data[offset + 1];
		blue += frame.data[offset + 2];
		count += 1;
	}
	if (count === 0) return { red: 0, green: 0, blue: 0, luma: 0 };
	const average = {
		red: red / count / 255,
		green: green / count / 255,
		blue: blue / count / 255
	};
	return {
		...average,
		luma:
			SHADOW_LUMA.red * average.red +
			SHADOW_LUMA.green * average.green +
			SHADOW_LUMA.blue * average.blue
	};
}

// mirror getColorAdjustFilter's order exactly so the solved values land on the
// same pixels in the CSS preview and in the canvas export
export function applyColorAdjustToRgb(
	adjust: Partial<ColorAdjust> | undefined,
	color: RgbColor
): RgbColor {
	let rgb: RgbTuple = [clamp01(color.red), clamp01(color.green), clamp01(color.blue)];
	if (!adjust) return { red: rgb[0], green: rgb[1], blue: rgb[2] };
	const temperature = finiteOrZero(adjust.temperature);
	const tint = finiteOrZero(adjust.tint);
	const brightness = finiteOrZero(adjust.brightness);
	const contrast = finiteOrZero(adjust.contrast);
	const saturation = finiteOrZero(adjust.saturation);
	const hue = finiteOrZero(adjust.hue);
	if (brightness !== 0) rgb = applyBrightness(rgb, 1 + brightness / 100);
	if (contrast !== 0) rgb = applyContrast(rgb, 1 + contrast / 100);
	if (saturation !== 0) rgb = applySaturate(rgb, 1 + saturation / 100);
	if (temperature !== 0) {
		if (temperature > 0) {
			rgb = applySepia(rgb, (temperature / 100) * 0.5);
			rgb = applySaturate(rgb, 1 + (temperature / 100) * 0.25);
		} else {
			const cool = -temperature / 100;
			rgb = applySepia(rgb, cool * 0.3);
			rgb = applyHueRotate(rgb, cool * 180);
			rgb = applySaturate(rgb, 1 + cool * 0.2);
		}
	}
	if (tint !== 0) {
		const strength = Math.abs(tint) / 100;
		rgb = applySepia(rgb, strength * 0.35);
		rgb = applyHueRotate(rgb, (tint > 0 ? -1 : 1) * strength * 70);
	}
	if (hue !== 0) rgb = applyHueRotate(rgb, hue);
	return { red: rgb[0], green: rgb[1], blue: rgb[2] };
}

function colorError(output: RgbColor, reference: RgbTuple): number {
	const red = output.red - reference[0];
	const green = output.green - reference[1];
	const blue = output.blue - reference[2];
	return red * red + green * green + blue * blue;
}

// solve for the four grading fields in range. existing values are the starting
// point and contrast/hue stay untouched, so a correction layers onto the clip's
// current look instead of replacing it.
export function computeColorMatchAdjustment(
	target: ColorMatchAverage,
	reference: ColorMatchAverage,
	current?: Partial<ColorAdjust> | null
): ColorMatchFields {
	const targetRgb: RgbColor = {
		red: clamp01(finiteOrZero(target.red)),
		green: clamp01(finiteOrZero(target.green)),
		blue: clamp01(finiteOrZero(target.blue))
	};
	const referenceRgb: RgbTuple = [
		clamp01(finiteOrZero(reference.red)),
		clamp01(finiteOrZero(reference.green)),
		clamp01(finiteOrZero(reference.blue))
	];
	const fixed = {
		contrast: finiteOrZero(current?.contrast),
		hue: clampHue(current?.hue)
	};
	let best: ColorMatchFields = {
		temperature: clampMatchValue(current?.temperature),
		tint: clampMatchValue(current?.tint),
		brightness: clampMatchValue(current?.brightness),
		saturation: clampMatchValue(current?.saturation)
	};
	const evaluate = (candidate: ColorMatchFields) =>
		colorError(applyColorAdjustToRgb({ ...fixed, ...candidate }, targetRgb), referenceRgb);
	let bestError = evaluate(best);
	const keys: (keyof ColorMatchFields)[] = ['temperature', 'tint', 'brightness', 'saturation'];
	const consider = (key: keyof ColorMatchFields, value: number) => {
		const candidate = { ...best, [key]: value };
		const error = evaluate(candidate);
		if (error < bestError - 1e-12) {
			best = candidate;
			bestError = error;
		}
	};
	for (let round = 0; round < 3; round += 1) {
		for (const key of keys) {
			// coarse sweep over the legal range, then refine one step around the winner
			for (let value = COLOR_MATCH_MIN; value <= COLOR_MATCH_MAX; value += 5) {
				consider(key, value);
			}
			const center = best[key];
			for (let delta = -4; delta <= 4; delta += 1) {
				if (delta === 0) continue;
				consider(key, clamp(center + delta, COLOR_MATCH_MIN, COLOR_MATCH_MAX));
			}
		}
	}
	return best;
}
