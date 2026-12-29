import type { HdrToneMapMode } from './types';

// HDR -> SDR tone mapping for clips whose pixel samples are HLG (Rec.2100 HLG)
// or PQ (SMPTE ST 2084) encoded. The conversion is offline and purely per-pixel:
// decode the transfer function to linear light, scale by the reference white
// (203 nits, BT.2408 diffuse white), convert BT.2020 primaries to sRGB, compress
// highlights with a soft Mobius shoulder, apply a mild saturation balance and
// encode with the sRGB transfer function.

export const HDR_REFERENCE_WHITE_NITS = 203;

// Rec.2100 HLG OETF constants
const HLG_A = 0.17883277;
const HLG_B = 0.28466892;
const HLG_C = 0.55991073;
const HLG_PEAK_NITS = 1000;
const HLG_SYSTEM_GAMMA = 1.2;
// Rec.2020 luma weights used for the HLG OOTF
const HLG_LUMA_R = 0.2627;
const HLG_LUMA_G = 0.678;
const HLG_LUMA_B = 0.0593;

// SMPTE ST 2084 (PQ) constants
const PQ_M1 = 2610 / 16384;
const PQ_M2 = (2523 / 4096) * 128;
const PQ_C1 = 3424 / 4096;
const PQ_C2 = (2413 / 4096) * 32;
const PQ_C3 = (2392 / 4096) * 32;
const PQ_PEAK_NITS = 10000;

// below the knee the tone curve is linear so shadows and midtones stay natural;
// above it a Mobius shoulder rolls highlights smoothly toward 1
const TONE_KNEE = 0.8;
const SATURATION_BALANCE = 1.06;

function clamp01(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(1, Math.max(0, value));
}

// Rec.2100 HLG inverse OETF: signal -> scene linear (0..1 nominal peak)
export function decodeHlgSceneLinear(encoded: number): number {
	const value = clamp01(encoded);
	if (value <= 0.5) return (value * value) / 3;
	return (Math.exp((value - HLG_C) / HLG_A) + HLG_B) / 12;
}

// SMPTE ST 2084 EOTF: signal -> display luminance in nits (0..10000)
export function decodePqToNits(encoded: number): number {
	const signal = clamp01(encoded);
	const signalPow = Math.pow(signal, 1 / PQ_M2);
	const numerator = Math.max(signalPow - PQ_C1, 0);
	const denominator = PQ_C2 - PQ_C3 * signalPow;
	if (denominator <= 0) return 0;
	const linear = Math.pow(numerator / denominator, 1 / PQ_M1);
	return linear * PQ_PEAK_NITS;
}

// sRGB transfer function: linear light (0..1) -> encoded signal (0..1)
export function srgbEncode(linear: number): number {
	const value = clamp01(linear);
	if (value <= 0.0031308) return 12.92 * value;
	return 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

export function toneMapShoulder(value: number): number {
	if (!(value > 0)) return 0;
	if (value <= TONE_KNEE) return value;
	const excess = value - TONE_KNEE;
	return TONE_KNEE + (1 - TONE_KNEE) * (excess / (excess + (1 - TONE_KNEE)));
}

// BT.2020 linear RGB -> BT.709 (sRGB) linear RGB
function rec2020ToSrgbLinear(red: number, green: number, blue: number): [number, number, number] {
	return [
		1.660491 * red - 0.587641 * green - 0.07285 * blue,
		-0.12455 * red + 1.132899 * green - 0.008349 * blue,
		-0.018151 * red - 0.100579 * green + 1.11873 * blue
	];
}

// map encoded HLG RGB samples to linear display luminance in nits (Rec.2020)
function hlgToNits(red: number, green: number, blue: number): [number, number, number] {
	const sceneRed = decodeHlgSceneLinear(red);
	const sceneGreen = decodeHlgSceneLinear(green);
	const sceneBlue = decodeHlgSceneLinear(blue);
	const sceneLuma = HLG_LUMA_R * sceneRed + HLG_LUMA_G * sceneGreen + HLG_LUMA_B * sceneBlue;
	const gain = sceneLuma > 0 ? HLG_PEAK_NITS * Math.pow(sceneLuma, HLG_SYSTEM_GAMMA - 1) : 0;
	return [gain * sceneRed, gain * sceneGreen, gain * sceneBlue];
}

// map encoded PQ RGB samples to linear display luminance in nits (Rec.2020)
function pqToNits(red: number, green: number, blue: number): [number, number, number] {
	return [decodePqToNits(red), decodePqToNits(green), decodePqToNits(blue)];
}

// convert one HDR encoded RGB sample (0..1) to sRGB-encoded SDR RGB (0..1)
export function applyHdrToneMapPixel(
	red: number,
	green: number,
	blue: number,
	mode: HdrToneMapMode
): [number, number, number] {
	const [nitsRed, nitsGreen, nitsBlue] =
		mode === 'pq' ? pqToNits(red, green, blue) : hlgToNits(red, green, blue);
	const scale = 1 / HDR_REFERENCE_WHITE_NITS;
	const [linearRed, linearGreen, linearBlue] = rec2020ToSrgbLinear(
		nitsRed * scale,
		nitsGreen * scale,
		nitsBlue * scale
	);
	let mappedRed = toneMapShoulder(linearRed);
	let mappedGreen = toneMapShoulder(linearGreen);
	let mappedBlue = toneMapShoulder(linearBlue);
	const luma = 0.2126 * mappedRed + 0.7152 * mappedGreen + 0.0722 * mappedBlue;
	mappedRed = clamp01(luma + (mappedRed - luma) * SATURATION_BALANCE);
	mappedGreen = clamp01(luma + (mappedGreen - luma) * SATURATION_BALANCE);
	mappedBlue = clamp01(luma + (mappedBlue - luma) * SATURATION_BALANCE);
	return [srgbEncode(mappedRed), srgbEncode(mappedGreen), srgbEncode(mappedBlue)];
}

export function applyHdrToneMap(imageData: ImageData, mode: HdrToneMapMode): void {
	const data = imageData.data;
	for (let offset = 0; offset < data.length; offset += 4) {
		const [red, green, blue] = applyHdrToneMapPixel(
			data[offset] / 255,
			data[offset + 1] / 255,
			data[offset + 2] / 255,
			mode
		);
		data[offset] = Math.round(red * 255);
		data[offset + 1] = Math.round(green * 255);
		data[offset + 2] = Math.round(blue * 255);
	}
}
