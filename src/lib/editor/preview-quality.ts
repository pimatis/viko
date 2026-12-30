// Preview-only render quality for canvas-backed preview layers. Only the
// backing store size changes: CSS size, aspect ratio, timeline and export stay
// untouched. Stored under `viko:preview-quality`.

import type { MessageKey } from '$lib/i18n/en';

export type PreviewQualityId = 'full' | 'half' | 'quarter';

export type PreviewQualityOption = {
	id: PreviewQualityId;
	labelKey: MessageKey;
	/** multiplier applied to the preview canvas backing store */
	scale: number;
};

export type PreviewQualityStorage = {
	getItem(key: string): string | null;
	setItem?(key: string, value: string): void;
};

export const PREVIEW_QUALITY_STORAGE_KEY = 'viko:preview-quality';

export const PREVIEW_QUALITY_OPTIONS: readonly PreviewQualityOption[] = [
	{ id: 'full', labelKey: 'previewQualityFull', scale: 1 },
	{ id: 'half', labelKey: 'previewQualityHalf', scale: 0.5 },
	{ id: 'quarter', labelKey: 'previewQualityQuarter', scale: 0.25 }
];

export function parsePreviewQuality(value: unknown): PreviewQualityId {
	if (typeof value !== 'string') return 'full';
	const trimmed = value.trim().toLowerCase();
	return trimmed === 'half' || trimmed === 'quarter' ? trimmed : 'full';
}

export function getPreviewQualityOption(
	id: PreviewQualityId | string | null | undefined
): PreviewQualityOption {
	const parsed = parsePreviewQuality(id);
	return (
		PREVIEW_QUALITY_OPTIONS.find((option) => option.id === parsed) ?? PREVIEW_QUALITY_OPTIONS[0]
	);
}

export function getPreviewQualityScale(id: PreviewQualityId | string | null | undefined): number {
	return getPreviewQualityOption(id).scale;
}

/**
 * Backing buffer dimensions for a preview canvas whose CSS box is
 * `clientWidth` x `clientHeight`. `maxEdge` mirrors the existing per-pixel
 * grading cap, applied before the quality multiplier.
 */
export function getPreviewCanvasSize(
	clientWidth: number,
	clientHeight: number,
	quality: PreviewQualityId | string | null | undefined,
	maxEdge = 0
): { width: number; height: number } {
	const width = Number.isFinite(clientWidth) && clientWidth > 0 ? clientWidth : 1;
	const height = Number.isFinite(clientHeight) && clientHeight > 0 ? clientHeight : 1;
	const longestEdge = Math.max(width, height);
	const edgeScale =
		Number.isFinite(maxEdge) && maxEdge > 0 && longestEdge > maxEdge ? maxEdge / longestEdge : 1;
	const scale = edgeScale * getPreviewQualityScale(quality);
	return {
		width: Math.max(2, Math.round(width * scale)),
		height: Math.max(2, Math.round(height * scale))
	};
}

export function readPreviewQuality(
	storage: PreviewQualityStorage | null | undefined
): PreviewQualityId {
	if (!storage) return 'full';
	try {
		return parsePreviewQuality(storage.getItem(PREVIEW_QUALITY_STORAGE_KEY));
	} catch {
		return 'full';
	}
}

export function writePreviewQuality(
	id: PreviewQualityId | string,
	storage: PreviewQualityStorage | null | undefined
): void {
	if (!storage?.setItem) return;
	try {
		storage.setItem(PREVIEW_QUALITY_STORAGE_KEY, parsePreviewQuality(id));
	} catch {
		// storage disabled: the choice holds for this session only
	}
}
