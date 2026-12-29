/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_PEAK_LIMITER_CEILING_DB,
	PEAK_LIMITER_MAX_CEILING_DB,
	PEAK_LIMITER_MIN_CEILING_DB,
	normalizePeakLimiterCeilingDb,
	processPeakLimiter
} from './master-limiter';

const SAMPLE_RATE = 48000;

function sine(amplitude: number, frequency: number, seconds: number, phase = 0): Float32Array {
	const length = Math.round(seconds * SAMPLE_RATE);
	const samples = new Float32Array(length);
	for (let index = 0; index < length; index += 1) {
		samples[index] = amplitude * Math.sin((2 * Math.PI * frequency * index) / SAMPLE_RATE + phase);
	}
	return samples;
}

function peakOf(channels: readonly Float32Array[]): number {
	let peak = 0;
	for (const channel of channels) {
		for (const sample of channel) {
			const magnitude = Math.abs(sample);
			if (magnitude > peak) peak = magnitude;
		}
	}
	return peak;
}

function dbToLinear(db: number): number {
	return Math.pow(10, db / 20);
}

describe('master peak limiter', () => {
	test('keeps a hot sine under the ceiling', () => {
		const input = sine(1.6, 440, 0.5);
		const result = processPeakLimiter([input], SAMPLE_RATE, -1);
		expect(result.limited).toBe(true);
		expect(peakOf(result.channels)).toBeLessThanOrEqual(dbToLinear(-1) + 1e-6);
		expect(result.stats.peakReductionDb).toBeGreaterThan(4);
		expect(result.stats.limitedFrames).toBeGreaterThan(0);
	});

	test('limits a superposition of loud tones to different ceilings', () => {
		const a = sine(0.9, 440, 0.4);
		const b = sine(0.9, 660, 0.4, 0.7);
		const input = new Float32Array(a.length);
		for (let index = 0; index < input.length; index += 1) input[index] = a[index] + b[index];
		expect(peakOf([input])).toBeGreaterThan(1);

		const peaks: number[] = [];
		for (const ceilingDb of [-1, -3, -6]) {
			const result = processPeakLimiter([input], SAMPLE_RATE, ceilingDb);
			const ceiling = dbToLinear(ceilingDb);
			const peak = peakOf(result.channels);
			expect(result.limited).toBe(true);
			expect(peak).toBeLessThanOrEqual(ceiling + 1e-6);
			peaks.push(peak);
		}
		expect(peaks[0]).toBeGreaterThan(peaks[1]);
		expect(peaks[1]).toBeGreaterThan(peaks[2]);
	});

	test('leaves a signal already under the ceiling untouched', () => {
		const input = sine(0.5, 440, 0.3);
		const result = processPeakLimiter([input], SAMPLE_RATE, -1);
		expect(result.limited).toBe(false);
		expect(result.channels[0]).toBe(input);
		expect(result.stats.peakReductionDb).toBe(0);
		expect(result.stats.limitedFrames).toBe(0);
		for (let index = 0; index < input.length; index += 1) {
			expect(result.channels[0][index]).toBe(input[index]);
		}
	});

	test('catches inter-sample peaks below the sample ceiling', () => {
		// fs/4 at 45 degrees: samples are 0.707, the true peak is 1.0, above -1 dBFS
		const input = sine(1, SAMPLE_RATE / 4, 0.2, Math.PI / 4);
		expect(peakOf([input])).toBeLessThan(dbToLinear(-1));
		const result = processPeakLimiter([input], SAMPLE_RATE, -1);
		expect(result.limited).toBe(true);
		expect(result.stats.inputPeakDb).toBeGreaterThan(-0.5);
		expect(peakOf(result.channels)).toBeLessThanOrEqual(dbToLinear(-1) + 1e-6);
	});

	test('lookahead attenuates before a transient and release recovers gently', () => {
		const quiet = sine(0.2, 1000, 1.2);
		const input = new Float32Array(quiet);
		const burstStart = Math.round(0.2 * SAMPLE_RATE);
		const burstLength = Math.round(0.004 * SAMPLE_RATE);
		for (let index = 0; index < burstLength; index += 1) {
			const t = index / SAMPLE_RATE;
			input[burstStart + index] += 1.8 * Math.sin(2 * Math.PI * 2000 * t);
		}

		const result = processPeakLimiter([input], SAMPLE_RATE, -1);
		const output = result.channels[0];
		expect(result.limited).toBe(true);
		expect(peakOf([output])).toBeLessThanOrEqual(dbToLinear(-1) + 1e-6);

		// gain starts dropping in the lookahead window before the burst
		let attenuatedBeforeBurst = false;
		for (let index = burstStart - 72; index < burstStart; index += 1) {
			if (
				Math.abs(input[index]) > 1e-4 &&
				Math.abs(output[index]) < Math.abs(input[index]) * 0.999
			) {
				attenuatedBeforeBurst = true;
				break;
			}
		}
		expect(attenuatedBeforeBurst).toBe(true);

		// release is still recovering well after the burst, then returns to unity
		const shortlyAfter = burstStart + burstLength + Math.round(0.1 * SAMPLE_RATE);
		const longAfter = burstStart + burstLength + Math.round(0.6 * SAMPLE_RATE);
		let recoveredRatio = 0;
		for (let index = shortlyAfter; index < shortlyAfter + 480; index += 1) {
			if (Math.abs(input[index]) > 0.05) {
				recoveredRatio = Math.abs(output[index]) / Math.abs(input[index]);
				break;
			}
		}
		expect(recoveredRatio).toBeGreaterThan(0);
		expect(recoveredRatio).toBeLessThan(0.99);
		let finalRatio = 0;
		for (let index = longAfter; index < longAfter + 480; index += 1) {
			if (Math.abs(input[index]) > 0.05) {
				finalRatio = Math.abs(output[index]) / Math.abs(input[index]);
				break;
			}
		}
		expect(finalRatio).toBeGreaterThan(0.999);
	});

	test('sanitises ceiling values to the supported range', () => {
		expect(DEFAULT_PEAK_LIMITER_CEILING_DB).toBe(-1);
		expect(normalizePeakLimiterCeilingDb(undefined)).toBe(-1);
		expect(normalizePeakLimiterCeilingDb(Number.NaN)).toBe(-1);
		expect(normalizePeakLimiterCeilingDb(-20)).toBe(PEAK_LIMITER_MIN_CEILING_DB);
		expect(normalizePeakLimiterCeilingDb(6)).toBe(PEAK_LIMITER_MAX_CEILING_DB);
		expect(normalizePeakLimiterCeilingDb(-3.44)).toBe(-3.4);
	});
});
