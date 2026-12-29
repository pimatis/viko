import { describe, expect, test } from 'bun:test';
import {
	clampDenoiseStrength,
	denoise,
	isolateVoice,
	isAudioEnhanceActive,
	processAudioChannels,
	sanitizeClipAudioEnhance,
	type ClipAudioEnhance
} from './enhance';

const SAMPLE_RATE = 48000;

function createRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 0xffffffff;
	};
}

function rms(samples: Float32Array, start = 0, end = samples.length): number {
	let sum = 0;
	const from = Math.max(0, start);
	const to = Math.min(samples.length, end);
	for (let i = from; i < to; i += 1) sum += samples[i] * samples[i];
	return Math.sqrt(sum / Math.max(1, to - from));
}

function toneDftMagnitude(
	samples: Float32Array,
	frequency: number,
	sampleRate: number,
	start = 0,
	end = samples.length
): number {
	let re = 0;
	let im = 0;
	const count = Math.max(0, Math.min(samples.length, end) - Math.max(0, start));
	for (let i = 0; i < count; i += 1) {
		const angle = (2 * Math.PI * frequency * (start + i)) / sampleRate;
		re += samples[start + i] * Math.cos(angle);
		im -= samples[start + i] * Math.sin(angle);
	}
	return (2 * Math.hypot(re, im)) / Math.max(1, count);
}

function correlation(a: Float32Array, b: Float32Array, start: number, end: number): number {
	let sumAB = 0;
	let sumAA = 0;
	let sumBB = 0;
	for (let i = start; i < end; i += 1) {
		sumAB += a[i] * b[i];
		sumAA += a[i] * a[i];
		sumBB += b[i] * b[i];
	}
	if (sumAA <= 0 || sumBB <= 0) return 0;
	return sumAB / Math.sqrt(sumAA * sumBB);
}

function createSpeechLike(seconds: number, sampleRate: number): Float32Array {
	const length = Math.floor(seconds * sampleRate);
	const output = new Float32Array(length);
	const partials = [
		[180, 0.16],
		[360, 0.12],
		[720, 0.1],
		[1440, 0.07],
		[2160, 0.05]
	];
	for (let i = 0; i < length; i += 1) {
		const time = i / sampleRate;
		// active speech with noise-only gaps at 0.6-1.0s and 1.6-2.0s
		const inSpeech = time < 0.6 || (time >= 1.0 && time < 1.6);
		if (!inSpeech) continue;
		let sample = 0;
		for (const [frequency, amplitude] of partials) {
			sample += amplitude * Math.sin(2 * Math.PI * frequency * time);
		}
		// gentle envelope so the source is not a steady drone
		const envelope = 0.75 + 0.25 * Math.sin(2 * Math.PI * 3 * time);
		output[i] = sample * envelope;
	}
	return output;
}

function mixNoise(signal: Float32Array, noiseLevel: number, seed: number): {
	mixed: Float32Array;
	noise: Float32Array;
} {
	const rng = createRng(seed);
	const mixed = new Float32Array(signal.length);
	const noise = new Float32Array(signal.length);
	for (let i = 0; i < signal.length; i += 1) {
		// uniform noise scaled to roughly the requested RMS
		const value = (rng() * 2 - 1) * noiseLevel * Math.sqrt(3);
		noise[i] = value;
		mixed[i] = signal[i] + value;
	}
	return { mixed, noise };
}

