/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_CLIP_VISUAL_STYLE,
	MAX_CLIP_BORDER_WIDTH,
	MAX_CLIP_CORNER_RADIUS,
	MAX_CLIP_SHADOW_BLUR,
	MAX_CLIP_SHADOW_OFFSET,
	normalizeClipVisualStyle,
	type ClipVisualStyle
} from './clip-style';
import {
	applyClipStylePreset,
	CLIP_STYLE_PRESETS,
	getActiveClipStylePresetId,
	getClipStylePreset,
	isClipStylePresetActive,
	type ClipStylePresetId
} from './clip-style-presets';

function makeStyle(overrides: Partial<ClipVisualStyle> = {}): ClipVisualStyle {
	return normalizeClipVisualStyle({ ...DEFAULT_CLIP_VISUAL_STYLE, ...overrides });
}

describe('clip style presets', () => {
	test('lists the six complete presets in a stable order', () => {
		expect(CLIP_STYLE_PRESETS.map((preset) => preset.id)).toEqual([
			'clear',
			'thin-border',
			'thick-border',
			'rounded',
			'neon',
			'shadow'
		]);
		expect(new Set(CLIP_STYLE_PRESETS.map((preset) => preset.id)).size).toBe(6);
	});

	test('every preset value survives sanitising and stays inside editor bounds', () => {
		for (const preset of CLIP_STYLE_PRESETS) {
			expect(preset.style).toEqual(normalizeClipVisualStyle(preset.style));
			expect(preset.style.border.width).toBeGreaterThanOrEqual(0);
			expect(preset.style.border.width).toBeLessThanOrEqual(MAX_CLIP_BORDER_WIDTH);
			expect(preset.style.border.color).toMatch(/^#[0-9a-f]{6}$/);
			expect(preset.style.cornerRadius).toBeGreaterThanOrEqual(0);
			expect(preset.style.cornerRadius).toBeLessThanOrEqual(MAX_CLIP_CORNER_RADIUS);
			expect(preset.style.shadow.color).toMatch(/^#[0-9a-f]{6}$/);
			expect(preset.style.shadow.blur).toBeGreaterThanOrEqual(0);
			expect(preset.style.shadow.blur).toBeLessThanOrEqual(MAX_CLIP_SHADOW_BLUR);
			expect(Math.abs(preset.style.shadow.offsetX)).toBeLessThanOrEqual(MAX_CLIP_SHADOW_OFFSET);
			expect(Math.abs(preset.style.shadow.offsetY)).toBeLessThanOrEqual(MAX_CLIP_SHADOW_OFFSET);
			expect(preset.style.shadow.opacity).toBeGreaterThanOrEqual(0);
			expect(preset.style.shadow.opacity).toBeLessThanOrEqual(1);
			// preset definitions must not share mutable nested objects
			expect(preset.style.border).not.toBe(DEFAULT_CLIP_VISUAL_STYLE.border);
			expect(preset.style.shadow).not.toBe(DEFAULT_CLIP_VISUAL_STYLE.shadow);
		}
	});

	test('presets express distinct border and shadow combinations', () => {
		const clear = getClipStylePreset('clear')?.style;
		const thin = getClipStylePreset('thin-border')?.style;
		const thick = getClipStylePreset('thick-border')?.style;
		const rounded = getClipStylePreset('rounded')?.style;
		const neon = getClipStylePreset('neon')?.style;
		const shadow = getClipStylePreset('shadow')?.style;

		expect(clear).toEqual(DEFAULT_CLIP_VISUAL_STYLE);
		expect(thin?.border.enabled).toBe(true);
		expect(thin?.border.width).toBeGreaterThanOrEqual(2);
		expect(thin?.border.width).toBeLessThanOrEqual(3);
		expect(thin?.border.color).toBe('#ffffff');
		expect(thin?.shadow.enabled).toBe(false);

		expect(thick?.border.enabled).toBe(true);
		expect(thick?.border.width).toBe(8);
		expect(thick?.cornerRadius).toBeGreaterThan(0);
		expect(thick?.shadow.enabled).toBe(false);

		expect(rounded?.border.enabled).toBe(false);
		expect(rounded?.cornerRadius).toBeGreaterThan(0);
		expect(rounded?.shadow.enabled).toBe(true);

		expect(neon?.border.enabled).toBe(true);
		expect(neon?.shadow.enabled).toBe(true);
		expect(neon?.shadow.color).toBe(neon?.border.color);
		expect(neon?.shadow.opacity).toBeGreaterThan(rounded?.shadow.opacity ?? 0);

		expect(shadow?.border.enabled).toBe(false);
		expect(shadow?.shadow.enabled).toBe(true);
		expect(shadow?.shadow.blur).toBeGreaterThan(rounded?.shadow.blur ?? 0);
	});
});

describe('clip style preset matching', () => {
	test('matches each applied preset to exactly itself', () => {
		for (const preset of CLIP_STYLE_PRESETS) {
			const style = applyClipStylePreset(preset.id);
			expect(getActiveClipStylePresetId(style)).toBe(preset.id);
			expect(isClipStylePresetActive(style, preset)).toBe(true);
		}
	});

	test('default, missing and normalised styles select the clear preset', () => {
		expect(getActiveClipStylePresetId(DEFAULT_CLIP_VISUAL_STYLE)).toBe('clear');
		expect(getActiveClipStylePresetId(undefined)).toBe('clear');
		expect(getActiveClipStylePresetId(null)).toBe('clear');
		expect(getActiveClipStylePresetId({} as ClipVisualStyle)).toBe('clear');
	});

	test('any custom difference leaves no preset active', () => {
		const thin = makeStyle(getClipStylePreset('thin-border')?.style);
		expect(
			getActiveClipStylePresetId({ ...thin, border: { ...thin.border, width: 4 } })
		).toBeNull();
		expect(
			getActiveClipStylePresetId({ ...thin, border: { ...thin.border, enabled: false } })
		).toBeNull();
		expect(getActiveClipStylePresetId({ ...thin, cornerRadius: 14 })).toBeNull();

		const neon = makeStyle(getClipStylePreset('neon')?.style);
		expect(
			getActiveClipStylePresetId({ ...neon, shadow: { ...neon.shadow, blur: 30 } })
		).toBeNull();
		expect(
			getActiveClipStylePresetId({ ...neon, shadow: { ...neon.shadow, opacity: 0.5 } })
		).toBeNull();

		const custom: ClipVisualStyle = {
			...DEFAULT_CLIP_VISUAL_STYLE,
			border: { enabled: true, width: 20, color: '#ff0000' },
			cornerRadius: 12,
			shadow: { ...DEFAULT_CLIP_VISUAL_STYLE.shadow, enabled: true }
		};
		expect(getActiveClipStylePresetId(custom)).toBeNull();
		expect(isClipStylePresetActive(custom, CLIP_STYLE_PRESETS[0])).toBe(false);
	});

	test('matching ignores colour case through normalisation', () => {
		const neonPreset = getClipStylePreset('neon');
		if (!neonPreset) throw new Error('missing neon preset');
		const upper: ClipVisualStyle = {
			...neonPreset.style,
			border: { ...neonPreset.style.border, color: '#00F0FF' },
			shadow: { ...neonPreset.style.shadow, color: '#00F0FF' }
		};
		expect(getActiveClipStylePresetId(upper)).toBe('neon');
	});
});

describe('applying clip style presets', () => {
	test('clear resets every field back to the neutral default', () => {
		const neon = applyClipStylePreset('neon');
		expect(neon.border.enabled || neon.shadow.enabled || neon.cornerRadius > 0).toBe(true);

		const cleared = applyClipStylePreset('clear');
		expect(cleared).toEqual(DEFAULT_CLIP_VISUAL_STYLE);
		expect(cleared.border.enabled).toBe(false);
		expect(cleared.shadow.enabled).toBe(false);
		expect(cleared.cornerRadius).toBe(0);
		expect(getActiveClipStylePresetId(cleared)).toBe('clear');
	});

	test('applied styles are independent mutable copies', () => {
		const first = applyClipStylePreset('rounded');
		first.border.width = 99;
		first.shadow.opacity = 0;
		first.cornerRadius = 0;
		const second = applyClipStylePreset('rounded');
		const roundedPreset = getClipStylePreset('rounded');
		if (!roundedPreset) throw new Error('missing rounded preset');
		expect(second).toEqual(roundedPreset.style);
		expect(second.border.width).toBe(6);
		expect(second.shadow.opacity).toBe(0.28);
		expect(second.cornerRadius).toBe(36);
		expect(second).not.toBe(first);
		expect(second.border).not.toBe(first.border);
		expect(second.shadow).not.toBe(first.shadow);
	});

	test('unknown preset ids fall back to the neutral default', () => {
		expect(getClipStylePreset('bogus' as ClipStylePresetId)).toBeNull();
		expect(applyClipStylePreset('bogus' as ClipStylePresetId)).toEqual(DEFAULT_CLIP_VISUAL_STYLE);
	});
});
