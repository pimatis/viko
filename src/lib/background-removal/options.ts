import type { MessageKey } from '$lib/i18n/en';
import type { ClipBackgroundRemoval } from '$lib/editor/timeline';

export const BACKGROUND_REMOVAL_MODEL = 'Xenova/modnet';
export const BACKGROUND_MASK_MAX_WIDTH = 512;
export const DEFAULT_BACKGROUND_FEATHER = 0;
export const MAX_BACKGROUND_FEATHER = 100;

export type BackgroundRemovalPhase = 'loading' | 'segmenting';

export const BACKGROUND_REMOVAL_PROGRESS_KEYS: Record<BackgroundRemovalPhase, MessageKey> = {
	loading: 'backgroundRemovalDownloadingModel',
	segmenting: 'backgroundRemovalAnalyzing'
};

export function clampBackgroundFeather(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_BACKGROUND_FEATHER;
	return Math.min(MAX_BACKGROUND_FEATHER, Math.max(0, value));
}

// feather is a percentage of a small pixel radius relative to the mask edge so
// the same slider value softens a 512px mask progressively without wiping it out
export function getBackgroundFeatherRadius(
	feather: number,
	maskWidth: number,
	maskHeight: number
): number {
	const clamped = clampBackgroundFeather(feather);
	if (clamped <= 0 || maskWidth <= 0 || maskHeight <= 0) return 0;
	return Math.round((clamped / 100) * Math.min(maskWidth, maskHeight) * 0.08);
}

export function isBackgroundRemovalActive(config: ClipBackgroundRemoval | undefined): boolean {
	return Boolean(config?.enabled && config.mask?.dataUrl);
}
