/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { DEFAULT_SHAPE_STYLE, getShapeGeometry, normalizeShapeStyle } from './shapes';
import {
	buildLowerThirdClips,
	getLowerThirdGeometry,
	getLowerThirdPreset,
	LOWER_THIRD_BOTTOM_THIRD_START,
	LOWER_THIRD_DEFAULT_TITLE,
	LOWER_THIRD_PRESETS,
	type LowerThirdPresetId
} from './lower-third';
import { TITLE_DEFAULT_DURATION } from './text';

function near(actual: number, expected: number, epsilon = 1e-6) {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(epsilon);
}

describe('lower third presets', () => {
	test('lists the three presets in order with unique ids and labels', () => {
		expect(LOWER_THIRD_PRESETS.map((preset) => preset.id)).toEqual(['bar', 'minimal', 'accent']);
		expect(LOWER_THIRD_PRESETS.map((preset) => preset.labelKey)).toEqual([
			'lowerThirdBar',
			'lowerThirdMinimal',
			'lowerThirdAccent'
		]);
		expect(new Set(LOWER_THIRD_PRESETS.map((preset) => preset.id)).size).toBe(3);
		expect(getLowerThirdPreset('bar')?.id).toBe('bar');
		expect(getLowerThirdPreset('unknown' as LowerThirdPresetId)).toBeNull();
	});

	test('every preset keeps sanitised styles and sits in the lower third of a 16:9 frame', () => {
		for (const preset of LOWER_THIRD_PRESETS) {
			expect(preset.shapeStyle).toEqual(normalizeShapeStyle(preset.shapeStyle));
			expect(preset.shapeStyle.kind).toBe('rectangle');
			expect(preset.shapeStyle.fill).toMatch(/^#[0-9a-f]{6}$/);
			expect(preset.textStyle.textAlign).toBe('center');
			expect(preset.textStyle.backgroundEnabled).toBe(false);
			expect(preset.textStyle.fontFamily.length).toBeGreaterThan(0);
			expect(preset.position.y).toBeGreaterThan(50);

			const geometry = getLowerThirdGeometry(preset.id, 1920, 1080);
			expect(geometry).not.toBeNull();
			if (!geometry) continue;
			near(geometry.bottomThirdTop, 1080 * LOWER_THIRD_BOTTOM_THIRD_START);
			expect(geometry.shape.top).toBeGreaterThanOrEqual(geometry.bottomThirdTop);
			expect(geometry.shape.top + geometry.shape.height).toBeLessThanOrEqual(1080);
			expect(geometry.insideLowerThird).toBe(true);
			expect(geometry.shape.width).toBeGreaterThan(geometry.shape.height);
		}
	});

	test('bar geometry matches its stored frame ratios and anchors text in the box', () => {
		const bar = getLowerThirdPreset('bar');
		expect(bar).not.toBeNull();
		if (!bar) return;
		const geometry = getLowerThirdGeometry('bar', 1920, 1080);
		expect(geometry).not.toBeNull();
		if (!geometry) return;
		near(geometry.shape.width, 1920 * 0.6);
		near(geometry.shape.height, 1080 * 0.14);
		near(geometry.shape.centerX, 960);
		near(geometry.shape.centerY, 1080 * 0.8);
		near(geometry.shape.left, 960 - geometry.shape.width / 2);
		near(geometry.shape.top, 1080 * 0.8 - geometry.shape.height / 2);
		near(geometry.text.centerX, geometry.shape.centerX);
		near(geometry.text.centerY, geometry.shape.centerY);
	});

	test('presets differ in position, shape size and text treatment', () => {
		const bar = getLowerThirdGeometry('bar', 1600, 900);
		const minimal = getLowerThirdGeometry('minimal', 1600, 900);
		const accent = getLowerThirdGeometry('accent', 1600, 900);
		expect(bar && minimal && accent).toBeTruthy();
		if (!bar || !minimal || !accent) return;

		expect(minimal.shape.width).toBeLessThan(bar.shape.width);
		expect(minimal.shape.height).toBeLessThan(bar.shape.height);
		expect(accent.shape.width).toBeGreaterThan(minimal.shape.width);
		expect(accent.shape.width).toBeLessThan(bar.shape.width);
		expect(minimal.shape.centerY).toBeGreaterThan(bar.shape.centerY);

		const barPreset = getLowerThirdPreset('bar');
		const minimalPreset = getLowerThirdPreset('minimal');
		const accentPreset = getLowerThirdPreset('accent');
		expect(barPreset?.shapeStyle.fill).not.toBe(minimalPreset?.shapeStyle.fill);
		expect(accentPreset?.textStyle.textTransform).toBe('uppercase');
		expect(minimalPreset?.textStyle.color).not.toBe(barPreset?.textStyle.color);
	});

	test('returns null geometry for invalid frame sizes', () => {
		expect(getLowerThirdGeometry('bar', 0, 1080)).toBeNull();
		expect(getLowerThirdGeometry('bar', 1920, -1)).toBeNull();
		expect(getLowerThirdGeometry('bar', Number.NaN, 1080)).toBeNull();
	});
});

describe('shape size ratios', () => {
	test('default shapes keep the original 36% x 24% box', () => {
		const geometry = getShapeGeometry(DEFAULT_SHAPE_STYLE, 1000, 500);
		near(geometry.width, 360);
		near(geometry.height, 120);
	});

	test('optional ratios resize the box and survive normalising', () => {
		const normalized = normalizeShapeStyle({
			...DEFAULT_SHAPE_STYLE,
			widthRatio: 0.5,
			heightRatio: 0.12
		});
		expect(normalized.widthRatio).toBe(0.5);
		expect(normalized.heightRatio).toBe(0.12);
		const geometry = getShapeGeometry(normalized, 1000, 500);
		near(geometry.width, 500);
		near(geometry.height, 60);

		const clamped = normalizeShapeStyle({
			...DEFAULT_SHAPE_STYLE,
			widthRatio: 99,
			heightRatio: 0.0001
		});
		expect(clamped.widthRatio).toBe(3);
		expect(clamped.heightRatio).toBe(0.02);
	});

	test('ratio fields stay absent when not supplied', () => {
		const normalized = normalizeShapeStyle({ ...DEFAULT_SHAPE_STYLE });
		expect('widthRatio' in normalized).toBe(false);
		expect('heightRatio' in normalized).toBe(false);
	});
});

describe('buildLowerThirdClips', () => {
	const ids = { shapeId: 'shape-1', textId: 'text-1' };

	test('builds an editable background shape and title pair at the playhead', () => {
		const clips = buildLowerThirdClips('bar', {
			ids,
			startTime: 2.5,
			shapeName: 'Bar background'
		});
		expect(clips).not.toBeNull();
		if (!clips) return;
		expect(clips).toHaveLength(2);
		const [shapeClip, textClip] = clips;
		expect(shapeClip.id).toBe('shape-1');
		expect(textClip.id).toBe('text-1');
		expect(shapeClip.name).toBe('Bar background');
		expect(textClip.name).toBe(LOWER_THIRD_DEFAULT_TITLE);
		expect(textClip.name).toBe('Name / Title');
		expect(shapeClip.startTime).toBe(2.5);
		expect(textClip.startTime).toBe(2.5);
		expect(shapeClip.duration).toBe(TITLE_DEFAULT_DURATION);
		expect(textClip.duration).toBe(TITLE_DEFAULT_DURATION);
		expect(shapeClip.shapeStyle?.kind).toBe('rectangle');
		expect(shapeClip.textStyle).toBeUndefined();
		expect(textClip.shapeStyle).toBeUndefined();
		expect(textClip.textStyle?.fontFamily).toBe('Inter Variable');
		// no entry animation so frame 0 is visible and the pair stays aligned
		expect(shapeClip.textAnimation).toBeUndefined();
		expect(textClip.textAnimation).toBeUndefined();
		expect(shapeClip.visualTransform?.y).toBe(80);
		expect(textClip.visualTransform?.y).toBe(80);
	});

	test('shape clip comes first so the title stacks above it', () => {
		const clips = buildLowerThirdClips('minimal', {
			ids,
			startTime: 0,
			shapeName: 'Minimal background'
		});
		expect(clips?.map((clip) => clip.id)).toEqual(['shape-1', 'text-1']);
		expect(clips?.[1].visualTransform?.y).toBe(82);
		expect(clips?.[1].textAnimation).toBeUndefined();
	});

	test('uses a fallback duration, clamps negative start and copies styles independently', () => {
		const clips = buildLowerThirdClips('accent', {
			ids,
			startTime: -4,
			duration: 0,
			shapeName: '   '
		});
		expect(clips).not.toBeNull();
		if (!clips) return;
		expect(clips[0].startTime).toBe(0);
		expect(clips[0].duration).toBe(TITLE_DEFAULT_DURATION);
		expect(clips[0].name).toBe('Lower third background');
		expect(clips[1].textStyle?.textTransform).toBe('uppercase');

		const preset = getLowerThirdPreset('accent');
		expect(clips[0].shapeStyle).not.toBe(preset?.shapeStyle);
		expect(clips[1].textStyle).not.toBe(preset?.textStyle);
	});

	test('rejects unknown presets and missing clip ids', () => {
		expect(
			buildLowerThirdClips('nope' as LowerThirdPresetId, {
				ids,
				startTime: 0,
				shapeName: 'Background'
			})
		).toBeNull();
		expect(
			buildLowerThirdClips('bar', {
				ids: { shapeId: '', textId: 'text' },
				startTime: 0,
				shapeName: 'Background'
			})
		).toBeNull();
	});
});
