/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_TIMECODE_BURN_IN,
	formatTimecode,
	formatTimecodeAtTime,
	getTimecodeFont,
	getTimecodeFontSize,
	getTimecodeLayout,
	getTimecodeMargin,
	normalizeTimecodeBurnInSettings,
	secondsToFrame,
	TIMECODE_POSITIONS,
	TIMECODE_SIZES
} from './timecode';

const FRAME_RATES = [24, 25, 30, 50, 60] as const;

describe('timecode formatting', () => {
	test('formats zero as 00:00:00:00 at every frame rate', () => {
		for (const fps of FRAME_RATES) {
			expect(formatTimecode(0, fps)).toBe('00:00:00:00');
		}
	});

	test('rolls the frame field over at each project frame rate', () => {
		expect(formatTimecode(23, 24)).toBe('00:00:00:23');
		expect(formatTimecode(24, 24)).toBe('00:00:01:00');
		expect(formatTimecode(24, 25)).toBe('00:00:00:24');
		expect(formatTimecode(25, 25)).toBe('00:00:01:00');
		expect(formatTimecode(29, 30)).toBe('00:00:00:29');
		expect(formatTimecode(30, 30)).toBe('00:00:01:00');
		expect(formatTimecode(49, 50)).toBe('00:00:00:49');
		expect(formatTimecode(50, 50)).toBe('00:00:01:00');
		expect(formatTimecode(59, 60)).toBe('00:00:00:59');
		expect(formatTimecode(60, 60)).toBe('00:00:01:00');
	});

	test('keeps minutes, seconds and hours aligned to each frame rate', () => {
		expect(formatTimecode(1812, 24)).toBe('00:01:15:12');
		expect(formatTimecode(1537, 25)).toBe('00:01:01:12');
		expect(formatTimecode(30 * 60, 30)).toBe('00:01:00:00');
		expect(formatTimecode(5999, 50)).toBe('00:01:59:49');
		expect(formatTimecode(3599, 60)).toBe('00:00:59:59');
		expect(formatTimecode(3600, 60)).toBe('00:01:00:00');
		expect(formatTimecode(24 * 3600, 24)).toBe('01:00:00:00');
	});

	test('handles long durations past 24 and 99 hours', () => {
		expect(formatTimecode(24 * 24 * 3600 + 5 * 24 * 60 + 4 * 24 + 7, 24)).toBe('24:05:04:07');
		expect(formatTimecode(50 * 99 * 3600, 50)).toBe('99:00:00:00');
		expect(formatTimecode(60 * (100 * 3600 + 2 * 60 + 3) + 59, 60)).toBe('100:02:03:59');
	});

	test('treats invalid frame indices and frame rates safely', () => {
		expect(formatTimecode(-12, 30)).toBe('00:00:00:00');
		expect(formatTimecode(Number.NaN, 30)).toBe('00:00:00:00');
		expect(formatTimecode(30, 0)).toBe('00:00:01:00');
	});

	test('snaps timestamps to the nearest frame boundary', () => {
		expect(secondsToFrame(0.49 / 24, 24)).toBe(0);
		expect(secondsToFrame(0.51 / 24, 24)).toBe(1);
		expect(secondsToFrame(23.6 / 24, 24)).toBe(24);
		expect(secondsToFrame(1.49 / 30, 30)).toBe(1);
		expect(secondsToFrame(1.51 / 30, 30)).toBe(2);
		expect(secondsToFrame(-3, 30)).toBe(0);
		expect(secondsToFrame(Number.NaN, 30)).toBe(0);
		expect(formatTimecodeAtTime(0.49 / 24, 24)).toBe('00:00:00:00');
		expect(formatTimecodeAtTime(0.51 / 24, 24)).toBe('00:00:00:01');
		expect(formatTimecodeAtTime(1 - 1e-9, 30)).toBe('00:00:01:00');
		expect(formatTimecodeAtTime(1 + 1e-9, 30)).toBe('00:00:01:00');
		expect(formatTimecodeAtTime(59.4 / 60, 60)).toBe('00:00:00:59');
	});
});

describe('timecode burn-in settings', () => {
	test('defaults to disabled in the bottom-right corner with a background box', () => {
		expect(normalizeTimecodeBurnInSettings(undefined)).toEqual(DEFAULT_TIMECODE_BURN_IN);
		expect(normalizeTimecodeBurnInSettings(null)).toEqual(DEFAULT_TIMECODE_BURN_IN);
		expect(DEFAULT_TIMECODE_BURN_IN).toEqual({
			enabled: false,
			position: 'bottom-right',
			size: 'medium',
			background: true
		});
	});

	test('keeps valid values and rejects invalid ones', () => {
		expect(
			normalizeTimecodeBurnInSettings({
				enabled: true,
				position: 'top-left',
				size: 'large',
				background: false
			})
		).toEqual({ enabled: true, position: 'top-left', size: 'large', background: false });
		expect(normalizeTimecodeBurnInSettings({ enabled: 'yes', background: 'nope' })).toEqual({
			enabled: false,
			position: 'bottom-right',
			size: 'medium',
			background: true
		});
		expect(normalizeTimecodeBurnInSettings({ position: 'center', size: 'huge' })).toEqual({
			enabled: false,
			position: 'bottom-right',
			size: 'medium',
			background: true
		});
		expect(normalizeTimecodeBurnInSettings('invalid')).toEqual(DEFAULT_TIMECODE_BURN_IN);
	});
});

