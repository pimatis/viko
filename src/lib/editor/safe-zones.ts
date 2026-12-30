// Platform safe-area guides for the preview: normalized 0..1 rectangles for the
// usable safe frame and the platform UI chrome (title, caption, buttons, nav)
// that covers parts of the video. Preview-only; export never reads this module.
// Values are practical approximations of each platform's player overlays.

import type { MessageKey } from '$lib/i18n/en';

export type SafeZonePresetId = 'tiktok' | 'youtube' | 'instagram';
export type SafeZoneId = 'off' | SafeZonePresetId;
export type SafeZoneRatioId = '9:16' | '16:9' | '1:1' | '4:5';

export type NormalizedRect = {
	/** left edge as a fraction of the frame width */
	x: number;
	/** top edge as a fraction of the frame height */
	y: number;
	width: number;
	height: number;
};

export type SafeZoneRegionId = 'header' | 'caption' | 'buttons' | 'navigation' | 'controls';

export type SafeZoneRegion = {
	id: SafeZoneRegionId;
	labelKey: MessageKey;
	rect: NormalizedRect;
};

export type SafeZoneLayout = {
	ratio: SafeZoneRatioId;
	/** usable content frame that stays clear of every UI region */
	safeRect: NormalizedRect;
	/** platform overlay regions that sit on top of the video */
	regions: SafeZoneRegion[];
};

export type SafeZonePreset = {
	id: SafeZonePresetId;
	labelKey: MessageKey;
	hintKey: MessageKey;
	ratios: SafeZoneRatioId[];
	defaultRatio: SafeZoneRatioId;
	layouts: Partial<Record<SafeZoneRatioId, SafeZoneLayout>>;
};

export type SafeZoneAspect = { width?: number; height?: number };

export const SAFE_ZONE_RATIOS: Record<SafeZoneRatioId, { width: number; height: number }> = {
	'9:16': { width: 9, height: 16 },
	'16:9': { width: 16, height: 9 },
	'1:1': { width: 1, height: 1 },
	'4:5': { width: 4, height: 5 }
};

export const SAFE_ZONE_RATIO_IDS: SafeZoneRatioId[] = ['9:16', '16:9', '1:1', '4:5'];

// relative tolerance when matching project ratios to a preset ratio
export const SAFE_ZONE_RATIO_TOLERANCE = 0.02;

export const SAFE_ZONE_STORAGE_KEY = 'viko:safe-zone';

export type SafeZoneStorage = {
	getItem(key: string): string | null;
	setItem?(key: string, value: string): void;
};

export const SAFE_ZONE_PRESETS: SafeZonePreset[] = [
	{
		id: 'tiktok',
		labelKey: 'safeZoneTiktok',
		hintKey: 'safeZoneHintTiktok',
		ratios: ['9:16'],
		defaultRatio: '9:16',
		layouts: {
			'9:16': {
				ratio: '9:16',
				// top header band (0-8%), bottom caption (72-90%) + nav (90-100%),
				// right like/comment/share column (86-100% from 30% to 72%)
				safeRect: { x: 0.04, y: 0.08, width: 0.82, height: 0.64 },
				regions: [
					{
						id: 'header',
						labelKey: 'safeZoneRegionHeader',
						rect: { x: 0, y: 0, width: 1, height: 0.08 }
					},
					{
						id: 'buttons',
						labelKey: 'safeZoneRegionButtons',
						rect: { x: 0.86, y: 0.3, width: 0.14, height: 0.42 }
					},
					{
						id: 'caption',
						labelKey: 'safeZoneRegionCaption',
						rect: { x: 0, y: 0.72, width: 1, height: 0.18 }
					},
					{
						id: 'navigation',
						labelKey: 'safeZoneRegionNavigation',
						rect: { x: 0, y: 0.9, width: 1, height: 0.1 }
					}
				]
			}
		}
	},
	{
		id: 'youtube',
		labelKey: 'safeZoneYoutube',
		hintKey: 'safeZoneHintYoutube',
		ratios: ['16:9'],
		defaultRatio: '16:9',
		layouts: {
			'16:9': {
				ratio: '16:9',
				// landscape player: title band on top, description/controls band
				// at the bottom, no side rail (side recommendations are off-player)
				safeRect: { x: 0.04, y: 0.12, width: 0.92, height: 0.72 },
				regions: [
					{
						id: 'header',
						labelKey: 'safeZoneRegionHeader',
						rect: { x: 0, y: 0, width: 1, height: 0.12 }
					},
					{
						id: 'controls',
						labelKey: 'safeZoneRegionControls',
						rect: { x: 0, y: 0.84, width: 1, height: 0.16 }
					}
				]
			}
		}
	},
	{
		id: 'instagram',
		labelKey: 'safeZoneInstagram',
		hintKey: 'safeZoneHintInstagram',
		ratios: ['1:1', '4:5'],
		defaultRatio: '1:1',
		layouts: {
			'1:1': {
				ratio: '1:1',
				// square feed post: header on top, caption/action bar at the bottom
				safeRect: { x: 0.04, y: 0.08, width: 0.92, height: 0.74 },
				regions: [
					{
						id: 'header',
						labelKey: 'safeZoneRegionHeader',
						rect: { x: 0, y: 0, width: 1, height: 0.08 }
					},
					{
						id: 'caption',
						labelKey: 'safeZoneRegionCaption',
						rect: { x: 0, y: 0.82, width: 1, height: 0.18 }
					}
				]
			},
			'4:5': {
				ratio: '4:5',
				// tall feed post: same bands, proportions tuned for the 4:5 frame
				safeRect: { x: 0.04, y: 0.08, width: 0.92, height: 0.74 },
				regions: [
					{
						id: 'header',
						labelKey: 'safeZoneRegionHeader',
						rect: { x: 0, y: 0, width: 1, height: 0.08 }
					},
					{
						id: 'caption',
						labelKey: 'safeZoneRegionCaption',
						rect: { x: 0, y: 0.82, width: 1, height: 0.18 }
					}
				]
			}
		}
	}
];

