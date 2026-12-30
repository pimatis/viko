/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	formatRulerFrames,
	formatRulerLabel,
	formatRulerSeconds,
	formatRulerTimecode,
	getRulerStep,
	nextRulerDisplayMode,
	RULER_DISPLAY_MODES,
	type RulerDisplayMode
} from './timeline-ruler';

const FRAME_RATES = [24, 25, 30, 50, 60] as const;

describe('ruler label formatting', () => {
	test('formats frames as timecode with the project frame rate rollover', () => {
		expect(formatRulerTimecode(1812, 24)).toBe('00:01:15:12');
		expect(formatRulerTimecode(0, 30)).toBe('00:00:00:00');
		expect(formatRulerTimecode(30, 30)).toBe('00:00:01:00');
		expect(formatRulerTimecode(59, 60)).toBe('00:00:00:59');
		expect(formatRulerTimecode(60, 60)).toBe('00:00:01:00');
	});

	test('formats frames as frame-snapped seconds', () => {
		expect(formatRulerSeconds(30, 24)).toBe('1.25s');
		expect(formatRulerSeconds(45, 30)).toBe('1.5s');
		expect(formatRulerSeconds(25, 25)).toBe('1s');
		expect(formatRulerSeconds(1, 60)).toBe('0.017s');
	});

	test('formats frame numbers directly', () => {
		expect(formatRulerFrames(0)).toBe('0');
		expect(formatRulerFrames(120)).toBe('120');
		expect(formatRulerLabel(120, 'frames', 30)).toBe('120');
	});

	test('keeps timecode frame fields within every supported frame rate', () => {
		for (const fps of FRAME_RATES) {
			const lastFrame = formatRulerTimecode(fps * 3661 + fps - 1, fps);
			expect(lastFrame).toBe(`01:01:01:${String(fps - 1).padStart(2, '0')}`);
			expect(formatRulerTimecode(fps, fps)).toBe('00:00:01:00');
		}
	});

	test('offsets timecode labels by the project start frame without changing other modes', () => {
		const startFrame = 30 * 3600;
		expect(formatRulerTimecode(0, 30, startFrame)).toBe('01:00:00:00');
		expect(formatRulerTimecode(30, 30, startFrame)).toBe('01:00:01:00');
		expect(formatRulerLabel(30, 'timecode', 30, startFrame)).toBe('01:00:01:00');
		expect(formatRulerLabel(30, 'seconds', 30, startFrame)).toBe('1s');
		expect(formatRulerLabel(30, 'frames', 30, startFrame)).toBe('30');
		expect(formatRulerTimecode(30, 30)).toBe(formatRulerTimecode(30, 30, 0));
	});
});

describe('ruler step selection', () => {
	test('aligns intervals to whole frames and keeps labels apart at every zoom', () => {
		const zooms = [5, 10, 20, 50, 100];
		for (const mode of RULER_DISPLAY_MODES) {
			for (const fps of FRAME_RATES) {
				let previousMajor = Infinity;
				for (const pps of zooms) {
					const step = getRulerStep(pps, mode, fps);
					expect(Number.isInteger(step.majorFrames)).toBe(true);
					expect(step.majorFrames).toBeGreaterThan(0);
					expect(step.majorFrames % step.minorFrames).toBe(0);
					expect(step.majorSeconds * pps).toBeGreaterThanOrEqual(46);
					expect(step.majorFrames).toBeLessThanOrEqual(previousMajor);
					previousMajor = step.majorFrames;
				}
			}
		}
	});

	test('uses exact frame-aligned steps per mode at maximum zoom', () => {
		expect(getRulerStep(100, 'timecode', 30)).toMatchObject({
			majorFrames: 30,
			majorSeconds: 1
		});
		expect(getRulerStep(100, 'seconds', 24)).toMatchObject({
			majorFrames: 12,
			majorSeconds: 0.5
		});
		expect(getRulerStep(100, 'seconds', 25)).toMatchObject({
			majorFrames: 25,
			majorSeconds: 1
		});
		expect(getRulerStep(100, 'frames', 30).majorFrames).toBe(20);
	});

	test('widens timecode steps when zoomed out', () => {
		expect(getRulerStep(5, 'timecode', 24)).toMatchObject({
			majorFrames: 480,
			majorSeconds: 20
		});
	});

	test('cycles through every display mode', () => {
		let mode: RulerDisplayMode = 'timecode';
		const seen: RulerDisplayMode[] = [];
		for (let index = 0; index < RULER_DISPLAY_MODES.length; index += 1) {
			seen.push(mode);
			mode = nextRulerDisplayMode(mode);
		}
		expect(seen).toEqual(['timecode', 'seconds', 'frames']);
		expect(mode).toBe('timecode');
	});
});
