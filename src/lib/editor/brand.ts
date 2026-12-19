import { CAPTION_PRESETS, getCaptionPreset, type CaptionPreset } from '$lib/editor/captions';
import { TEXT_PRESETS, TITLE_FONTS, type TextAnimation, type TextStyle } from '$lib/editor/text';

export const MAX_BRAND_LOGO_BYTES = 5 * 1024 * 1024;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export type BrandPalette = {
	primary: string;
	accent: string;
	text: string;
	background: string;
};

export type BrandLogoMeta = {
	id: string;
	name: string;
	mimeType: string;
	size: number;
};

export type BrandKit = {
	version: 1;
	updatedAt: number;
	logo: BrandLogoMeta | null;
	palette: BrandPalette;
	fontFamily: string;
	captionPresetId: string;
	lowerThirdPresetId: string;
};

export const BRAND_LOWER_THIRD_PRESETS = TEXT_PRESETS.filter(
	(preset) => preset.category === 'lowerThird'
);

export const DEFAULT_BRAND_KIT: BrandKit = {
	version: 1,
	updatedAt: 0,
	logo: null,
	palette: {
		primary: '#0e7490',
		accent: '#f59e0b',
		text: '#ffffff',
		background: '#111827'
	},
	fontFamily: 'Inter Variable',
	captionPresetId: 'caption-default',
	lowerThirdPresetId: 'text-lower-news'
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeColor(value: unknown, fallback: string): string {
	return typeof value === 'string' && HEX_COLOR_PATTERN.test(value)
		? value.toLowerCase()
		: fallback;
}

function sanitizeLogo(value: unknown): BrandLogoMeta | null {
	if (!isRecord(value)) return null;
	if (typeof value.id !== 'string' || !value.id.trim()) return null;
	if (typeof value.name !== 'string' || !value.name.trim()) return null;
	const mimeType = typeof value.mimeType === 'string' ? value.mimeType : 'image/png';
	const size = typeof value.size === 'number' && Number.isFinite(value.size) ? value.size : 0;
	if (!mimeType.startsWith('image/') || size <= 0 || size > MAX_BRAND_LOGO_BYTES) return null;
	return {
		id: value.id.slice(0, 200),
		name: value.name.trim().slice(0, 255),
		mimeType: mimeType.slice(0, 120),
		size
	};
}

export function sanitizeBrandKit(value: unknown): BrandKit | null {
	if (!isRecord(value)) return null;
	const palette = isRecord(value.palette) ? value.palette : {};
	const fontFamily =
		typeof value.fontFamily === 'string' &&
		TITLE_FONTS.some((font) => font.stack === value.fontFamily)
			? value.fontFamily
			: DEFAULT_BRAND_KIT.fontFamily;
	const captionPresetId =
		typeof value.captionPresetId === 'string' &&
		CAPTION_PRESETS.some((preset) => preset.id === value.captionPresetId)
			? value.captionPresetId
			: DEFAULT_BRAND_KIT.captionPresetId;
	const lowerThirdPresetId =
		typeof value.lowerThirdPresetId === 'string' &&
		BRAND_LOWER_THIRD_PRESETS.some((preset) => preset.id === value.lowerThirdPresetId)
			? value.lowerThirdPresetId
			: DEFAULT_BRAND_KIT.lowerThirdPresetId;
	return {
		version: 1,
		updatedAt:
			typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
				? value.updatedAt
				: Date.now(),
		logo: sanitizeLogo(value.logo),
		palette: {
			primary: sanitizeColor(palette.primary, DEFAULT_BRAND_KIT.palette.primary),
			accent: sanitizeColor(palette.accent, DEFAULT_BRAND_KIT.palette.accent),
			text: sanitizeColor(palette.text, DEFAULT_BRAND_KIT.palette.text),
			background: sanitizeColor(palette.background, DEFAULT_BRAND_KIT.palette.background)
		},
		fontFamily,
		captionPresetId,
		lowerThirdPresetId
	};
}

export function cloneBrandKit(kit: BrandKit): BrandKit {
	return {
		...kit,
		logo: kit.logo ? { ...kit.logo } : null,
		palette: { ...kit.palette }
	};
}

function recolorBackground(baseColor: string, color: string): string {
	if (!baseColor || baseColor === 'transparent') return 'transparent';
	const alpha = /^#[0-9a-f]{8}$/i.test(baseColor) ? baseColor.slice(7, 9) : 'cc';
	return `${color.slice(0, 7)}${alpha}`;
}

export function buildBrandCaptionPreset(
	kit: BrandKit,
	presetId: string = kit.captionPresetId
): CaptionPreset {
	const base = getCaptionPreset(presetId) ?? CAPTION_PRESETS[0];
	const hasBox = base.textStyle.backgroundColor !== 'transparent';
	return {
		...base,
		textStyle: {
			...base.textStyle,
			fontFamily: kit.fontFamily,
			color: kit.palette.text,
			backgroundColor: recolorBackground(base.textStyle.backgroundColor, kit.palette.background),
			outlineColor: kit.palette.background,
			backgroundEnabled: base.textStyle.backgroundEnabled ?? hasBox,
			backgroundPadding: base.textStyle.backgroundPadding ?? 10,
			backgroundRadius: base.textStyle.backgroundRadius ?? 6
		}
	};
}

export function buildBrandLowerThirdPreset(
	kit: BrandKit,
	presetId: string = kit.lowerThirdPresetId
): { presetId: string; textStyle: TextStyle; textAnimation: TextAnimation } {
	const base =
		BRAND_LOWER_THIRD_PRESETS.find((preset) => preset.id === presetId) ??
		BRAND_LOWER_THIRD_PRESETS[0] ??
		TEXT_PRESETS[0];
	return {
		presetId: base.id,
		textStyle: {
			...base.textStyle,
			fontFamily: kit.fontFamily,
			color: kit.palette.text,
			backgroundColor: recolorBackground(base.textStyle.backgroundColor, kit.palette.primary),
			backgroundEnabled: true,
			backgroundPadding: base.textStyle.backgroundPadding ?? 10,
			backgroundRadius: base.textStyle.backgroundRadius ?? 6
		},
		textAnimation: base.textAnimation ?? 'lower-third-slide'
	};
}
