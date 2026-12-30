/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	addCustomEffect,
	buildCustomEffectFilter,
	createCustomEffect,
	createCustomEffectSnapshot,
	customEffectCssFilter,
	DEFAULT_CUSTOM_EFFECT_PARAMS,
	MAX_CUSTOM_EFFECTS,
	MAX_CUSTOM_EFFECT_NAME_LENGTH,
	mergeImportedCustomEffects,
	parseCustomEffects,
	parseCustomEffectsImport,
	removeCustomEffect,
	sanitizeCustomEffectParams,
	serializeCustomEffects,
	updateCustomEffect,
	type CustomEffectParams,
	type CustomEffectPreset
} from './custom-effects';
import { applyEffectToClip } from './apply';
import type { Track } from '../editor/timeline';

const CUSTOM_PARAMS: CustomEffectParams = {
	brightness: 120,
	contrast: 110,
	saturate: 100,
	hueRotate: 0,
	blur: 0,
	grayscale: 0,
	sepia: 40
};

function makePreset(overrides: Partial<CustomEffectPreset> = {}): CustomEffectPreset {
	return {
		id: 'custom-test-1',
		name: 'Warm film',
		params: { ...CUSTOM_PARAMS },
		createdAt: 100,
		...overrides
	};
}

describe('custom effect parameter sanitizing', () => {
	test('clamps out-of-range values and fills missing params with neutral defaults', () => {
		const params = sanitizeCustomEffectParams({
			brightness: 999,
			contrast: -50,
			saturate: 150,
			hueRotate: -999,
			blur: 500,
			grayscale: 250,
			sepia: Number.NaN
		});
		expect(params).toEqual({
			brightness: 200,
			contrast: 0,
			saturate: 150,
			hueRotate: -180,
			blur: 20,
			grayscale: 100,
			sepia: 0
		});
		expect(sanitizeCustomEffectParams({ brightness: '120', unknownField: 9 })).toEqual(
			DEFAULT_CUSTOM_EFFECT_PARAMS
		);
		expect(sanitizeCustomEffectParams(null)).toEqual(DEFAULT_CUSTOM_EFFECT_PARAMS);
	});

	test('create and update validate names, clamp params and keep ids stable on edit', () => {
		expect(createCustomEffect({ name: '   ', params: {} })).toEqual({
			ok: false,
			error: 'name-required'
		});
		expect(
			createCustomEffect({ name: 'x'.repeat(MAX_CUSTOM_EFFECT_NAME_LENGTH + 1), params: {} })
		).toEqual({ ok: false, error: 'name-too-long' });
		const existing = [makePreset()];
		const created = createCustomEffect(
			{ name: '  Warm   film ', params: { brightness: 500, invert: 1 } as never },
			existing
		);
		expect(created.ok).toBe(true);
		if (!created.ok) return;
		expect(created.preset.name).toBe('Warm film 2');
		expect(created.preset.id.startsWith('custom-')).toBe(true);
		expect(created.preset.params.brightness).toBe(200);
		expect('invert' in created.preset.params).toBe(false);
		const updated = updateCustomEffect(
			existing[0],
			{ name: 'Warm film', params: { brightness: 130 } },
			existing
		);
		expect(updated.ok).toBe(true);
		if (!updated.ok) return;
		expect(updated.preset.id).toBe('custom-test-1');
		expect(updated.preset.name).toBe('Warm film');
		expect(updated.preset.params.brightness).toBe(130);
		expect(updated.preset.createdAt).toBe(100);
	});

	test('add and remove keep lists immutable and enforce the cap', () => {
		const list = [makePreset()];
		const next = addCustomEffect(list, makePreset({ id: 'custom-test-2', name: 'Cool' }));
		expect(next).toHaveLength(2);
		expect(list).toHaveLength(1);
		expect(removeCustomEffect(next, 'custom-test-1').map((item) => item.id)).toEqual([
			'custom-test-2'
		]);
		const full = Array.from({ length: MAX_CUSTOM_EFFECTS }, (_, index) =>
			makePreset({ id: `custom-full-${index}`, name: `Preset ${index}` })
		);
		expect(addCustomEffect(full, makePreset({ id: 'custom-extra' }))).toHaveLength(
			MAX_CUSTOM_EFFECTS
		);
	});
});

