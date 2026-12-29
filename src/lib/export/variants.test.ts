/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { ExportPreset } from './index';
import {
	addExportVariant,
	applyExportFrameFitToTracks,
	MAX_EXPORT_VARIANTS,
	createExportVariantFromPreset,
	dedupeExportVariants,
	getExportVariantKey,
	isValidExportVariant,
	removeExportVariant,
	resolveVariantRatio,
	resolveVariantResolution,
	validateExportVariants,
	type ExportVariant
} from './variants';

const youtube720: ExportPreset = {
	id: 'x-720p',
	label: 'X (Twitter) 720p',
	shortLabel: 'X 720p',
	aspectRatio: '16:9',
	qualityId: '720p',
	width: 1280,
	height: 720,
	frameFit: 'fit',
	bitrate: '5000k'
};

const vertical720: ExportPreset = {
	id: 'custom-vertical-720',
	label: 'Vertical 720p',
	shortLabel: 'Vertical 720p',
	aspectRatio: '9:16',
	qualityId: '720p',
	width: 720,
	height: 1280,
	frameFit: 'fill',
	bitrate: '3000k'
};

const square1080: ExportPreset = {
	id: 'instagram-square',
	label: 'Instagram square 1:1',
	shortLabel: 'Instagram 1:1',
	aspectRatio: '1:1',
	qualityId: '1080p',
	width: 1080,
	height: 1080,
	frameFit: 'fill',
	bitrate: '6000k'
};

describe('export variant resolution', () => {
	test('maps preset aspect labels to ratio dimensions without mutating the fallback', () => {
		expect(resolveVariantRatio('16:9')).toEqual({ width: 16, height: 9 });
		expect(resolveVariantRatio('9:16')).toEqual({ width: 9, height: 16 });
		expect(resolveVariantRatio('1:1')).toEqual({ width: 1, height: 1 });
		expect(resolveVariantRatio('4:5')).toEqual({ width: 4, height: 5 });
		expect(resolveVariantRatio('unknown')).toEqual({ width: 16, height: 9 });
	});

	test('resolves ratio and quality into even landscape, portrait and square sizes', () => {
		expect(resolveVariantResolution('16:9', { height: 720 })).toEqual({
			width: 1280,
			height: 720
		});
		expect(resolveVariantResolution('9:16', { height: 720 })).toEqual({
			width: 720,
			height: 1280
		});
		expect(resolveVariantResolution('1:1', { height: 1080 })).toEqual({
			width: 1080,
			height: 1080
		});
		expect(resolveVariantResolution('4:5', { height: 1080 })).toEqual({
			width: 1080,
			height: 1350
		});
		expect(resolveVariantResolution('4:3', { height: 720 })).toEqual({
			width: 1280,
			height: 720
		});
	});

	test('keeps explicit preset dimensions and carries frame fit and bitrate', () => {
		const youtube = createExportVariantFromPreset(youtube720);
		expect(youtube).toEqual({
			presetId: 'x-720p',
			label: 'X (Twitter) 720p',
			shortLabel: 'X 720p',
			aspectRatio: '16:9',
			ratio: { width: 16, height: 9 },
			qualityId: '720p',
			width: 1280,
			height: 720,
			bitrate: '5000k',
			frameFit: 'fit'
		});
		const vertical = createExportVariantFromPreset(vertical720);
		expect(vertical.width).toBe(720);
		expect(vertical.height).toBe(1280);
		expect(vertical.ratio).toEqual({ width: 9, height: 16 });
		expect(vertical.frameFit).toBe('fill');
	});
});

