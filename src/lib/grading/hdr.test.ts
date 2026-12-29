/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	applyColorGrade,
	applyHdrToneMap,
	applyHdrToneMapPixel,
	clampHdrToneMap,
	cloneColorGrade,
	DEFAULT_COLOR_GRADE,
	decodeHlgSceneLinear,
	decodePqToNits,
	isGradeCssExpressible,
	isHdrToneMapActive,
	isNeutralGrade,
	srgbEncode,
	toneMapShoulder,
	type ColorGrade,
	type HdrToneMapMode
} from './index';

function makeImageData(bytes: number[]): ImageData {
	return {
		data: new Uint8ClampedArray(bytes),
		width: bytes.length / 4,
		height: 1,
		colorSpace: 'srgb'
	} as ImageData;
}

function grayLevel(value: number, mode: HdrToneMapMode): number {
	const [red, green, blue] = applyHdrToneMapPixel(value, value, value, mode);
	expect(red).toBeCloseTo(green, 10);
	expect(red).toBeCloseTo(blue, 10);
	return red;
}

describe('HDR to SDR tone mapping transfer', () => {
	test('sRGB encode matches known values', () => {
		expect(srgbEncode(0)).toBe(0);
		expect(srgbEncode(0.0031308)).toBeCloseTo(0.04045, 4);
		expect(srgbEncode(0.18)).toBeCloseTo(0.461356, 4);
		expect(srgbEncode(0.5)).toBeCloseTo(0.735357, 4);
		expect(srgbEncode(1)).toBeCloseTo(1, 6);
	});

	test('decoders and shoulder follow the standard formulas', () => {
		// HLG inverse OETF matches the standard curve at the segment boundary and 0.75
		expect(decodeHlgSceneLinear(0.5)).toBeCloseTo(1 / 12, 5);
		expect(decodeHlgSceneLinear(0.75)).toBeCloseTo(0.264963, 5);
		// PQ code value 0.5 encodes 92.246 nits (ST 2084)
		expect(decodePqToNits(0.5)).toBeCloseTo(92.246, 1);
		expect(decodePqToNits(0)).toBe(0);
		expect(decodePqToNits(1)).toBeCloseTo(10000, 1);
		// knee is linear, shoulder rolls off smoothly toward 1
		expect(toneMapShoulder(0.8)).toBeCloseTo(0.8, 10);
		expect(toneMapShoulder(1)).toBeCloseTo(0.9, 10);
		expect(toneMapShoulder(4)).toBeLessThan(1);
	});

	test('zero maps to zero for HLG and PQ', () => {
		expect(applyHdrToneMapPixel(0, 0, 0, 'hlg')).toEqual([0, 0, 0]);
		expect(applyHdrToneMapPixel(0, 0, 0, 'pq')).toEqual([0, 0, 0]);
	});

	test('known HLG and PQ gray values map to documented SDR levels', () => {
		// 203-nit diffuse white (HLG 0.75 / PQ 0.58) lands near sRGB 0.95
		expect(grayLevel(0.25, 'hlg')).toBeCloseTo(0.2409, 3);
		expect(grayLevel(0.5, 'hlg')).toBeCloseTo(0.5368, 3);
		expect(grayLevel(0.75, 'hlg')).toBeCloseTo(0.9548, 2);
		expect(grayLevel(1, 'hlg')).toBeCloseTo(0.9959, 2);
		expect(grayLevel(0.25, 'pq')).toBeCloseTo(0.1733, 3);
		expect(grayLevel(0.5, 'pq')).toBeCloseTo(0.7045, 3);
		expect(grayLevel(0.58, 'pq')).toBeCloseTo(0.9539, 2);
		expect(grayLevel(1, 'pq')).toBeCloseTo(0.9996, 2);
	});

	test('bright values are compressed into 0..1 and stay monotonic', () => {
		for (const mode of ['hlg', 'pq'] as const) {
			let previous = -1;
			for (let step = 0; step <= 100; step += 1) {
				const value = step / 100;
				const [red, green, blue] = applyHdrToneMapPixel(value, value, value, mode);
				expect(red).toBeGreaterThanOrEqual(0);
				expect(red).toBeLessThanOrEqual(1);
				expect(green).toBeLessThanOrEqual(1);
				expect(blue).toBeLessThanOrEqual(1);
				expect(red).toBeGreaterThanOrEqual(previous);
				previous = red;
			}
			// saturated primaries also stay inside the sRGB range
			const [red, green, blue] = applyHdrToneMapPixel(1, 0.5, 0, mode);
			expect(red).toBeLessThanOrEqual(1);
			expect(green).toBeLessThanOrEqual(1);
			expect(blue).toBeLessThanOrEqual(1);
			expect(blue).toBeGreaterThanOrEqual(0);
		}
	});
});

