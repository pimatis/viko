/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	CANVAS_BACKGROUND_DEFAULT_COLOR,
	DEFAULT_CANVAS_BACKGROUND_SETTINGS,
	getCanvasBackgroundSettings,
	normalizeCanvasBackgroundColor,
	resolveCanvasBackgroundColor
} from './canvas-background';

describe('canvas background settings', () => {
	test('defaults to opaque black with gaps-only off', () => {
		expect(DEFAULT_CANVAS_BACKGROUND_SETTINGS).toEqual({
			color: CANVAS_BACKGROUND_DEFAULT_COLOR,
			gapsOnly: false
		});
		expect(CANVAS_BACKGROUND_DEFAULT_COLOR).toBe('#000000');
	});

	test('defaults older projects without stored fields to black', () => {
		expect(getCanvasBackgroundSettings(undefined)).toEqual({
			color: '#000000',
			gapsOnly: false
		});
		expect(getCanvasBackgroundSettings({})).toEqual({ color: '#000000', gapsOnly: false });
		expect(getCanvasBackgroundSettings({ canvasBackgroundColor: null })).toEqual({
			color: '#000000',
			gapsOnly: false
		});
	});

	test('reads stored colour and gaps-only flag', () => {
		expect(
			getCanvasBackgroundSettings({
				canvasBackgroundColor: '#1A2B3C',
				canvasBackgroundGapsOnly: true
			})
		).toEqual({ color: '#1a2b3c', gapsOnly: true });
		expect(getCanvasBackgroundSettings({ canvasBackgroundGapsOnly: 'yes' })).toEqual({
			color: '#000000',
			gapsOnly: false
		});
	});

	test('accepts only six-digit hex colours and rejects malformed values', () => {
		expect(normalizeCanvasBackgroundColor('#AbCdEf')).toBe('#abcdef');
		expect(normalizeCanvasBackgroundColor('#123')).toBe('#000000');
		expect(normalizeCanvasBackgroundColor('red')).toBe('#000000');
		expect(normalizeCanvasBackgroundColor('#12345678')).toBe('#000000');
		expect(normalizeCanvasBackgroundColor('#12345g')).toBe('#000000');
		expect(normalizeCanvasBackgroundColor(' #112233 ')).toBe('#000000');
		expect(normalizeCanvasBackgroundColor(16711680)).toBe('#000000');
		expect(normalizeCanvasBackgroundColor(undefined)).toBe('#000000');
	});
});

describe('canvas background fill resolution', () => {
	test('uses the chosen colour in every frame when gaps-only is off', () => {
		const settings = { color: '#ff0000', gapsOnly: false };
		expect(resolveCanvasBackgroundColor(settings, false)).toBe('#ff0000');
		expect(resolveCanvasBackgroundColor(settings, true)).toBe('#ff0000');
	});

	test('gaps-only shows the colour only when no visual clip is active', () => {
		const settings = { color: '#ff0000', gapsOnly: true };
		expect(resolveCanvasBackgroundColor(settings, false)).toBe('#ff0000');
		expect(resolveCanvasBackgroundColor(settings, true)).toBe('#000000');
	});

	test('falls back to black for missing or invalid settings', () => {
		expect(resolveCanvasBackgroundColor(null, false)).toBe('#000000');
		expect(resolveCanvasBackgroundColor(undefined, false)).toBe('#000000');
		expect(resolveCanvasBackgroundColor({ color: 'nope', gapsOnly: false }, false)).toBe(
			'#000000'
		);
		expect(resolveCanvasBackgroundColor({ color: '#00ff00', gapsOnly: true }, true)).toBe(
			'#000000'
		);
	});
});
