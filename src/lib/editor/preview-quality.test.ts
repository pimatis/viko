/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	PREVIEW_QUALITY_OPTIONS,
	PREVIEW_QUALITY_STORAGE_KEY,
	getPreviewCanvasSize,
	getPreviewQualityOption,
	getPreviewQualityScale,
	parsePreviewQuality,
	readPreviewQuality,
	writePreviewQuality,
	type PreviewQualityStorage
} from './preview-quality';

function memoryStorage(initial: Record<string, string> = {}): PreviewQualityStorage {
	const values = new Map(Object.entries(initial));
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => {
			values.set(key, value);
		}
	};
}

describe('preview quality options', () => {
	test('exposes full, half and quarter scales with labels', () => {
		expect(PREVIEW_QUALITY_OPTIONS.map((option) => option.id)).toEqual(['full', 'half', 'quarter']);
		expect(PREVIEW_QUALITY_OPTIONS.map((option) => option.scale)).toEqual([1, 0.5, 0.25]);
		expect(getPreviewQualityScale('full')).toBe(1);
		expect(getPreviewQualityScale('half')).toBe(0.5);
		expect(getPreviewQualityScale('quarter')).toBe(0.25);
	});

	test('parses stored values and defaults unknown or malformed input to full', () => {
		expect(parsePreviewQuality('full')).toBe('full');
		expect(parsePreviewQuality('half')).toBe('half');
		expect(parsePreviewQuality('  Quarter ')).toBe('quarter');
		expect(parsePreviewQuality('')).toBe('full');
		expect(parsePreviewQuality('halfish')).toBe('full');
		expect(parsePreviewQuality('1080p')).toBe('full');
		expect(parsePreviewQuality(null)).toBe('full');
		expect(parsePreviewQuality(undefined)).toBe('full');
		expect(parsePreviewQuality(0.5)).toBe('full');
		expect(parsePreviewQuality({ id: 'half' })).toBe('full');
		expect(getPreviewQualityOption('unknown').id).toBe('full');
	});
});

describe('preview canvas size', () => {
	test('scales both backing store dimensions while keeping the aspect ratio', () => {
		expect(getPreviewCanvasSize(1280, 720, 'full')).toEqual({ width: 1280, height: 720 });
		expect(getPreviewCanvasSize(1280, 720, 'half')).toEqual({ width: 640, height: 360 });
		expect(getPreviewCanvasSize(1280, 720, 'quarter')).toEqual({ width: 320, height: 180 });

		const odd = getPreviewCanvasSize(854, 480, 'half');
		expect(odd).toEqual({ width: 427, height: 240 });
		expect(odd.width / odd.height).toBeCloseTo(854 / 480, 3);
	});

	test('applies the max edge cap before the quality multiplier', () => {
		expect(getPreviewCanvasSize(1920, 1080, 'full', 1280)).toEqual({ width: 1280, height: 720 });
		expect(getPreviewCanvasSize(1920, 1080, 'half', 1280)).toEqual({ width: 640, height: 360 });
		expect(getPreviewCanvasSize(1080, 1920, 'quarter', 1280)).toEqual({ width: 180, height: 320 });
		// a small canvas is not upscaled by the cap
		expect(getPreviewCanvasSize(640, 360, 'full', 1280)).toEqual({ width: 640, height: 360 });
	});

	test('keeps a minimum 2x2 buffer for degenerate inputs', () => {
		expect(getPreviewCanvasSize(0, 0, 'quarter')).toEqual({ width: 2, height: 2 });
		expect(getPreviewCanvasSize(Number.NaN, 480, 'full')).toEqual({ width: 2, height: 480 });
		expect(getPreviewCanvasSize(1, 1, 'quarter')).toEqual({ width: 2, height: 2 });
		expect(getPreviewCanvasSize(-10, 720, 'half')).toEqual({ width: 2, height: 360 });
	});
});

describe('preview quality storage', () => {
	test('reads and writes the persisted preference under viko:preview-quality', () => {
		const storage = memoryStorage();
		expect(PREVIEW_QUALITY_STORAGE_KEY).toBe('viko:preview-quality');
		expect(readPreviewQuality(storage)).toBe('full');
		writePreviewQuality('quarter', storage);
		expect(storage.getItem(PREVIEW_QUALITY_STORAGE_KEY)).toBe('quarter');
		expect(readPreviewQuality(storage)).toBe('quarter');
		writePreviewQuality('bogus', storage);
		expect(storage.getItem(PREVIEW_QUALITY_STORAGE_KEY)).toBe('full');
	});

	test('falls back to full when storage is missing or throws', () => {
		expect(readPreviewQuality(null)).toBe('full');
		const broken: PreviewQualityStorage = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readPreviewQuality(broken)).toBe('full');
		expect(() => writePreviewQuality('half', broken)).not.toThrow();
		expect(() => writePreviewQuality('half', null)).not.toThrow();
	});
});