describe('HDR to SDR clip integration', () => {
	test('disabled tone mapping leaves pixels byte-identical with no work', () => {
		const bytes = [10, 20, 30, 255, 128, 180, 220, 255, 255, 255, 255, 255];
		const imageData = makeImageData(bytes);
		const grade = cloneColorGrade(DEFAULT_COLOR_GRADE);
		expect(grade.hdrToneMap.enabled).toBe(false);
		applyColorGrade(imageData, grade);
		expect(Array.from(imageData.data)).toEqual(bytes);

		// an explicitly disabled entry behaves exactly like the legacy shape
		const disabledGrade: ColorGrade = {
			...grade,
			intensity: 0,
			hdrToneMap: { enabled: false, mode: 'pq' }
		};
		const legacyGrade = { ...disabledGrade } as Partial<ColorGrade>;
		delete legacyGrade.hdrToneMap;
		const left = makeImageData(bytes);
		const right = makeImageData(bytes);
		applyColorGrade(left, disabledGrade);
		applyColorGrade(right, legacyGrade as ColorGrade);
		expect(Array.from(left.data)).toEqual(Array.from(right.data));
		expect(Array.from(left.data)).toEqual(bytes);
	});

	test('enabled tone mapping changes pixels even with a neutral grade', () => {
		const bytes = [128, 128, 128, 255, 200, 200, 200, 255, 255, 255, 255, 255];
		const off = makeImageData(bytes);
		const hlg = makeImageData(bytes);
		const pq = makeImageData(bytes);
		const base: ColorGrade = { ...cloneColorGrade(DEFAULT_COLOR_GRADE), intensity: 0 };
		applyColorGrade(off, base);
		applyColorGrade(hlg, { ...base, hdrToneMap: { enabled: true, mode: 'hlg' } });
		applyColorGrade(pq, { ...base, hdrToneMap: { enabled: true, mode: 'pq' } });
		expect(Array.from(off.data)).toEqual(bytes);
		expect(Array.from(hlg.data)).not.toEqual(bytes);
		expect(Array.from(pq.data)).not.toEqual(bytes);
		expect(Array.from(hlg.data)).not.toEqual(Array.from(pq.data));

		const imageData = makeImageData([0, 0, 0, 255]);
		applyHdrToneMap(imageData, 'hlg');
		expect(Array.from(imageData.data)).toEqual([0, 0, 0, 255]);
	});

	test('tone mapping disables the CSS preview shortcut and the neutral skip', () => {
		const base: ColorGrade = { ...cloneColorGrade(DEFAULT_COLOR_GRADE), intensity: 0 };
		expect(isGradeCssExpressible(base)).toBe(true);
		expect(isNeutralGrade(base)).toBe(true);
		const enabled: ColorGrade = {
			...base,
			hdrToneMap: { enabled: true, mode: 'hlg' }
		};
		expect(isHdrToneMapActive(enabled.hdrToneMap)).toBe(true);
		expect(isGradeCssExpressible(enabled)).toBe(false);
		expect(isNeutralGrade(enabled)).toBe(false);
	});

	test('clamp and clone keep the HDR setting safe', () => {
		expect(clampHdrToneMap(undefined)).toEqual({ enabled: false, mode: 'hlg' });
		expect(clampHdrToneMap({ enabled: true, mode: 'pq' })).toEqual({
			enabled: true,
			mode: 'pq'
		});
		expect(clampHdrToneMap({ enabled: true, mode: 'other' as HdrToneMapMode })).toEqual({
			enabled: true,
			mode: 'hlg'
		});
		const grade: ColorGrade = {
			...cloneColorGrade(DEFAULT_COLOR_GRADE),
			hdrToneMap: { enabled: true, mode: 'pq' }
		};
		const cloned = cloneColorGrade(grade);
		expect(cloned.hdrToneMap).toEqual({ enabled: true, mode: 'pq' });
		expect(cloned.hdrToneMap).not.toBe(grade.hdrToneMap);
	});
});
