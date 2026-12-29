/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	addCustomPreset,
	createCustomPreset,
	createCustomPresetId,
	isCustomExportPresetId,
	MAX_CUSTOM_PRESET_NAME_LENGTH,
	makeUniqueCustomPresetName,
	normalizeCustomPresetBitrate,
	parseCustomPresets,
	removeCustomPreset,
	sanitizeCustomPresetName,
	serializeCustomPresets,
	type CustomExportPreset
} from './custom-presets';

const baseInput = {
	name: 'Vertical 720p',
	aspectRatio: '9:16',
	qualityId: '720p',
	bitrate: '8000k',
	frameFit: 'fill'
};

function makePreset(overrides: Partial<CustomExportPreset> = {}): CustomExportPreset {
	return {
		id: 'custom-test-1',
		label: 'Reels',
		aspectRatio: '9:16',
		qualityId: '720p',
		bitrate: '8000k',
		frameFit: 'fill',
		createdAt: 100,
		...overrides
	};
}

describe('custom export presets validation', () => {
	test('creates a valid preset with sanitized name and normalized bitrate', () => {
		const result = createCustomPreset(
			{ ...baseInput, name: '  My   Vertical  ', bitrate: '8000' },
			[]
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.preset.label).toBe('My Vertical');
		expect(result.preset.aspectRatio).toBe('9:16');
		expect(result.preset.qualityId).toBe('720p');
		expect(result.preset.bitrate).toBe('8000k');
		expect(result.preset.frameFit).toBe('fill');
		expect(isCustomExportPresetId(result.preset.id)).toBe(true);
		expect(result.preset.id.startsWith('custom-')).toBe(true);
	});

	test('rejects empty and too-long names, invalid ratio, quality, bitrate and frame fit', () => {
		expect(createCustomPreset({ ...baseInput, name: '   ' })).toEqual({
			ok: false,
			error: 'name-required'
		});
		expect(
			createCustomPreset({ ...baseInput, name: 'x'.repeat(MAX_CUSTOM_PRESET_NAME_LENGTH + 1) })
		).toEqual({ ok: false, error: 'name-too-long' });
		expect(createCustomPreset({ ...baseInput, aspectRatio: '4:3' })).toEqual({
			ok: false,
			error: 'invalid-ratio'
		});
		expect(createCustomPreset({ ...baseInput, qualityId: '1440p' })).toEqual({
			ok: false,
			error: 'invalid-quality'
		});
		expect(createCustomPreset({ ...baseInput, bitrate: '0k' })).toEqual({
			ok: false,
			error: 'invalid-bitrate'
		});
		expect(createCustomPreset({ ...baseInput, bitrate: 'fast' })).toEqual({
			ok: false,
			error: 'invalid-bitrate'
		});
		expect(createCustomPreset({ ...baseInput, frameFit: 'stretch' })).toEqual({
			ok: false,
			error: 'invalid-frame-fit'
		});
	});

	test('sanitizes names by collapsing whitespace and truncating to the maximum', () => {
		expect(sanitizeCustomPresetName('  Reels   vertical  ')).toBe('Reels vertical');
		expect(sanitizeCustomPresetName('a'.repeat(80))).toHaveLength(MAX_CUSTOM_PRESET_NAME_LENGTH);
		expect(sanitizeCustomPresetName(42)).toBe('');
	});

	test('normalizes bitrate units and rejects malformed values', () => {
		expect(normalizeCustomPresetBitrate('8000k')).toBe('8000k');
		expect(normalizeCustomPresetBitrate(' 8000K ')).toBe('8000k');
		expect(normalizeCustomPresetBitrate('8000')).toBe('8000k');
		expect(normalizeCustomPresetBitrate('12M')).toBe('12m');
		expect(normalizeCustomPresetBitrate('0')).toBeNull();
		expect(normalizeCustomPresetBitrate('-500k')).toBeNull();
		expect(normalizeCustomPresetBitrate('3.5m')).toBeNull();
	});
});

describe('custom export preset names and ids', () => {
	test('suffixes duplicate names case-insensitively and stays inside the limit', () => {
		expect(makeUniqueCustomPresetName('Reels', [])).toBe('Reels');
		expect(makeUniqueCustomPresetName('Reels', ['reels'])).toBe('Reels 2');
		expect(makeUniqueCustomPresetName('Reels', ['Reels', 'Reels 2'])).toBe('Reels 3');
		const long = 'a'.repeat(MAX_CUSTOM_PRESET_NAME_LENGTH);
		expect(makeUniqueCustomPresetName(long, [long])).toBe(
			`${'a'.repeat(MAX_CUSTOM_PRESET_NAME_LENGTH - 2)} 2`
		);
	});

	test('same-name save produces a distinct name and id', () => {
		const first = createCustomPreset(baseInput, []);
		expect(first.ok).toBe(true);
		if (!first.ok) return;
		const second = createCustomPreset(baseInput, [first.preset]);
		expect(second.ok).toBe(true);
		if (!second.ok) return;
		expect(second.preset.label).toBe('Vertical 720p 2');
		expect(second.preset.id).not.toBe(first.preset.id);
	});

	test('generates unique custom ids', () => {
		const first = createCustomPresetId();
		const second = createCustomPresetId([first]);
		expect(first).not.toBe(second);
		expect(isCustomExportPresetId(first)).toBe(true);
		expect(isCustomExportPresetId('custom')).toBe(false);
		expect(isCustomExportPresetId('youtube-1080p')).toBe(false);
	});
});

describe('custom export preset persistence and lists', () => {
	test('round-trips presets through serialize and parse', () => {
		const presets = [
			makePreset(),
			makePreset({ id: 'custom-test-2', label: 'Square', aspectRatio: '1:1', frameFit: 'fit' })
		];
		expect(parseCustomPresets(serializeCustomPresets(presets))).toEqual(presets);
	});

	test('parse drops invalid entries, duplicates and corrupt JSON', () => {
		const raw = JSON.stringify([
			makePreset(),
			makePreset({ id: 'custom-test-2', label: 'Reels' }),
			{ ...makePreset(), id: 'custom-test-3', aspectRatio: '21:9' },
			{ ...makePreset(), id: 'not-custom' },
			{ ...makePreset(), id: 'custom-test-4', qualityId: '1440p' },
			{ ...makePreset(), id: 'custom-test-5', bitrate: 'nan' },
			{ ...makePreset(), id: 'custom-test-6', label: '   ' }
		]);
		const parsed = parseCustomPresets(raw);
		expect(parsed).toHaveLength(2);
		expect(parsed[0]).toEqual(makePreset());
		expect(parsed[1].label).toBe('Reels 2');
		expect(parseCustomPresets('{not json')).toEqual([]);
		expect(parseCustomPresets(null)).toEqual([]);
	});

	test('adds and removes presets without mutating the input list', () => {
		const original: CustomExportPreset[] = [makePreset()];
		const added = addCustomPreset(original, makePreset({ id: 'custom-test-2', label: 'Square' }));
		expect(original).toHaveLength(1);
		expect(added).toHaveLength(2);
		expect(addCustomPreset(added, makePreset({ id: 'custom-test-2' }))).toHaveLength(2);
		expect(removeCustomPreset(added, 'custom-test-1')).toEqual([
			makePreset({ id: 'custom-test-2', label: 'Square' })
		]);
	});
});
