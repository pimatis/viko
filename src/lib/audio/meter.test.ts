/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	amplitudeToDb,
	dbToFraction,
	formatMeterDb,
	measureMeterChannels,
	METER_FLOOR_DB
} from './meter';

describe('master level meter', () => {
	test('converts linear amplitude to dBFS', () => {
		expect(amplitudeToDb(1)).toBe(0);
		expect(amplitudeToDb(0.5)).toBeCloseTo(-6.0206, 4);
		expect(amplitudeToDb(0.1)).toBeCloseTo(-20, 10);
		expect(amplitudeToDb(10)).toBeCloseTo(20, 10);
	});

	test('treats silence, negative peaks and non-finite inputs', () => {
		expect(amplitudeToDb(0)).toBe(-Infinity);
		expect(amplitudeToDb(-0)).toBe(-Infinity);
		expect(amplitudeToDb(-0.5)).toBeCloseTo(-6.0206, 4);
		expect(amplitudeToDb(Number.NaN)).toBe(-Infinity);
		expect(amplitudeToDb(Infinity)).toBe(-Infinity);
	});

	test('maps dBFS onto the meter bar with a -60 dB floor', () => {
		expect(dbToFraction(-Infinity)).toBe(0);
		expect(dbToFraction(-60)).toBe(0);
		expect(dbToFraction(-120)).toBe(0);
		expect(dbToFraction(-30)).toBe(0.5);
		expect(dbToFraction(-6)).toBeCloseTo(0.9, 10);
		expect(dbToFraction(0)).toBe(1);
		expect(dbToFraction(3)).toBe(1);
		expect(METER_FLOOR_DB).toBe(-60);
	});

	test('measures RMS and peak from a full-scale sine window', () => {
		// 8 samples of a full-scale sine: peak is 1.0, RMS is sqrt(0.5) = 0.7071
		const sine = new Float32Array([0, 0.70710678, 1, 0.70710678, 0, -0.70710678, -1, -0.70710678]);
		const reading = measureMeterChannels([sine]);
		expect(reading.peakDb).toBeCloseTo(0, 5);
		expect(reading.peakFraction).toBe(1);
		expect(reading.rmsDb).toBeCloseTo(-3.0103, 3);
		expect(reading.rmsFraction).toBeCloseTo(0.94983, 4);
		expect(reading.clipping).toBe(true);
	});

	test('combines both channels for RMS while keeping the highest peak', () => {
		const left = new Float32Array([0.5, -0.5]);
		const right = new Float32Array([0.1, -0.1]);
		const reading = measureMeterChannels([left, right]);
		// mean square = (0.25 + 0.25 + 0.01 + 0.01) / 4 = 0.13
		expect(reading.rmsDb).toBeCloseTo(20 * Math.log10(Math.sqrt(0.13)), 8);
		expect(reading.peakDb).toBeCloseTo(-6.0206, 4);
		expect(reading.peakFraction).toBeCloseTo((-6.0206 + 60) / 60, 3);
		expect(reading.clipping).toBe(false);
	});

	test('reports clipping only at or above 0 dBFS', () => {
		expect(measureMeterChannels([new Float32Array([0.999, -0.999])]).clipping).toBe(false);
		expect(measureMeterChannels([new Float32Array([1, -1])]).clipping).toBe(true);
		expect(measureMeterChannels([new Float32Array([0.2, 1.4])]).clipping).toBe(true);
	});

	test('handles silent and empty windows without NaN', () => {
		const silent = measureMeterChannels([new Float32Array(8), new Float32Array(8)]);
		expect(silent.rmsDb).toBe(-Infinity);
		expect(silent.peakDb).toBe(-Infinity);
		expect(silent.rmsFraction).toBe(0);
		expect(silent.peakFraction).toBe(0);
		expect(silent.clipping).toBe(false);

		const empty = measureMeterChannels([]);
		expect(empty.rmsDb).toBe(-Infinity);
		expect(empty.peakDb).toBe(-Infinity);
		expect(empty.rmsFraction).toBe(0);
	});

	test('formats dBFS values for the tooltip', () => {
		expect(formatMeterDb(-Infinity)).toBe('-\u221e');
		expect(formatMeterDb(-6.04)).toBe('-6.0');
		expect(formatMeterDb(-0.04)).toBe('0.0');
		expect(formatMeterDb(0)).toBe('0.0');
		expect(formatMeterDb(1.26)).toBe('+1.3');
	});
});
