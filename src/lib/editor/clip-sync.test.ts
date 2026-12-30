/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	computeEnergyEnvelope,
	correlateEnvelopes,
	estimateAudioLag,
	extractClipAudioWindow,
	MIN_CLIP_SYNC_CONFIDENCE
} from './clip-sync';

// short tone bursts with silence between them make a distinctive energy pattern
function createToneBursts(
	seconds: number,
	times: number[],
	sampleRate: number,
	frequency = 880
): Float32Array {
	const samples = new Float32Array(Math.round(seconds * sampleRate));
	const burstLength = Math.round(0.06 * sampleRate);
	for (const time of times) {
		const start = Math.round(time * sampleRate);
		if (start < 0 || start >= samples.length) continue;
		for (let index = 0; index < burstLength && start + index < samples.length; index += 1) {
			const fade = Math.min(1, index / (sampleRate * 0.005));
			const endFade = Math.min(1, (burstLength - index) / (sampleRate * 0.005));
			samples[start + index] +=
				0.8 * fade * endFade * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
		}
	}
	return samples;
}

function shifted(times: number[], delta: number): number[] {
	return times.map((time) => time + delta);
}

const SAMPLE_RATE = 44_100;
const REFERENCE_TIMES = [1.2, 1.7, 2.2, 2.9, 3.5, 4.2, 4.9];

describe('estimateAudioLag', () => {
	test('finds a 0.5 s advance and a 1.2 s delay, including negative lag', () => {
		const reference = createToneBursts(7, REFERENCE_TIMES, SAMPLE_RATE);
		// target sound happens 0.5 s earlier in its source: move target later
		const advanced = createToneBursts(7, shifted(REFERENCE_TIMES, -0.5), SAMPLE_RATE);
		const positive = estimateAudioLag(reference, SAMPLE_RATE, advanced, SAMPLE_RATE);
		expect(positive.status).toBe('ok');
		expect(positive.lagSeconds).toBeGreaterThan(0);
		expect(Math.abs(positive.lagSeconds - 0.5)).toBeLessThanOrEqual(0.06);
		expect(positive.confidence).toBeGreaterThan(0.85);

		// target sound happens 1.2 s later in its source: move target earlier
		const delayed = createToneBursts(8, shifted(REFERENCE_TIMES, 1.2), SAMPLE_RATE);
		const negative = estimateAudioLag(reference, SAMPLE_RATE, delayed, SAMPLE_RATE);
		expect(negative.status).toBe('ok');
		expect(negative.lagSeconds).toBeLessThan(0);
		expect(Math.abs(negative.lagSeconds - -1.2)).toBeLessThanOrEqual(0.06);
		expect(negative.confidence).toBeGreaterThan(0.85);
	});

	test('handles reference and target with different sample rates', () => {
		const reference = createToneBursts(6, REFERENCE_TIMES, 44_100);
		const target = createToneBursts(6, shifted(REFERENCE_TIMES, -0.8), 48_000);
		const result = estimateAudioLag(reference, 44_100, target, 48_000);
		expect(result.status).toBe('ok');
		expect(Math.abs(result.lagSeconds - 0.8)).toBeLessThanOrEqual(0.06);
	});

	test('reports silent and too-short inputs as low confidence', () => {
		const silent = new Float32Array(Math.round(2 * SAMPLE_RATE));
		const reference = createToneBursts(2, [0.4, 1.2], SAMPLE_RATE);
		const silentResult = estimateAudioLag(reference, SAMPLE_RATE, silent, SAMPLE_RATE);
		expect(silentResult.status).toBe('silent');
		expect(silentResult.confidence).toBe(0);

		const short = new Float32Array(Math.round(0.05 * SAMPLE_RATE));
		const shortResult = estimateAudioLag(reference, SAMPLE_RATE, short, SAMPLE_RATE);
		expect(shortResult.status).toBe('too-short');
		expect(shortResult.confidence).toBe(0);

		const emptyResult = estimateAudioLag(
			new Float32Array(0),
			SAMPLE_RATE,
			new Float32Array(0),
			SAMPLE_RATE
		);
		expect(emptyResult.status).toBe('too-short');
	});

	test('gives low confidence for unrelated noise and steady tones', () => {
		const reference = createToneBursts(4, [0.5, 1.1, 1.7, 2.3, 3.0], SAMPLE_RATE);
		let seed = 123456789;
		const noise = new Float32Array(Math.round(4 * SAMPLE_RATE));
		for (let index = 0; index < noise.length; index += 1) {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			noise[index] = (seed / 0xffffffff - 0.5) * 0.4;
		}
		const noiseResult = estimateAudioLag(reference, SAMPLE_RATE, noise, SAMPLE_RATE);
		expect(noiseResult.confidence).toBeLessThan(MIN_CLIP_SYNC_CONFIDENCE);
		expect(noiseResult.status).toBe('low-confidence');

		const steady = new Float32Array(Math.round(2 * SAMPLE_RATE));
		for (let index = 0; index < steady.length; index += 1) {
			steady[index] = 0.3 * Math.sin((2 * Math.PI * 440 * index) / SAMPLE_RATE);
		}
		const steadyResult = estimateAudioLag(reference, SAMPLE_RATE, steady, SAMPLE_RATE);
		expect(steadyResult.confidence).toBeLessThan(MIN_CLIP_SYNC_CONFIDENCE);
		expect(steadyResult.status).toBe('low-confidence');
	});

	test('does not produce NaN for non-finite samples or invalid rates', () => {
		const samples = createToneBursts(2, [0.3, 0.8, 1.3], SAMPLE_RATE);
		samples[100] = Number.NaN;
		samples[2000] = Number.POSITIVE_INFINITY;
		samples[3000] = Number.NEGATIVE_INFINITY;
		const envelope = computeEnergyEnvelope(samples, SAMPLE_RATE);
		expect(Number.isFinite(envelope.peakRms)).toBe(true);
		expect([...envelope.values].every((value) => Number.isFinite(value))).toBe(true);
		const lag = estimateAudioLag(samples, 0, samples, -1);
		expect(Number.isFinite(lag.lagSeconds)).toBe(true);
		expect(Number.isFinite(lag.confidence)).toBe(true);
		expect(lag.status).toBe('ok');
		expect(Math.abs(lag.lagSeconds)).toBeLessThanOrEqual(0.02);
	});
});