describe('denoise', () => {
	test('reduces broadband noise while keeping the speech-like signal', () => {
		const clean = createSpeechLike(2, SAMPLE_RATE);
		const { mixed } = mixNoise(clean, 0.06, 7);
		const original = new Float32Array(mixed);
		const output = denoise(mixed, SAMPLE_RATE, 80);

		expect(output).not.toBe(mixed);
		expect(Array.from(mixed)).toEqual(Array.from(original));
		expect(output.length).toBe(mixed.length);

		const gapStart = Math.floor(0.66 * SAMPLE_RATE);
		const gapEnd = Math.floor(0.94 * SAMPLE_RATE);
		const noiseBefore = rms(mixed, gapStart, gapEnd);
		const noiseAfter = rms(output, gapStart, gapEnd);
		expect(noiseAfter).toBeLessThan(noiseBefore * 0.45);

		const speechStart = Math.floor(0.1 * SAMPLE_RATE);
		const speechEnd = Math.floor(0.55 * SAMPLE_RATE);
		const cleanRms = rms(clean, speechStart, speechEnd);
		const outputRms = rms(output, speechStart, speechEnd);
		expect(outputRms).toBeGreaterThan(cleanRms * 0.75);
		expect(outputRms).toBeLessThan(cleanRms * 1.15);
		expect(correlation(clean, output, speechStart, speechEnd)).toBeGreaterThan(0.85);
	});

	test('handles stereo channels independently without mutating the input', () => {
		const leftClean = createSpeechLike(1.4, SAMPLE_RATE);
		const rightClean = createSpeechLike(1.4, SAMPLE_RATE);
		const leftMixed = mixNoise(leftClean, 0.05, 11).mixed;
		const rightMixed = mixNoise(rightClean, 0.05, 23).mixed;
		const leftSnapshot = new Float32Array(leftMixed);
		const rightSnapshot = new Float32Array(rightMixed);

		const output = denoise([leftMixed, rightMixed], SAMPLE_RATE, 70);
		expect(output).toHaveLength(2);
		expect(Array.from(leftMixed)).toEqual(Array.from(leftSnapshot));
		expect(Array.from(rightMixed)).toEqual(Array.from(rightSnapshot));

		const gapStart = Math.floor(0.66 * SAMPLE_RATE);
		const gapEnd = Math.floor(0.94 * SAMPLE_RATE);
		for (let channel = 0; channel < 2; channel += 1) {
			const before = channel === 0 ? leftMixed : rightMixed;
			expect(rms(output[channel], gapStart, gapEnd)).toBeLessThan(
				rms(before, gapStart, gapEnd) * 0.5
			);
		}
	});

	test('empty and silent inputs stay finite and do not blow up', () => {
		const empty = denoise(new Float32Array(0), SAMPLE_RATE, 100);
		expect(empty.length).toBe(0);

		const silent = new Float32Array(SAMPLE_RATE / 4);
		const output = denoise(silent, SAMPLE_RATE, 100);
		expect(output.length).toBe(silent.length);
		let maxAbs = 0;
		for (const sample of output) {
			expect(Number.isFinite(sample)).toBe(true);
			maxAbs = Math.max(maxAbs, Math.abs(sample));
		}
		expect(maxAbs).toBeLessThan(1e-6);

		// zero strength is a transparent copy
		const copyInput = new Float32Array([0.1, -0.2, 0.3]);
		const copy = denoise(copyInput, SAMPLE_RATE, 0);
		expect(Array.from(copy)).toEqual(Array.from(copyInput));
		expect(copy).not.toBe(copyInput);
	});
});

