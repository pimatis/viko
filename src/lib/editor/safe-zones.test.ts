/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	SAFE_ZONE_PRESETS,
	SAFE_ZONE_RATIO_IDS,
	SAFE_ZONE_STORAGE_KEY,
	findSafeZoneRatioId,
	getSafeZoneHintKey,
	getSafeZoneLayout,
	getSafeZonePreset,
	isSafeZoneCompatibleWithAspect,
	parseSafeZoneId,
	readSafeZoneId,
	writeSafeZoneId,
	type NormalizedRect,
	type SafeZoneStorage
} from './safe-zones';

function rectsOverlap(a: NormalizedRect, b: NormalizedRect): boolean {
	return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe('safe zone preset definitions', () => {
	test('lists the three platform presets with their supported ratios', () => {
		expect(SAFE_ZONE_PRESETS.map((preset) => preset.id)).toEqual([
			'tiktok',
			'youtube',
			'instagram'
		]);
		expect(getSafeZonePreset('tiktok')?.ratios).toEqual(['9:16']);
		expect(getSafeZonePreset('youtube')?.ratios).toEqual(['16:9']);
		expect(getSafeZonePreset('instagram')?.ratios).toEqual(['1:1', '4:5']);
	});

	test('every rectangle stays inside 0..1 and has a positive size', () => {
		for (const preset of SAFE_ZONE_PRESETS) {
			for (const ratioId of preset.ratios) {
				const layout = preset.layouts[ratioId];
				expect(layout).toBeDefined();
				if (!layout) continue;
				const rects = [layout.safeRect, ...layout.regions.map((region) => region.rect)];
				for (const rect of rects) {
					expect(rect.x).toBeGreaterThanOrEqual(0);
					expect(rect.y).toBeGreaterThanOrEqual(0);
					expect(rect.width).toBeGreaterThan(0);
					expect(rect.height).toBeGreaterThan(0);
					expect(rect.x + rect.width).toBeLessThanOrEqual(1.0001);
					expect(rect.y + rect.height).toBeLessThanOrEqual(1.0001);
				}
			}
		}
	});

	test('safe area never overlaps a UI region, regions do not overlap each other', () => {
		for (const preset of SAFE_ZONE_PRESETS) {
			for (const ratioId of preset.ratios) {
				const layout = preset.layouts[ratioId];
				if (!layout) continue;
				for (const region of layout.regions) {
					expect(rectsOverlap(layout.safeRect, region.rect)).toBe(false);
				}
				for (let i = 0; i < layout.regions.length; i += 1) {
					for (let j = i + 1; j < layout.regions.length; j += 1) {
						expect(rectsOverlap(layout.regions[i].rect, layout.regions[j].rect)).toBe(false);
					}
				}
			}
		}
	});

	test('vertical presets carry all expected UI zones', () => {
		const tiktok = getSafeZoneLayout('tiktok', { width: 9, height: 16 });
		expect(tiktok?.regions.map((region) => region.id)).toEqual([
			'header',
			'buttons',
			'caption',
			'navigation'
		]);
		const youtube = getSafeZoneLayout('youtube', { width: 16, height: 9 });
		expect(youtube?.regions.map((region) => region.id)).toEqual(['header', 'controls']);
		const instagram = getSafeZoneLayout('instagram', { width: 4, height: 5 });
		expect(instagram?.ratio).toBe('4:5');
		expect(instagram?.regions.map((region) => region.id)).toEqual(['header', 'caption']);
	});
});

describe('safe zone ratio matching', () => {
	test('recognises each supported project aspect within tolerance', () => {
		expect(findSafeZoneRatioId({ width: 9, height: 16 })).toBe('9:16');
		expect(findSafeZoneRatioId({ width: 1080, height: 1920 })).toBe('9:16');
		expect(findSafeZoneRatioId({ width: 1920, height: 1080 })).toBe('16:9');
		expect(findSafeZoneRatioId({ width: 1, height: 1 })).toBe('1:1');
		expect(findSafeZoneRatioId({ width: 1080, height: 1350 })).toBe('4:5');
	});

	test('rejects unsupported and degenerate aspects', () => {
		expect(findSafeZoneRatioId({ width: 4, height: 3 })).toBeNull();
		expect(findSafeZoneRatioId({ width: 3, height: 4 })).toBeNull();
		expect(findSafeZoneRatioId({ width: 0, height: 16 })).toBeNull();
		expect(findSafeZoneRatioId({ width: 9, height: -16 })).toBeNull();
		expect(findSafeZoneRatioId({ width: Number.NaN, height: 16 })).toBeNull();
		expect(findSafeZoneRatioId(null)).toBeNull();
	});

	test('reports compatibility only for matching preset ratios', () => {
		expect(isSafeZoneCompatibleWithAspect('tiktok', { width: 9, height: 16 })).toBe(true);
		expect(isSafeZoneCompatibleWithAspect('tiktok', { width: 16, height: 9 })).toBe(false);
		expect(isSafeZoneCompatibleWithAspect('youtube', { width: 16, height: 9 })).toBe(true);
		expect(isSafeZoneCompatibleWithAspect('youtube', { width: 9, height: 16 })).toBe(false);
		expect(isSafeZoneCompatibleWithAspect('instagram', { width: 1, height: 1 })).toBe(true);
		expect(isSafeZoneCompatibleWithAspect('instagram', { width: 4, height: 5 })).toBe(true);
		expect(isSafeZoneCompatibleWithAspect('instagram', { width: 16, height: 9 })).toBe(false);
	});

	test('selects the layout matching the project ratio and a safe fallback when mismatched', () => {
		expect(getSafeZoneLayout('instagram', { width: 1, height: 1 })?.ratio).toBe('1:1');
		expect(getSafeZoneLayout('instagram', { width: 4, height: 5 })?.ratio).toBe('4:5');
		// mismatched projects still render the preset's default layout
		expect(getSafeZoneLayout('tiktok', { width: 16, height: 9 })?.ratio).toBe('9:16');
		expect(getSafeZoneLayout('youtube', { width: 9, height: 16 })?.ratio).toBe('16:9');
		expect(getSafeZoneLayout('instagram', { width: 9, height: 16 })?.ratio).toBe('1:1');
		expect(getSafeZoneLayout('tiktok', null)?.ratio).toBe('9:16');
	});
});

describe('safe zone hints', () => {
	test('shows a hint only when the preset does not fit the project ratio', () => {
		expect(getSafeZoneHintKey('tiktok', { width: 9, height: 16 })).toBeNull();
		expect(getSafeZoneHintKey('tiktok', { width: 16, height: 9 })).toBe('safeZoneHintTiktok');
		expect(getSafeZoneHintKey('youtube', { width: 16, height: 9 })).toBeNull();
		expect(getSafeZoneHintKey('youtube', { width: 9, height: 16 })).toBe('safeZoneHintYoutube');
		expect(getSafeZoneHintKey('instagram', { width: 1, height: 1 })).toBeNull();
		expect(getSafeZoneHintKey('instagram', { width: 4, height: 5 })).toBeNull();
		expect(getSafeZoneHintKey('instagram', { width: 16, height: 9 })).toBe('safeZoneHintInstagram');
		expect(getSafeZoneHintKey('off', { width: 16, height: 9 })).toBeNull();
	});
});

describe('safe zone unknown preset safety', () => {
	test('unknown or malformed ids resolve to off and produce no overlay data', () => {
		expect(parseSafeZoneId('tiktok')).toBe('tiktok');
		expect(parseSafeZoneId('  youtube ')).toBe('youtube');
		expect(parseSafeZoneId('off')).toBe('off');
		expect(parseSafeZoneId('unknown')).toBe('off');
		expect(parseSafeZoneId('')).toBe('off');
		expect(parseSafeZoneId(null)).toBe('off');
		expect(parseSafeZoneId(undefined)).toBe('off');
		expect(parseSafeZoneId(42)).toBe('off');
		expect(parseSafeZoneId({ id: 'tiktok' })).toBe('off');

		for (const id of ['off', 'unknown', '', null, undefined, {}]) {
			expect(getSafeZonePreset(id as never)).toBeNull();
			expect(getSafeZoneLayout(id as never, { width: 16, height: 9 })).toBeNull();
			expect(getSafeZoneHintKey(id as never, { width: 16, height: 9 })).toBeNull();
			expect(isSafeZoneCompatibleWithAspect(id as never, { width: 16, height: 9 })).toBe(false);
		}
		expect(SAFE_ZONE_RATIO_IDS).toEqual(['9:16', '16:9', '1:1', '4:5']);
	});
});

describe('safe zone storage', () => {
	test('round-trips a selection and falls back to off for garbage', () => {
		const store = new Map<string, string>();
		const storage: SafeZoneStorage = {
			getItem: (key) => store.get(key) ?? null,
			setItem: (key, value) => {
				store.set(key, value);
			}
		};
		expect(readSafeZoneId(storage)).toBe('off');
		writeSafeZoneId('youtube', storage);
		expect(store.get(SAFE_ZONE_STORAGE_KEY)).toBe('youtube');
		expect(readSafeZoneId(storage)).toBe('youtube');
		writeSafeZoneId('bogus' as never, storage);
		expect(readSafeZoneId(storage)).toBe('off');
		store.set(SAFE_ZONE_STORAGE_KEY, 'instagram');
		expect(readSafeZoneId(storage)).toBe('instagram');
	});

	test('tolerates missing or throwing storage', () => {
		expect(readSafeZoneId(null)).toBe('off');
		expect(readSafeZoneId(undefined)).toBe('off');
		const throwing: SafeZoneStorage = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readSafeZoneId(throwing)).toBe('off');
		expect(() => writeSafeZoneId('tiktok', throwing)).not.toThrow();
		expect(() => writeSafeZoneId('tiktok', null)).not.toThrow();
	});
});
