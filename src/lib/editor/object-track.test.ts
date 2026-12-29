/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	buildPositionKeyframes,
	trackMotion,
	type GrayFrame,
	type MotionPathSample
} from './object-track';

const WIDTH = 80;
const HEIGHT = 60;

type Square = { x: number; y: number; size: number; value: number };

function createFrame(square: Square | null, noise?: (x: number, y: number) => number): GrayFrame {
	const data = new Uint8Array(WIDTH * HEIGHT);
	for (let y = 0; y < HEIGHT; y += 1) {
		for (let x = 0; x < WIDTH; x += 1) {
			let value = 20;
			if (
				square &&
				x >= square.x &&
				x < square.x + square.size &&
				y >= square.y &&
				y < square.y + square.size
			) {
				value = square.value;
			}
			if (noise) value = Math.max(0, Math.min(255, value + noise(x, y)));
			data[y * WIDTH + x] = value;
		}
	}
	return { width: WIDTH, height: HEIGHT, data };
}

function nextRandom(state: number): number {
	state = (state + 0x6d2b79f5) >>> 0;
	let value = state;
	value = Math.imul(value ^ (value >>> 15), value | 1);
	value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
	return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function createSeededNoise(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		return nextRandom(state) * 2 - 1;
	};
}

describe('trackMotion', () => {
	test('finds a known right and up translation within tolerance', () => {
		const stepX = 4;
		const stepY = -2;
		const frames: GrayFrame[] = [];
		for (let index = 0; index < 9; index += 1) {
			frames.push(
				createFrame({
					x: 10 + index * stepX,
					y: 34 + index * stepY,
					size: 14,
					value: 235
				})
			);
		}

		const result = trackMotion(frames);
		expect(result.hasMotion).toBe(true);
		expect(result.samples).toHaveLength(frames.length);
		expect(result.samples[0]).toEqual({ index: 0, x: 0, y: 0 });

		const expectedX = ((frames.length - 1) * stepX * 100) / WIDTH;
		const expectedY = ((frames.length - 1) * stepY * 100) / HEIGHT;
		const last = result.samples[result.samples.length - 1];
		expect(Math.abs(last.x - expectedX)).toBeLessThan(2);
		expect(Math.abs(last.y - expectedY)).toBeLessThan(2);
		// the path keeps moving right and up instead of oscillating
		for (let index = 1; index < result.samples.length; index += 1) {
			expect(result.samples[index].x).toBeGreaterThanOrEqual(result.samples[index - 1].x - 1e-6);
			expect(result.samples[index].y).toBeLessThanOrEqual(result.samples[index - 1].y + 1e-6);
		}
	});

	test('keeps tracking a moving object through moderate noise', () => {
		const frames: GrayFrame[] = [];
		for (let index = 0; index < 9; index += 1) {
			const noise = createSeededNoise(200 + index);
			frames.push(
				createFrame(
					{ x: 8 + index * 4, y: 34 - index * 2, size: 14, value: 235 },
					() => noise() * 9
				)
			);
		}
		const result = trackMotion(frames);
		expect(result.hasMotion).toBe(true);
		const last = result.samples[result.samples.length - 1];
		expect(Math.abs(last.x - (8 * 4 * 100) / WIDTH)).toBeLessThan(3);
		expect(Math.abs(last.y - (8 * -2 * 100) / HEIGHT)).toBeLessThan(3);
	});

	test('reports almost no motion on a static scene', () => {
		const frame = createFrame({ x: 28, y: 18, size: 18, value: 240 });
		const frames = Array.from({ length: 6 }, () => frame);
		const result = trackMotion(frames);
		expect(result.hasMotion).toBe(false);
		expect(result.motion).toBeLessThan(0.01);
		for (const sample of result.samples) {
			expect(Math.abs(sample.x)).toBeLessThan(0.01);
			expect(Math.abs(sample.y)).toBeLessThan(0.01);
		}
	});

	test('keeps noisy static frames near zero', () => {
		const frames: GrayFrame[] = [];
		for (let index = 0; index < 8; index += 1) {
			const noise = createSeededNoise(100 + index);
			frames.push(createFrame({ x: 30, y: 20, size: 16, value: 220 }, (x, y) => noise() * 9));
		}
		const result = trackMotion(frames);
		expect(result.motion).toBeLessThan(2);
	});

	test('suppresses a single glitch frame and caps acceleration', () => {
		const frames: GrayFrame[] = [];
		for (let index = 0; index < 9; index += 1) {
			const offset = index === 4 ? 30 : 0;
			frames.push(createFrame({ x: 12 + offset, y: 20, size: 14, value: 235 }));
		}
		const result = trackMotion(frames, { maxStepPercent: 4, maxAccelPercent: 1.5 });
		for (let index = 1; index < result.samples.length; index += 1) {
			const deltaX = Math.abs(result.samples[index].x - result.samples[index - 1].x);
			const deltaY = Math.abs(result.samples[index].y - result.samples[index - 1].y);
			expect(deltaX).toBeLessThanOrEqual(1.5001);
			expect(deltaY).toBeLessThanOrEqual(1.5001);
		}
		expect(result.motion).toBeLessThan(4);
		expect(Math.abs(result.samples[result.samples.length - 1].x)).toBeLessThan(1);
	});

	test('bounds acceleration on incoherent noise frames', () => {
		const frames: GrayFrame[] = [];
		let state = 7;
		for (let index = 0; index < 10; index += 1) {
			const data = new Uint8Array(WIDTH * HEIGHT);
			for (let pixel = 0; pixel < data.length; pixel += 1) {
				state = (state + 0x6d2b79f5) >>> 0;
				data[pixel] = Math.floor(nextRandom(state) * 256);
			}
			frames.push({ width: WIDTH, height: HEIGHT, data });
		}
		const result = trackMotion(frames, { maxAccelPercent: 1.5 });
		// acceleration limit bounds the change of velocity between samples
		for (let index = 2; index < result.samples.length; index += 1) {
			const previousVelocityX = result.samples[index - 1].x - result.samples[index - 2].x;
			const velocityX = result.samples[index].x - result.samples[index - 1].x;
			const previousVelocityY = result.samples[index - 1].y - result.samples[index - 2].y;
			const velocityY = result.samples[index].y - result.samples[index - 1].y;
			expect(Math.abs(velocityX - previousVelocityX)).toBeLessThanOrEqual(1.5 + 1e-6);
			expect(Math.abs(velocityY - previousVelocityY)).toBeLessThanOrEqual(1.5 + 1e-6);
		}
	});

	test('handles empty, single-frame and mismatched inputs safely', () => {
		expect(trackMotion([])).toEqual({ samples: [], motion: 0, hasMotion: false });
		const single = trackMotion([createFrame(null)]);
		expect(single.samples).toEqual([{ index: 0, x: 0, y: 0 }]);
		expect(single.hasMotion).toBe(false);

		const small: GrayFrame = { width: 10, height: 10, data: new Uint8Array(100).fill(120) };
		const large: GrayFrame = { width: 20, height: 20, data: new Uint8Array(400).fill(200) };
		const mismatch = trackMotion([small, large, small]);
		expect(mismatch.samples.every((sample) => sample.x === 0 && sample.y === 0)).toBe(true);
	});
});