describe('isolateVoice', () => {
	test('attenuates rumble, out-of-band hiss and side-channel noise while keeping centre speech', () => {
		const length = SAMPLE_RATE;
		const left = new Float32Array(length);
		const right = new Float32Array(length);
		const rng = createRng(99);
		let sideSquares = 0;
		for (let i = 0; i < length; i += 1) {
			const time = i / SAMPLE_RATE;
			const speech =
				0.3 * Math.sin(2 * Math.PI * 440 * time) +
				0.22 * Math.sin(2 * Math.PI * 1000 * time) +
				0.1 * Math.sin(2 * Math.PI * 2500 * time);
			const rumble = 0.3 * Math.sin(2 * Math.PI * 35 * time);
			const hiss = 0.25 * Math.sin(2 * Math.PI * 15000 * time);
			const side = (rng() * 2 - 1) * 0.2;
			sideSquares += side * side;
			left[i] = speech + rumble + hiss + side;
			right[i] = speech + rumble + hiss - side;
		}
		const leftSnapshot = new Float32Array(left);
		const rightSnapshot = new Float32Array(right);
		const output = isolateVoice([left, right], SAMPLE_RATE);
		expect(output).toHaveLength(2);
		expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
		expect(Array.from(right)).toEqual(Array.from(rightSnapshot));

		const outLeft = output[0];
		const outRight = output[1];
		for (const sample of [...outLeft, ...outRight]) {
			expect(Number.isFinite(sample)).toBe(true);
		}

		// low-frequency rumble below the high-pass cutoff is strongly reduced
		const inputRumble = toneDftMagnitude(left, 35, SAMPLE_RATE);
		const outputRumble = toneDftMagnitude(outLeft, 35, SAMPLE_RATE);
		expect(outputRumble).toBeLessThan(inputRumble * 0.2);

		// 15 kHz hiss above the low-pass cutoff is strongly reduced
		const inputHiss = toneDftMagnitude(left, 15000, SAMPLE_RATE);
		const outputHiss = toneDftMagnitude(outLeft, 15000, SAMPLE_RATE);
		expect(outputHiss).toBeLessThan(inputHiss * 0.3);

		// side channel (L-R)/2 noise is attenuated by the mid/side emphasis
		const inputSide = new Float32Array(length);
		const outputSide = new Float32Array(length);
		for (let i = 0; i < length; i += 1) {
			inputSide[i] = (left[i] - right[i]) * 0.5;
			outputSide[i] = (outLeft[i] - outRight[i]) * 0.5;
		}
		expect(rms(outputSide)).toBeLessThan(rms(inputSide) * 0.5);
		expect(rms(inputSide)).toBeCloseTo(Math.sqrt(sideSquares / length), 1);

		// centre speech around 1 kHz survives
		const inputSpeechTone = toneDftMagnitude(left, 1000, SAMPLE_RATE);
		const outputMid = new Float32Array(length);
		for (let i = 0; i < length; i += 1) outputMid[i] = (outLeft[i] + outRight[i]) * 0.5;
		const outputSpeechTone = toneDftMagnitude(outputMid, 1000, SAMPLE_RATE);
		expect(outputSpeechTone).toBeGreaterThan(inputSpeechTone * 0.6);
	});

	test('handles mono, empty and silent inputs without NaN', () => {
		const emptyMono = isolateVoice(new Float32Array(0), SAMPLE_RATE);
		expect(emptyMono.length).toBe(0);

		const silentStereo = [new Float32Array(2048), new Float32Array(2048)];
		const output = isolateVoice(silentStereo, SAMPLE_RATE);
		expect(output).toHaveLength(2);
		for (const channel of output) {
			for (const sample of channel) {
				expect(Number.isFinite(sample)).toBe(true);
				expect(Math.abs(sample)).toBeLessThan(1e-6);
			}
		}

		const mono = new Float32Array(SAMPLE_RATE / 2);
		for (let i = 0; i < mono.length; i += 1) {
			mono[i] = 0.2 * Math.sin((2 * Math.PI * 500 * i) / SAMPLE_RATE);
		}
		const monoOutput = isolateVoice(mono, SAMPLE_RATE);
		expect(monoOutput).not.toBe(mono);
		expect(monoOutput.length).toBe(mono.length);
		for (const sample of monoOutput) expect(Number.isFinite(sample)).toBe(true);
	});
});

describe('clip audio enhance settings', () => {
	test('sanitizes persisted settings and clamps strength to 0-100', () => {
		expect(sanitizeClipAudioEnhance(null)).toBeUndefined();
		expect(sanitizeClipAudioEnhance('nope')).toBeUndefined();
		expect(sanitizeClipAudioEnhance({})).toBeUndefined();
		expect(sanitizeClipAudioEnhance({ denoise: true, denoiseStrength: 400, isolateVoice: false })).toEqual({
			denoise: true,
			denoiseStrength: 100,
			isolateVoice: false
		});
		expect(sanitizeClipAudioEnhance({ denoise: false, denoiseStrength: -20, isolateVoice: true })).toEqual({
			denoise: false,
			denoiseStrength: 0,
			isolateVoice: true
		});
		expect(sanitizeClipAudioEnhance({ isolateVoice: true })).toEqual({
			denoise: false,
			denoiseStrength: 60,
			isolateVoice: true
		});
		expect(clampDenoiseStrength(Number.NaN)).toBe(60);
	});

	test('processAudioChannels copies input and applies only enabled stages', () => {
		const input = new Float32Array(2048);
		for (let i = 0; i < input.length; i += 1) {
			input[i] = 0.2 * Math.sin((2 * Math.PI * 300 * i) / SAMPLE_RATE);
		}
		const snapshot = new Float32Array(input);
		const off: ClipAudioEnhance = { denoise: false, denoiseStrength: 80, isolateVoice: false };
		expect(isAudioEnhanceActive(off)).toBe(false);
		const passive = processAudioChannels([input], SAMPLE_RATE, off);
		expect(passive[0]).not.toBe(input);
		expect(Array.from(passive[0])).toEqual(Array.from(snapshot));
		expect(Array.from(input)).toEqual(Array.from(snapshot));

		const active: ClipAudioEnhance = { denoise: true, denoiseStrength: 80, isolateVoice: true };
		expect(isAudioEnhanceActive(active)).toBe(true);
		const processed = processAudioChannels([input], SAMPLE_RATE, active);
		expect(processed).toHaveLength(1);
		expect(processed[0].length).toBe(input.length);
		for (const sample of processed[0]) expect(Number.isFinite(sample)).toBe(true);
	});
});