describe('custom effect filter scaling', () => {
	test('0 is neutral, 50 scales halfway to the target and 100 is the full filter', () => {
		expect(buildCustomEffectFilter(CUSTOM_PARAMS, 0)).toBe('');
		expect(customEffectCssFilter(CUSTOM_PARAMS, 0)).toBe('none');
		expect(buildCustomEffectFilter(CUSTOM_PARAMS, 50)).toBe(
			'brightness(110%) contrast(105%) sepia(20%)'
		);
		expect(buildCustomEffectFilter(CUSTOM_PARAMS, 100)).toBe(
			'brightness(120%) contrast(110%) sepia(40%)'
		);
	});

	test('uses only canvas-supported CSS filter functions in a stable order', () => {
		const filter = buildCustomEffectFilter(
			{
				brightness: 110,
				contrast: 90,
				saturate: 130,
				hueRotate: 45,
				blur: 4.25,
				grayscale: 35,
				sepia: 60
			},
			100
		);
		expect(filter).toBe(
			'brightness(110%) contrast(90%) saturate(130%) hue-rotate(45deg) blur(4.25px) grayscale(35%) sepia(60%)'
		);
		for (const fn of filter.match(/[a-z-]+\(/g) ?? []) {
			expect(
				['brightness(', 'contrast(', 'saturate(', 'hue-rotate(', 'blur(', 'grayscale(', 'sepia(']
			).toContain(fn);
		}
		expect(buildCustomEffectFilter(DEFAULT_CUSTOM_EFFECT_PARAMS, 100)).toBe('');
	});
});

describe('custom effect JSON and storage', () => {
	test('round-trips presets through serialization and tolerant storage parsing', () => {
		const presets = [makePreset()];
		expect(parseCustomEffects(serializeCustomEffects(presets))).toEqual(presets);
	});

	test('storage parsing tolerates broken JSON and drops invalid entries, unknown fields and clamps', () => {
		expect(parseCustomEffects('{broken')).toEqual([]);
		expect(parseCustomEffects('')).toEqual([]);
		const parsed = parseCustomEffects(
			JSON.stringify([
				{ id: 'custom-a', name: 'A', params: { brightness: 999, extra: true }, ignored: 'x' },
				{ id: 'not-custom', name: 'Bad id', params: {} },
				{ id: 'custom-b', name: '', params: {} },
				{ id: 'custom-c', name: 'C', params: 'nope' },
				{ id: 'custom-a', name: 'Duplicate', params: {} }
			])
		);
		expect(parsed).toHaveLength(1);
		expect(parsed[0].id).toBe('custom-a');
		expect(parsed[0].params.brightness).toBe(200);
		expect('extra' in parsed[0].params).toBe(false);
	});

	test('import rejects bad JSON, wrong shapes and invalid presets with specific errors', () => {
		expect(parseCustomEffectsImport('not json')).toEqual({
			ok: false,
			error: 'invalid-json'
		});
		expect(parseCustomEffectsImport('{"hello":1}')).toEqual({
			ok: false,
			error: 'invalid-format'
		});
		expect(parseCustomEffectsImport('[]')).toEqual({ ok: false, error: 'empty' });
		expect(
			parseCustomEffectsImport(JSON.stringify([{ name: 'A', params: { brightness: '120' } }]))
		).toEqual({ ok: false, error: 'invalid-preset' });
		expect(
			parseCustomEffectsImport(JSON.stringify([{ name: '', params: CUSTOM_PARAMS }]))
		).toEqual({ ok: false, error: 'invalid-preset' });
		const valid = parseCustomEffectsImport(
			JSON.stringify([
				{
					id: 'custom-import-1',
					name: 'Imported',
					params: { ...CUSTOM_PARAMS, brightness: 400 },
					unknownField: 'ignored'
				}
			])
		);
		expect(valid.ok).toBe(true);
		if (!valid.ok) return;
		expect(valid.presets[0].id).toBe('custom-import-1');
		expect(valid.presets[0].params.brightness).toBe(200);
		expect('unknownField' in valid.presets[0]).toBe(false);
	});

	test('merging imported effects resolves id and name collisions', () => {
		const existing = [makePreset()];
		const merged = mergeImportedCustomEffects(existing, [
			makePreset({ name: 'Warm film' })
		]);
		expect(merged.added).toBe(1);
		expect(merged.presets[0]).toEqual(existing[0]);
		expect(merged.presets[1].id).not.toBe('custom-test-1');
		expect(merged.presets[1].name).toBe('Warm film 2');
	});
});

describe('custom effect clip snapshot', () => {
	test('stores a snapshot on the clip and keeps rendering after the preset is deleted', () => {
		let presets = [makePreset()];
		const snapshot = createCustomEffectSnapshot(presets[0]);
		const tracks = [
			{
				id: 'track-1',
				name: 'Track 1',
				type: 'video',
				locked: false,
				clips: [{ id: 'clip-1', name: 'Clip', startTime: 0, duration: 4 }]
			}
		] as unknown as Track[];
		const applied = applyEffectToClip(tracks, 'clip-1', presets[0].id, 'effect-1', snapshot);
		presets = removeCustomEffect(presets, presets[0].id);
		expect(presets).toHaveLength(0);
		const stored = applied[0].clips[0].effects?.[0];
		expect(stored?.presetId).toBe('custom-test-1');
		expect(stored?.custom).toEqual({ name: 'Warm film', params: CUSTOM_PARAMS });
		expect(buildCustomEffectFilter(stored?.custom?.params ?? DEFAULT_CUSTOM_EFFECT_PARAMS, 50)).toBe(
			'brightness(110%) contrast(105%) sepia(20%)'
		);
	});
});