describe('timecode overlay layout', () => {
	const ASPECT_RATIOS = [
		{ name: '16:9', width: 1920, height: 1080 },
		{ name: '9:16', width: 1080, height: 1920 },
		{ name: '1:1', width: 1080, height: 1080 },
		{ name: '4:5', width: 1080, height: 1350 }
	];

	test('positions the box in each corner with a 3% frame margin', () => {
		const textWidth = 260;
		for (const frame of ASPECT_RATIOS) {
			const margin = getTimecodeMargin(frame.width, frame.height);
			expect(margin).toBe(Math.round(Math.min(frame.width, frame.height) * 0.03));
			const corners = new Set<string>();
			for (const position of TIMECODE_POSITIONS) {
				const layout = getTimecodeLayout(
					frame.width,
					frame.height,
					{ position, size: 'medium' },
					textWidth
				);
				corners.add(`${layout.boxX},${layout.boxY}`);
				expect(layout.margin).toBe(margin);
				expect(layout.boxX).toBeGreaterThanOrEqual(margin);
				expect(layout.boxY).toBeGreaterThanOrEqual(margin);
				expect(layout.boxX + layout.boxWidth).toBeLessThanOrEqual(frame.width - margin);
				expect(layout.boxY + layout.boxHeight).toBeLessThanOrEqual(frame.height - margin);
				expect(layout.textX).toBeGreaterThan(layout.boxX);
				expect(layout.textX).toBeLessThan(layout.boxX + layout.boxWidth);
				expect(layout.textY).toBe(layout.boxY + layout.boxHeight / 2);
				if (position.endsWith('left')) expect(layout.boxX).toBe(margin);
				else expect(layout.boxX + layout.boxWidth).toBe(frame.width - margin);
				if (position.startsWith('top')) expect(layout.boxY).toBe(margin);
				else expect(layout.boxY + layout.boxHeight).toBe(frame.height - margin);
			}
			expect(corners.size).toBe(TIMECODE_POSITIONS.length);
		}
	});

	test('scales the box to the measured text in every corner', () => {
		const narrow = getTimecodeLayout(1920, 1080, { position: 'top-left', size: 'medium' }, 180);
		const wide = getTimecodeLayout(1920, 1080, { position: 'top-left', size: 'medium' }, 320);
		expect(wide.boxWidth - narrow.boxWidth).toBe(140);
		expect(wide.boxHeight).toBe(narrow.boxHeight);
		expect(wide.textX).toBe(narrow.textX);

		const expectedFontSize = 43;
		expect(narrow.fontSize).toBe(expectedFontSize);
		expect(narrow.boxHeight).toBe(
			Math.ceil(expectedFontSize + Math.max(2, Math.round(expectedFontSize * 0.28)) * 2)
		);
		expect(narrow.boxX).toBe(32);
		expect(narrow.boxY).toBe(32);
		expect(narrow.textX).toBe(narrow.boxX + Math.round(expectedFontSize * 0.45));
	});

	test('orders the size presets and scales them with the frame height', () => {
		const sizes = TIMECODE_SIZES.map((size) => getTimecodeFontSize(1080, size));
		expect(sizes[0]).toBeLessThan(sizes[1]);
		expect(sizes[1]).toBeLessThan(sizes[2]);
		expect(getTimecodeFontSize(720, 'medium')).toBeLessThan(getTimecodeFontSize(1080, 'medium'));
		expect(getTimecodeFontSize(2160, 'medium')).toBe(getTimecodeFontSize(1080, 'medium') * 2);
		for (const frame of ASPECT_RATIOS) {
			const layout = getTimecodeLayout(
				frame.width,
				frame.height,
				{ position: 'top-right', size: 'large' },
				300
			);
			expect(layout.fontSize).toBe(getTimecodeFontSize(frame.height, 'large'));
			expect(layout.boxWidth).toBeGreaterThan(300);
		}
	});

	test('uses a monospace font stack with canvas-friendly fallbacks', () => {
		const font = getTimecodeFont(43);
		expect(font).toContain('600 43px');
		expect(font).toContain('ui-monospace');
		expect(font).toContain('monospace');
	});
});
