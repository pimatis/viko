// pure helpers for multi-variant export: validation, resolution and dedup.
// the same project can be queued at several ratios and resolutions, so the
// variant list is plain data that can be resolved and tested without UI state.

import type { ExportFrameFit, ExportPreset } from './index';
import type { Track } from '$lib/editor/timeline';

export const MAX_EXPORT_VARIANTS = 6;

export type ExportVariant = {
	/** preset id used for the variant, null for the project's own custom target */
	presetId: string | null;
	label: string;
	shortLabel: string;
	aspectRatio: string;
	ratio: { width: number; height: number };
	qualityId: string;
	width: number;
	height: number;
	bitrate: string;
	frameFit: ExportFrameFit;
};

export type ExportVariantError = 'duplicate' | 'too-many' | 'invalid';

export type AddExportVariantResult =
	| { ok: true; variants: ExportVariant[] }
	| { ok: false; error: ExportVariantError };

export type ExportVariantValidationResult =
	| { ok: true; variants: ExportVariant[] }
	| { ok: false; error: ExportVariantError; duplicateKey?: string };

const ASPECT_RATIO_DIMENSIONS: Record<string, { width: number; height: number }> = {
	'16:9': { width: 16, height: 9 },
	'9:16': { width: 9, height: 16 },
	'1:1': { width: 1, height: 1 },
	'4:5': { width: 4, height: 5 }
};

function roundToEven(value: number): number {
	return Math.max(2, Math.round(value / 2) * 2);
}

/** numeric ratio for a preset aspect label, falling back to widescreen */
export function resolveVariantRatio(aspectRatio: string): { width: number; height: number } {
	const known = ASPECT_RATIO_DIMENSIONS[aspectRatio];
	return known ? { ...known } : { ...ASPECT_RATIO_DIMENSIONS['16:9'] };
}

/** output resolution for a ratio at a given quality's short edge */
export function resolveVariantResolution(
	aspectRatio: string,
	quality: { height: number }
): { width: number; height: number } {
	const ratio = resolveVariantRatio(aspectRatio);
	const qualityHeight =
		Number.isFinite(quality.height) && quality.height > 0 ? quality.height : 1080;
	const shortEdge = roundToEven(qualityHeight);
	if (ratio.width >= ratio.height) {
		return {
			width: roundToEven((shortEdge * ratio.width) / ratio.height),
			height: shortEdge
		};
	}
	return {
		width: shortEdge,
		height: roundToEven((shortEdge * ratio.height) / ratio.width)
	};
}

/** resolves a preset (built-in or custom) into a variant descriptor */
export function createExportVariantFromPreset(preset: ExportPreset): ExportVariant {
	const ratio = resolveVariantRatio(preset.aspectRatio);
	const fallback = resolveVariantResolution(preset.aspectRatio, {
		height: preset.height > 0 ? preset.height : 1080
	});
	const width =
		Number.isFinite(preset.width) && preset.width > 0 ? Math.round(preset.width) : fallback.width;
	const height =
		Number.isFinite(preset.height) && preset.height > 0
			? Math.round(preset.height)
			: fallback.height;
	return {
		presetId: preset.id,
		label: preset.label,
		shortLabel: preset.shortLabel,
		aspectRatio: preset.aspectRatio,
		ratio,
		qualityId: preset.qualityId,
		width,
		height,
		bitrate: preset.bitrate,
		frameFit: preset.frameFit
	};
}

/** stable identity for deduplication: same frame, fit and bitrate is one variant */
export function getExportVariantKey(variant: ExportVariant): string {
	return [
		variant.aspectRatio,
		`${variant.width}x${variant.height}`,
		variant.frameFit,
		variant.bitrate
	].join('|');
}

export function isSameExportVariant(left: ExportVariant, right: ExportVariant): boolean {
	return getExportVariantKey(left) === getExportVariantKey(right);
}

export function isValidExportVariant(variant: unknown): variant is ExportVariant {
	if (!variant || typeof variant !== 'object') return false;
	const candidate = variant as Partial<ExportVariant>;
	return (
		typeof candidate.aspectRatio === 'string' &&
		candidate.aspectRatio.trim().length > 0 &&
		typeof candidate.bitrate === 'string' &&
		candidate.bitrate.trim().length > 0 &&
		Number.isFinite(candidate.width) &&
		(candidate.width ?? 0) > 0 &&
		Number.isFinite(candidate.height) &&
		(candidate.height ?? 0) > 0 &&
		(candidate.frameFit === 'fit' || candidate.frameFit === 'fill')
	);
}

/** keeps the first variant for each output signature */
export function dedupeExportVariants(variants: readonly ExportVariant[]): ExportVariant[] {
	const seen = new Set<string>();
	const result: ExportVariant[] = [];
	for (const variant of variants) {
		const key = getExportVariantKey(variant);
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(variant);
	}
	return result;
}

/** validates the whole list incl. the main export so it cannot be repeated */
export function validateExportVariants(
	main: ExportVariant | null,
	variants: readonly ExportVariant[],
	maxVariants = MAX_EXPORT_VARIANTS
): ExportVariantValidationResult {
	const all = main ? [main, ...variants] : [...variants];
	if (variants.some((variant) => !isValidExportVariant(variant))) {
		return { ok: false, error: 'invalid' };
	}
	if (all.length > maxVariants) return { ok: false, error: 'too-many' };
	const seen = new Set<string>();
	for (const variant of all) {
		const key = getExportVariantKey(variant);
		if (seen.has(key)) return { ok: false, error: 'duplicate', duplicateKey: key };
		seen.add(key);
	}
	return { ok: true, variants: [...variants] };
}

export function addExportVariant(
	existing: readonly ExportVariant[],
	candidate: ExportVariant,
	main: ExportVariant | null = null
): AddExportVariantResult {
	if (!isValidExportVariant(candidate)) return { ok: false, error: 'invalid' };
	if (existing.some((variant) => isSameExportVariant(variant, candidate))) {
		return { ok: false, error: 'duplicate' };
	}
	if (main && isSameExportVariant(main, candidate)) {
		return { ok: false, error: 'duplicate' };
	}
	const next = [...existing, candidate];
	const validation = validateExportVariants(main, next);
	if (!validation.ok) return { ok: false, error: validation.error };
	return { ok: true, variants: next };
}

export function removeExportVariant(
	variants: readonly ExportVariant[],
	key: string
): ExportVariant[] {
	return variants.filter((variant) => getExportVariantKey(variant) !== key);
}

/** fill presets crop untouched clips to cover the frame; fit leaves them alone */
export function applyExportFrameFitToTracks(tracks: Track[], frameFit: ExportFrameFit): Track[] {
	if (frameFit !== 'fill') return tracks;
	return tracks.map((track) => ({
		...track,
		clips: track.clips.map((clip) =>
			clip.framingMode !== 'fill' && !clip.framingZoom && !clip.framingX && !clip.framingY
				? { ...clip, framingMode: 'fill' as const }
				: clip
		)
	}));
}