describe('correlateEnvelopes and clip windows', () => {
	test('correlates already-built envelopes at frame resolution', () => {
		const reference = new Float32Array(100);
		const target = new Float32Array(100);
		for (const frame of [10, 25, 40, 70]) {
			for (let offset = 0; offset < 3; offset += 1) {
				reference[frame + offset] = 4;
				target[frame + offset + 15] = 4;
			}
		}
		const result = correlateEnvelopes(reference, target, 50);
		expect(result.status).toBe('ok');
		// target features sit 15 frames later, so the target clip moves earlier
		expect(result.lagFrames).toBe(-15);
		expect(result.lagSeconds).toBeCloseTo(-0.3, 5);
	});

	test('extracts sourceStart, speed and reversed windows in timeline time', () => {
		const sampleRate = 1000;
		const samples = new Float32Array(4000);
		for (let index = 0; index < samples.length; index += 1) {
			samples[index] = index / 1000;
		}
		const forward = extractClipAudioWindow(samples, sampleRate, {
			sourceStart: 0.5,
			sourceDuration: 1,
			timelineDuration: 0.5
		});
		expect(forward.length).toBe(500);
		// speed 2: the 1 s source window is squeezed into 0.5 s of timeline time
		expect(forward[0]).toBeCloseTo(0.5, 3);
		expect(forward[250]).toBeCloseTo(1.0, 3);

		const reversed = extractClipAudioWindow(samples, sampleRate, {
			sourceStart: 0.5,
			sourceDuration: 0.5,
			timelineDuration: 0.5,
			reversed: true
		});
		expect(reversed[0]).toBeGreaterThan(reversed[reversed.length - 1]);

		const empty = extractClipAudioWindow(samples, sampleRate, {
			sourceStart: 10,
			sourceDuration: 1,
			timelineDuration: 1
		});
		expect(empty.length).toBe(0);
	});
});
