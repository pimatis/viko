/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { detectBeatsFromSamples, mapBeatsToClip, snapTimesToFrames } from './beat-detect';

const SAMPLE_RATE = 44100;

// synthesize a short decaying tick at every beat position
function createClickTrain(bpm: number, seconds: number, startOffset = 0.25): Float32Array {
	const samples = new Float32Array(Math.round(SAMPLE_RATE * seconds));
	const period = 60 / bpm;
	const clickLength = Math.round(SAMPLE_RATE * 0.02);
	for (let beat = startOffset; beat < seconds - 0.05; beat += period) {
		const start = Math.round(beat * SAMPLE_RATE);
		for (let index = 0; index < clickLength && start + index < samples.length; index += 1) {
			const decay = Math.exp(-index / (SAMPLE_RATE * 0.004));
			const tone = Math.sin((2 * Math.PI * 1000 * index) / SAMPLE_RATE);
			samples[start + index] += 0.8 * decay * tone;
		}
	}
	return samples;
}

describe('detectBeatsFromSamples', () => {
	test('finds a 120 BPM click train within two BPM and frame tolerance', () => {
		const seconds = 8;
		const startOffset = 0.25;
		const samples = createClickTrain(120, seconds, startOffset);
		const result = detectBeatsFromSamples(samples, SAMPLE_RATE);
		expect(result.status).toBe('ok');
		expect(Math.abs(result.bpm - 120)).toBeLessThanOrEqual(2);
		expect(result.beats.length).toBe(16);
		const expected = Array.from(
			{ length: 16 },
			(_, index) => startOffset + index * 0.5
		);
		const frameTolerance = 1 / 30;
		for (const time of expected) {
			const closest = Math.min(...result.beats.map((beat) => Math.abs(beat - time)));
			expect(closest).toBeLessThanOrEqual(frameTolerance);
		}
	});

	test('reports a completely silent buffer with no beats', () => {
		const samples = new Float32Array(SAMPLE_RATE * 4);
		const result = detectBeatsFromSamples(samples, SAMPLE_RATE);
		expect(result.status).toBe('silent');
		expect(result.beats).toEqual([]);
		expect(result.bpm).toBe(0);
	});

	test('reports steady audio without onsets as no beats', () => {
		const samples = new Float32Array(SAMPLE_RATE * 3);
		for (let index = 0; index < samples.length; index += 1) {
			samples[index] = 0.2 * Math.sin((2 * Math.PI * 440 * index) / SAMPLE_RATE);
		}
		const result = detectBeatsFromSamples(samples, SAMPLE_RATE);
		expect(result.status).toBe('no-beats');
		expect(result.beats).toEqual([]);
	});
});

describe('beat mapping', () => {
	test('snaps times to project frames and removes duplicates', () => {
		expect(snapTimesToFrames([0.01, 0.5, 0.5001, 1.02], 30)).toEqual([0, 0.5, 31 / 30]);
	});

	test('maps source beats into a trimmed, sped-up clip window and snaps frames', () => {
		const mapped = mapBeatsToClip(
			[0.5, 1.0, 1.5, 2.0, 2.5, 3.0],
			{ startTime: 4, duration: 1, sourceStart: 1, speed: 2 },
			30
		);
		expect(mapped).toEqual([4, 128 / 30, 4.5, 143 / 30, 5]);
	});
});