describe('export variant validation and dedup', () => {
	const main = createExportVariantFromPreset(youtube720);
	const vertical = createExportVariantFromPreset(vertical720);
	const square = createExportVariantFromPreset(square1080);

	test('accepts a main target plus distinct variants', () => {
		const result = validateExportVariants(main, [vertical, square]);
		expect(result).toEqual({ ok: true, variants: [vertical, square] });
	});

	test('rejects a variant that duplicates the main export or an earlier variant', () => {
		expect(validateExportVariants(main, [main])).toEqual({
			ok: false,
			error: 'duplicate',
			duplicateKey: getExportVariantKey(main)
		});
		expect(validateExportVariants(main, [vertical, vertical])).toEqual({
			ok: false,
			error: 'duplicate',
			duplicateKey: getExportVariantKey(vertical)
		});
	});

	test('add blocks duplicate signatures but allows a different fit of the same size', () => {
		const duplicate = addExportVariant([vertical], { ...vertical }, main);
		expect(duplicate).toEqual({ ok: false, error: 'duplicate' });
		const duplicateMain = addExportVariant([], { ...main }, main);
		expect(duplicateMain).toEqual({ ok: false, error: 'duplicate' });
		const fillFitDifference: ExportVariant = { ...vertical, frameFit: 'fit' };
		const added = addExportVariant([vertical], fillFitDifference, main);
		expect(added).toEqual({ ok: true, variants: [vertical, fillFitDifference] });
	});

	test('caps the total variant count including the main export', () => {
		const variants = Array.from({ length: MAX_EXPORT_VARIANTS - 1 }, (_, index) => ({
			...vertical,
			bitrate: `${1000 + index * 100}k`
		}));
		expect(validateExportVariants(main, variants).ok).toBe(true);
		const extra = { ...vertical, bitrate: '9900k' };
		expect(validateExportVariants(main, [...variants, extra])).toEqual({
			ok: false,
			error: 'too-many'
		});
		expect(addExportVariant(variants, extra, main)).toEqual({ ok: false, error: 'too-many' });
	});

	test('rejects invalid dimensions, bitrate or frame fit', () => {
		expect(isValidExportVariant({ ...vertical, width: 0 })).toBe(false);
		expect(isValidExportVariant({ ...vertical, height: -1 })).toBe(false);
		expect(isValidExportVariant({ ...vertical, bitrate: '  ' })).toBe(false);
		expect(isValidExportVariant({ ...vertical, frameFit: 'stretch' })).toBe(false);
		expect(validateExportVariants(main, [{ ...vertical, width: Number.NaN }])).toEqual({
			ok: false,
			error: 'invalid'
		});
		expect(addExportVariant([], { ...vertical, width: 0 }, main)).toEqual({
			ok: false,
			error: 'invalid'
		});
	});

	test('dedupes a list by keeping the first matching output signature', () => {
		const second = { ...vertical, label: 'Duplicate' };
		expect(dedupeExportVariants([vertical, second, square])).toEqual([vertical, square]);
	});

	test('removes one variant by its signature without touching the others', () => {
		expect(removeExportVariant([vertical, square], getExportVariantKey(vertical))).toEqual([
			square
		]);
	});
});

describe('export framing helper', () => {
	test('fill switches untouched clips to fill while keeping custom framing', () => {
		const tracks = [
			{
				id: 'track-1',
				type: 'video' as const,
				name: 'Video',
				clips: [
					{ id: 'plain', startTime: 0, duration: 1 },
					{
						id: 'custom-zoom',
						startTime: 1,
						duration: 1,
						framingMode: 'fit' as const,
						framingZoom: 1.5
					},
					{
						id: 'custom-offset',
						startTime: 2,
						duration: 1,
						framingMode: 'fit' as const,
						framingX: 10
					}
				]
			}
		] as unknown as Parameters<typeof applyExportFrameFitToTracks>[0];
		const filled = applyExportFrameFitToTracks(tracks, 'fill');
		expect(filled[0].clips.map((clip) => clip.framingMode)).toEqual([
			'fill',
			'fit',
			'fit'
		]);
		expect(tracks[0].clips[0].framingMode).toBeUndefined();
		expect(applyExportFrameFitToTracks(tracks, 'fit')).toBe(tracks);
	});
});
