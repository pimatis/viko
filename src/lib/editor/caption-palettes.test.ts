/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	applyCaptionOffset,
	CAPTION_OFFSET_MAX,
	CAPTION_OFFSET_MIN,
	getCaptionOffsetDelta,
	getCaptionStackStep,
	hasCaptionClips,
	isCaptionPaletteVisible,
	resolveCaptionPaletteOffsets,
	sanitizeCaptionOffset,
	type CaptionPaletteTrack
} from './caption-palettes';

function palette(id: string, overrides: Partial<CaptionPaletteTrack> = {}): CaptionPaletteTrack {
	return {
		id,
		name: id,
		type: 'subtitle',
		clips: [
			{
				caption: true,
				textStyle: { fontSize: 40 }
			}
		],
		...overrides
	};
}

function otherTrack(id: string, type: string): CaptionPaletteTrack {
	return {
		id,
		name: id,
		type,
		clips: [{ caption: false }]
	};
}

describe('caption palette offsets', () => {
	test('sanitises offsets to a bounded 0.1 grid and defaults invalid input to zero', () => {
		expect(sanitizeCaptionOffset(undefined)).toBe(0);
		expect(sanitizeCaptionOffset('5')).toBe(0);
		expect(sanitizeCaptionOffset(Number.NaN)).toBe(0);
		expect(sanitizeCaptionOffset(12.34)).toBe(12.3);
		expect(sanitizeCaptionOffset(999)).toBe(CAPTION_OFFSET_MAX);
		expect(sanitizeCaptionOffset(-999)).toBe(CAPTION_OFFSET_MIN);
	});

	test('recognises visible caption palettes and ignores other tracks', () => {
		const visible = palette('en');
		expect(hasCaptionClips(visible)).toBe(true);
		expect(isCaptionPaletteVisible(visible)).toBe(true);

		expect(isCaptionPaletteVisible(palette('muted', { muted: true }))).toBe(false);
		expect(isCaptionPaletteVisible(palette('hidden', { hidden: true }))).toBe(false);
		expect(isCaptionPaletteVisible(otherTrack('music', 'audio'))).toBe(false);
		expect(isCaptionPaletteVisible(otherTrack('video', 'video'))).toBe(false);
		expect(
			isCaptionPaletteVisible({
				id: 'empty',
				type: 'subtitle',
				clips: [{ caption: false }]
			})
		).toBe(false);
	});

	test('keeps the single-palette default at zero and preserves a manual offset', () => {
		expect(resolveCaptionPaletteOffsets([palette('primary')]).get('primary')).toBe(0);
		expect(resolveCaptionPaletteOffsets([palette('primary')]).size).toBe(1);

		const shifted = resolveCaptionPaletteOffsets([palette('primary', { captionOffset: -6 })]);
		expect(shifted.get('primary')).toBe(-6);
	});

	test('stacks secondary palettes above the primary by the font height below them', () => {
		// primary 40 -> step 8, secondary 60 -> step 12, so third sits 20% higher
		const offsets = resolveCaptionPaletteOffsets([
			palette('primary'),
			palette('secondary', {
				clips: [{ caption: true, textStyle: { fontSize: 60 } }]
			}),
			palette('tertiary')
		]);
		expect(offsets.get('primary')).toBe(0);
		expect(offsets.get('secondary')).toBe(-8);
		expect(offsets.get('tertiary')).toBe(-20);
	});

	test('skips muted and hidden palettes so the next visible one becomes secondary', () => {
		const offsets = resolveCaptionPaletteOffsets([
			palette('primary'),
			palette('hidden', { hidden: true }),
			palette('muted', { muted: true }),
			palette('secondary')
		]);
		expect(offsets.get('primary')).toBe(0);
		expect(offsets.get('secondary')).toBe(-8);
		expect(offsets.has('hidden')).toBe(false);
		expect(offsets.has('muted')).toBe(false);
	});

	test('adds a per-palette offset on top of the automatic stack without moving others', () => {
		const offsets = resolveCaptionPaletteOffsets([
			palette('primary', { captionOffset: 4 }),
			palette('secondary', { captionOffset: -3 }),
			palette('tertiary')
		]);
		expect(offsets.get('primary')).toBe(4);
		expect(offsets.get('secondary')).toBe(-11);
		expect(offsets.get('tertiary')).toBe(-16);
	});

	test('uses a clamped readable step for small and large caption fonts', () => {
		expect(getCaptionStackStep(undefined)).toBe(8);
		expect(getCaptionStackStep(12)).toBe(6);
		expect(getCaptionStackStep(60)).toBe(12);
		expect(getCaptionStackStep(200)).toBe(24);
	});

	test('applies offsets inside the frame and reports the same delta for export', () => {
		expect(applyCaptionOffset(88, -8)).toBe(80);
		expect(applyCaptionOffset(5, -20)).toBe(0);
		expect(applyCaptionOffset(95, 20)).toBe(100);
		expect(applyCaptionOffset(Number.NaN, 4)).toBe(54);
		expect(getCaptionOffsetDelta(88, -8)).toBe(-8);
		expect(getCaptionOffsetDelta(5, -20)).toBe(-5);
		expect(getCaptionOffsetDelta(95, 20)).toBe(5);
	});
});