describe('buildPositionKeyframes', () => {
	const path: MotionPathSample[] = [
		{ time: 0, x: 0, y: 0 },
		{ time: 1, x: 5, y: -2 },
		{ time: 2, x: 10, y: -4 },
		{ time: 3, x: 15, y: -6 }
	];

	function series(keyframes: ReturnType<typeof buildPositionKeyframes>, property: 'x' | 'y') {
		return keyframes
			.filter((keyframe) => keyframe.property === property)
			.sort((left, right) => left.time - right.time);
	}

	test('scales by strength and applies the base transform', () => {
		const keyframes = buildPositionKeyframes(path, {
			clipDuration: 4,
			baseX: 50,
			baseY: 50,
			strength: 0.5,
			frameRate: 30
		});
		const xFrames = series(keyframes, 'x');
		const yFrames = series(keyframes, 'y');
		expect(xFrames[0]).toMatchObject({ time: 0, value: 50, easing: 'linear' });
		expect(xFrames[1]).toMatchObject({ time: 1, value: 52.5 });
		expect(xFrames[2]).toMatchObject({ time: 2, value: 55 });
		expect(yFrames[2]).toMatchObject({ time: 2, value: 48 });
		// target longer than the reference path holds the last offset
		expect(xFrames[xFrames.length - 1]).toMatchObject({ time: 4, value: 57.5 });
		expect(yFrames[yFrames.length - 1]).toMatchObject({ time: 4, value: 47 });
	});

	test('uses only the first part of the path when the target is shorter', () => {
		const keyframes = buildPositionKeyframes(path, {
			clipDuration: 2.5,
			baseX: 50,
			baseY: 50,
			frameRate: 30
		});
		const xFrames = series(keyframes, 'x');
		expect(xFrames[xFrames.length - 1]?.time).toBe(2.5);
		// interpolated halfway between 10 at t=2 and 15 at t=3
		expect(xFrames[xFrames.length - 1]?.value).toBeCloseTo(62.5, 5);
		expect(xFrames.every((frame) => frame.time <= 2.5)).toBe(true);
	});

	test('collapses a static path to two keyframes per axis', () => {
		const staticPath: MotionPathSample[] = [
			{ time: 0, x: 0, y: 0 },
			{ time: 0.5, x: 0.02, y: -0.01 },
			{ time: 1, x: 0, y: 0.03 }
		];
		const keyframes = buildPositionKeyframes(staticPath, {
			clipDuration: 1,
			baseX: 40,
			baseY: 60,
			frameRate: 30
		});
		expect(series(keyframes, 'x')).toHaveLength(2);
		expect(series(keyframes, 'y')).toHaveLength(2);
		expect(series(keyframes, 'x').every((frame) => frame.value === 40)).toBe(true);
		expect(series(keyframes, 'y').every((frame) => frame.value === 60)).toBe(true);
	});

	test('returns no keyframes for empty input or a zero duration', () => {
		expect(buildPositionKeyframes([], { clipDuration: 2, baseX: 50, baseY: 50 })).toEqual([]);
		expect(buildPositionKeyframes(path, { clipDuration: 0, baseX: 50, baseY: 50 })).toEqual([]);
	});
});