export function isSafeZonePresetId(value: unknown): value is SafeZonePresetId {
	return value === 'tiktok' || value === 'youtube' || value === 'instagram';
}

/** resolves any stored or external value, defaulting unknown input to "off" */
export function parseSafeZoneId(value: unknown): SafeZoneId {
	if (typeof value !== 'string') return 'off';
	const trimmed = value.trim();
	if (trimmed === 'off') return 'off';
	return isSafeZonePresetId(trimmed) ? trimmed : 'off';
}

export function getSafeZonePreset(
	id: SafeZoneId | string | null | undefined
): SafeZonePreset | null {
	const parsed = parseSafeZoneId(id);
	if (parsed === 'off') return null;
	return SAFE_ZONE_PRESETS.find((preset) => preset.id === parsed) ?? null;
}

/** project ratio matched to a preset ratio, or null for unsupported ratios */
export function findSafeZoneRatioId(
	aspect: SafeZoneAspect | null | undefined
): SafeZoneRatioId | null {
	const width = Number(aspect?.width);
	const height = Number(aspect?.height);
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
		return null;
	}
	const value = width / height;
	for (const ratioId of SAFE_ZONE_RATIO_IDS) {
		const target = SAFE_ZONE_RATIOS[ratioId];
		const targetValue = target.width / target.height;
		if (Math.abs(value - targetValue) / targetValue <= SAFE_ZONE_RATIO_TOLERANCE) {
			return ratioId;
		}
	}
	return null;
}

/** true when the project ratio matches one of the preset's supported ratios */
export function isSafeZoneCompatibleWithAspect(
	presetId: SafeZoneId | string | null | undefined,
	aspect: SafeZoneAspect | null | undefined
): boolean {
	const preset = getSafeZonePreset(presetId);
	if (!preset) return false;
	const ratioId = findSafeZoneRatioId(aspect);
	return ratioId !== null && preset.ratios.includes(ratioId);
}

/**
 * Layout for the active project ratio, falling back to the preset's default
 * ratio when the project aspect is incompatible (the UI shows a mismatch hint).
 */
export function getSafeZoneLayout(
	presetId: SafeZoneId | string | null | undefined,
	aspect?: SafeZoneAspect | null
): SafeZoneLayout | null {
	const preset = getSafeZonePreset(presetId);
	if (!preset) return null;
	const ratioId = findSafeZoneRatioId(aspect);
	if (ratioId && preset.layouts[ratioId]) return preset.layouts[ratioId];
	return preset.layouts[preset.defaultRatio] ?? null;
}

/** short mismatch hint key, or null when the preset fits the project ratio */
export function getSafeZoneHintKey(
	presetId: SafeZoneId | string | null | undefined,
	aspect: SafeZoneAspect | null | undefined
): MessageKey | null {
	const preset = getSafeZonePreset(presetId);
	if (!preset) return null;
	return isSafeZoneCompatibleWithAspect(preset.id, aspect) ? null : preset.hintKey;
}

export function readSafeZoneId(storage: SafeZoneStorage | null | undefined): SafeZoneId {
	if (!storage) return 'off';
	try {
		return parseSafeZoneId(storage.getItem(SAFE_ZONE_STORAGE_KEY));
	} catch {
		return 'off';
	}
}

export function writeSafeZoneId(
	id: SafeZoneId | string,
	storage: SafeZoneStorage | null | undefined
): void {
	if (!storage?.setItem) return;
	try {
		storage.setItem(SAFE_ZONE_STORAGE_KEY, parseSafeZoneId(id));
	} catch {
		// storage disabled: the choice holds for this session only
	}
}
