/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	addStartTimecodeFrame,
	DEFAULT_START_TIMECODE,
	formatProjectTimecodeAtTime,
	formatProjectTimecodeFrame,
	normalizeStartTimecode,
	parseStartTimecodeFrames
} from './start-timecode';

describe('start timecode parsing and normalization', () => {
	test('parses valid HH:MM:SS:FF into frames for the project frame rate', () => {
		expect(parseStartTimecodeFrames('00:00:00:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:01:00', 30)).toBe(30);
		expect(parseStartTimecodeFrames('00:00:00:29', 30)).toBe(29);
		expect(parseStartTimecodeFrames('01:00:00:00', 30)).toBe(108000);
		expect(parseStartTimecodeFrames('01:02:03:04', 25)).toBe(25 * (3723 + 4 / 25));
		expect(parseStartTimecodeFrames(' 01:00:00:00 ', 24)).toBe(86400);
		expect(parseStartTimecodeFrames('1:00:00:00', 30)).toBe(108000);
	});

	test('rejects malformed, out-of-range and non-string input as zero', () => {
		expect(DEFAULT_START_TIMECODE).toBe('00:00:00:00');
		expect(parseStartTimecodeFrames(undefined, 30)).toBe(0);
		expect(parseStartTimecodeFrames(null, 30)).toBe(0);
		expect(parseStartTimecodeFrames(123, 30)).toBe(0);
		expect(parseStartTimecodeFrames('', 30)).toBe(0);
		expect(parseStartTimecodeFrames('1', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00:00:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('aa:00:00:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:60:00:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:60:00', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00:30', 30)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00:24', 24)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00:25', 24)).toBe(0);
		expect(parseStartTimecodeFrames('00:00:00:59', 60)).toBe(59);
	});

	test('normalizes valid values and resets invalid ones to 00:00:00:00', () => {
		expect(normalizeStartTimecode('01:02:03:04', 30)).toBe('01:02:03:04');
		expect(normalizeStartTimecode('1:2:3:4', 30)).toBe('00:00:00:00');
		expect(normalizeStartTimecode('1:02:03:04', 30)).toBe('01:02:03:04');
		expect(normalizeStartTimecode('00:00:00:29', 30)).toBe('00:00:00:29');
		expect(normalizeStartTimecode('00:00:00:29', 25)).toBe('00:00:00:00');
		expect(normalizeStartTimecode('00:99:00:00', 30)).toBe('00:00:00:00');
		expect(normalizeStartTimecode('not a timecode', 30)).toBe('00:00:00:00');
		expect(normalizeStartTimecode(null, 30)).toBe('00:00:00:00');
		expect(normalizeStartTimecode('00:00:00:00', 24)).toBe('00:00:00:00');
	});
});

describe('start timecode addition and formatting', () => {
	test('adds the start offset to zero-based frames', () => {
		expect(addStartTimecodeFrame(0, 30, '00:00:00:00')).toBe(0);
		expect(addStartTimecodeFrame(0, 30, '01:00:00:00')).toBe(108000);
		expect(addStartTimecodeFrame(30, 30, '01:00:00:00')).toBe(108030);
		expect(addStartTimecodeFrame(29, 30, '01:00:00:15')).toBe(108044);
		expect(addStartTimecodeFrame(-5, 30, '01:00:00:00')).toBe(108000);
		expect(addStartTimecodeFrame(Number.NaN, 30, '01:00:00:00')).toBe(108000);
		expect(addStartTimecodeFrame(15, 30, 'invalid')).toBe(15);
	});

	test('formats timeline frames as project timecode with rollover', () => {
		expect(formatProjectTimecodeFrame(0, 30, '00:00:00:00')).toBe('00:00:00:00');
		expect(formatProjectTimecodeFrame(30, 30, '00:00:00:00')).toBe('00:00:01:00');
		expect(formatProjectTimecodeFrame(0, 30, '01:00:00:00')).toBe('01:00:00:00');
		expect(formatProjectTimecodeFrame(30, 30, '01:00:00:00')).toBe('01:00:01:00');
		expect(formatProjectTimecodeFrame(0, 25, '23:59:59:24')).toBe('23:59:59:24');
		expect(formatProjectTimecodeFrame(1, 25, '23:59:59:24')).toBe('24:00:00:00');
		expect(formatProjectTimecodeFrame(59, 60, '00:00:00:50')).toBe('00:00:01:49');
		expect(formatProjectTimecodeFrame(24, 24, '00:00:00:20')).toBe('00:00:01:20');
	});

	test('formats timeline seconds at the nearest frame from the start timecode', () => {
		expect(formatProjectTimecodeAtTime(0, 30, '00:00:00:00')).toBe('00:00:00:00');
		expect(formatProjectTimecodeAtTime(1, 30, '00:00:00:00')).toBe('00:00:01:00');
		expect(formatProjectTimecodeAtTime(0, 30, '01:00:00:00')).toBe('01:00:00:00');
		expect(formatProjectTimecodeAtTime(1.5, 30, '01:00:00:00')).toBe('01:00:01:15');
		expect(formatProjectTimecodeAtTime(0.51 / 24, 24, '10:00:00:00')).toBe('10:00:00:01');
		expect(formatProjectTimecodeAtTime(0.49 / 24, 24, '10:00:00:00')).toBe('10:00:00:00');
		expect(formatProjectTimecodeAtTime(-3, 30, '01:00:00:00')).toBe('01:00:00:00');
		expect(formatProjectTimecodeAtTime(Number.NaN, 30, '01:00:00:00')).toBe('01:00:00:00');
	});
});
