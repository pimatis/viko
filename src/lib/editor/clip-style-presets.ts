import type { MessageKey } from '$lib/i18n/en';
import {
	cloneClipVisualStyle,
	DEFAULT_CLIP_VISUAL_STYLE,
	normalizeClipVisualStyle,
	type ClipVisualStyle
} from './clip-style';

// One-click visual styles for media layers. Every preset defines the complete
// style so applying one never leaves stale border or shadow settings behind.
export type ClipStylePresetId =
	'clear' | 'thin-border' | 'thick-border' | 'rounded' | 'neon' | 'shadow';

export type ClipStylePreset = {
	id: ClipStylePresetId;
	labelKey: MessageKey;
	style: ClipVisualStyle;
};

const PRESET_DEFINITIONS: ClipStylePreset[] = [
	{
		id: 'clear',
		labelKey: 'clipStylePresetClear',
		style: DEFAULT_CLIP_VISUAL_STYLE
	},
	{
		id: 'thin-border',
		labelKey: 'clipStylePresetThinBorder',
		style: {
			border: { enabled: true, width: 3, color: '#ffffff' },
			cornerRadius: 0,
			shadow: {
				enabled: false,
				color: '#000000',
				blur: 24,
				offsetX: 10,
				offsetY: 12,
				opacity: 0.5
			}
		}
	},
	{
		id: 'thick-border',
		labelKey: 'clipStylePresetThickBorder',
		style: {
			border: { enabled: true, width: 8, color: '#ffffff' },
			cornerRadius: 12,
			shadow: {
				enabled: false,
				color: '#000000',
				blur: 24,
				offsetX: 10,
				offsetY: 12,
				opacity: 0.5
			}
		}
	},
	{
		id: 'rounded',
		labelKey: 'clipStylePresetRounded',
		style: {
			border: { enabled: false, width: 6, color: '#ffffff' },
			cornerRadius: 36,
			shadow: {
				enabled: true,
				color: '#000000',
				blur: 18,
				offsetX: 0,
				offsetY: 6,
				opacity: 0.28
			}
		}
	},
	{
		id: 'neon',
		labelKey: 'clipStylePresetNeon',
		style: {
			border: { enabled: true, width: 6, color: '#00f0ff' },
			cornerRadius: 8,
			shadow: {
				enabled: true,
				color: '#00f0ff',
				blur: 32,
				offsetX: 0,
				offsetY: 0,
				opacity: 0.9
			}
		}
	},
	{
		id: 'shadow',
		labelKey: 'clipStylePresetShadow',
		style: {
			border: { enabled: false, width: 6, color: '#ffffff' },
			cornerRadius: 0,
			shadow: {
				enabled: true,
				color: '#000000',
				blur: 40,
				offsetX: 0,
				offsetY: 16,
				opacity: 0.55
			}
		}
	}
];

// sanitise preset definitions through the same normaliser used for saved projects
export const CLIP_STYLE_PRESETS: readonly ClipStylePreset[] = PRESET_DEFINITIONS.map((preset) => ({
	id: preset.id,
	labelKey: preset.labelKey,
	style: normalizeClipVisualStyle(preset.style)
}));

const EPSILON = 1e-6;

function numbersMatch(left: number, right: number): boolean {
	return Math.abs(left - right) <= EPSILON;
}

function colorsMatch(left: string, right: string): boolean {
	return left.toLowerCase() === right.toLowerCase();
}

function stylesMatch(current: ClipVisualStyle, expected: ClipVisualStyle): boolean {
	return (
		current.border.enabled === expected.border.enabled &&
		numbersMatch(current.border.width, expected.border.width) &&
		colorsMatch(current.border.color, expected.border.color) &&
		numbersMatch(current.cornerRadius, expected.cornerRadius) &&
		current.shadow.enabled === expected.shadow.enabled &&
		colorsMatch(current.shadow.color, expected.shadow.color) &&
		numbersMatch(current.shadow.blur, expected.shadow.blur) &&
		numbersMatch(current.shadow.offsetX, expected.shadow.offsetX) &&
		numbersMatch(current.shadow.offsetY, expected.shadow.offsetY) &&
		numbersMatch(current.shadow.opacity, expected.shadow.opacity)
	);
}

export function getClipStylePreset(presetId: ClipStylePresetId): ClipStylePreset | null {
	return CLIP_STYLE_PRESETS.find((preset) => preset.id === presetId) ?? null;
}

// returns an independent copy of the preset's full style; unknown ids fall back
// to the neutral default so callers can always pass the result to a clip
export function applyClipStylePreset(presetId: ClipStylePresetId): ClipVisualStyle {
	const preset = getClipStylePreset(presetId);
	return cloneClipVisualStyle(preset?.style ?? DEFAULT_CLIP_VISUAL_STYLE);
}

export function isClipStylePresetActive(
	style: ClipVisualStyle | undefined | null,
	preset: ClipStylePreset
): boolean {
	return stylesMatch(normalizeClipVisualStyle(style), preset.style);
}

export function getActiveClipStylePresetId(
	style: ClipVisualStyle | undefined | null
): ClipStylePresetId | null {
	const normalized = normalizeClipVisualStyle(style);
	return CLIP_STYLE_PRESETS.find((preset) => stylesMatch(normalized, preset.style))?.id ?? null;
}
