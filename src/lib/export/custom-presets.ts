// user-defined export presets: pure validation, sanitization and list helpers.
// storage is handled by the caller so this module stays testable in isolation.

export const CUSTOM_PRESET_ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:5'] as const;
export type CustomPresetAspectRatio = (typeof CUSTOM_PRESET_ASPECT_RATIOS)[number];

export const CUSTOM_PRESET_QUALITY_IDS = ['360p', '480p', '720p', '1080p', '4k'] as const;
export type CustomPresetQualityId = (typeof CUSTOM_PRESET_QUALITY_IDS)[number];

export const CUSTOM_PRESET_FRAME_FITS = ['fit', 'fill'] as const;
export type CustomPresetFrameFit = (typeof CUSTOM_PRESET_FRAME_FITS)[number];

export const MAX_CUSTOM_PRESET_NAME_LENGTH = 48;
export const MAX_CUSTOM_PRESETS = 50;

export type CustomExportPreset = {
	id: string;
	label: string;
	aspectRatio: CustomPresetAspectRatio;
	qualityId: CustomPresetQualityId;
	bitrate: string;
	frameFit: CustomPresetFrameFit;
	createdAt: number;
};

export type CustomPresetInput = {
	name: string;
	aspectRatio: string;
	qualityId: string;
	bitrate: string;
	frameFit: string;
};

export type CustomPresetError =
	| 'name-required'
	| 'name-too-long'
	| 'invalid-ratio'
	| 'invalid-quality'
	| 'invalid-bitrate'
	| 'invalid-frame-fit';

export type CreateCustomPresetResult =
	{ ok: true; preset: CustomExportPreset } | { ok: false; error: CustomPresetError };

export function isCustomPresetAspectRatio(value: unknown): value is CustomPresetAspectRatio {
	return (
		typeof value === 'string' && (CUSTOM_PRESET_ASPECT_RATIOS as readonly string[]).includes(value)
	);
}

export function isCustomPresetQualityId(value: unknown): value is CustomPresetQualityId {
	return (
		typeof value === 'string' && (CUSTOM_PRESET_QUALITY_IDS as readonly string[]).includes(value)
	);
}

export function isCustomPresetFrameFit(value: unknown): value is CustomPresetFrameFit {
	return (
		typeof value === 'string' && (CUSTOM_PRESET_FRAME_FITS as readonly string[]).includes(value)
	);
}

export function isCustomExportPresetId(value: unknown): value is string {
	return typeof value === 'string' && /^custom-[a-z0-9-]{1,80}$/.test(value);
}

/** trims and collapses whitespace, then clamps to the maximum length */
export function sanitizeCustomPresetName(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value.replace(/\s+/g, ' ').trim().slice(0, MAX_CUSTOM_PRESET_NAME_LENGTH);
}

/** accepts "8000k", "8000K", "8000" (defaults to k) and "8m" */
export function normalizeCustomPresetBitrate(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim().toLowerCase();
	if (!/^[1-9]\d{0,5}[km]?$/.test(trimmed)) return null;
	return /[km]$/.test(trimmed) ? trimmed : `${trimmed}k`;
}

export function makeUniqueCustomPresetName(base: string, existingLabels: Iterable<string>): string {
	const cleanBase = sanitizeCustomPresetName(base);
	const taken = new Set(
		Array.from(existingLabels, (label) => label.trim().toLowerCase()).filter(Boolean)
	);
	if (!taken.has(cleanBase.toLowerCase())) return cleanBase;
	for (let index = 2; index < 10000; index += 1) {
		const suffix = ` ${index}`;
		const candidate = `${cleanBase.slice(0, MAX_CUSTOM_PRESET_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
		if (!taken.has(candidate.toLowerCase())) return candidate;
	}
	// practically unreachable; keeps the return type total
	return cleanBase.slice(0, MAX_CUSTOM_PRESET_NAME_LENGTH - 4).trimEnd() + ' 999';
}

export function createCustomPresetId(existingIds: Iterable<string> = []): string {
	const taken = new Set(existingIds);
	for (let attempt = 0; attempt < 20; attempt += 1) {
		const randomPart =
			typeof globalThis.crypto?.randomUUID === 'function'
				? globalThis.crypto.randomUUID()
				: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
		const id = `custom-${randomPart.toLowerCase()}`;
		if (!taken.has(id)) return id;
	}
	return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createCustomPreset(
	input: CustomPresetInput,
	existing: readonly CustomExportPreset[] = []
): CreateCustomPresetResult {
	const rawName = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
	if (!rawName) return { ok: false, error: 'name-required' };
	if (rawName.length > MAX_CUSTOM_PRESET_NAME_LENGTH) return { ok: false, error: 'name-too-long' };
	if (!isCustomPresetAspectRatio(input.aspectRatio)) return { ok: false, error: 'invalid-ratio' };
	if (!isCustomPresetQualityId(input.qualityId)) return { ok: false, error: 'invalid-quality' };
	const bitrate = normalizeCustomPresetBitrate(input.bitrate);
	if (!bitrate) return { ok: false, error: 'invalid-bitrate' };
	if (!isCustomPresetFrameFit(input.frameFit)) return { ok: false, error: 'invalid-frame-fit' };
	const label = makeUniqueCustomPresetName(
		rawName,
		existing.map((preset) => preset.label)
	);
	return {
		ok: true,
		preset: {
			id: createCustomPresetId(existing.map((preset) => preset.id)),
			label,
			aspectRatio: input.aspectRatio,
			qualityId: input.qualityId,
			bitrate,
			frameFit: input.frameFit,
			createdAt: Date.now()
		}
	};
}

export function addCustomPreset(
	presets: readonly CustomExportPreset[],
	preset: CustomExportPreset
): CustomExportPreset[] {
	if (presets.some((item) => item.id === preset.id)) return [...presets];
	if (presets.length >= MAX_CUSTOM_PRESETS) return [...presets];
	return [...presets, preset];
}

export function removeCustomPreset(
	presets: readonly CustomExportPreset[],
	id: string
): CustomExportPreset[] {
	return presets.filter((preset) => preset.id !== id);
}

export function serializeCustomPresets(presets: readonly CustomExportPreset[]): string {
	return JSON.stringify(presets);
}

function parseStoredPreset(raw: unknown): CustomExportPreset | null {
	if (!raw || typeof raw !== 'object') return null;
	const record = raw as Record<string, unknown>;
	if (!isCustomExportPresetId(record.id)) return null;
	const label = sanitizeCustomPresetName(record.label);
	if (!label) return null;
	if (!isCustomPresetAspectRatio(record.aspectRatio)) return null;
	if (!isCustomPresetQualityId(record.qualityId)) return null;
	const bitrate = normalizeCustomPresetBitrate(record.bitrate);
	if (!bitrate) return null;
	if (!isCustomPresetFrameFit(record.frameFit)) return null;
	const createdAt =
		typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
			? record.createdAt
			: 0;
	return {
		id: record.id,
		label,
		aspectRatio: record.aspectRatio,
		qualityId: record.qualityId,
		bitrate,
		frameFit: record.frameFit,
		createdAt
	};
}

/** tolerates corrupt JSON and drops entries with invalid fields */
export function parseCustomPresets(raw: unknown): CustomExportPreset[] {
	let data: unknown = raw;
	if (typeof raw === 'string') {
		if (!raw.trim()) return [];
		try {
			data = JSON.parse(raw);
		} catch {
			return [];
		}
	}
	if (!Array.isArray(data)) return [];
	const result: CustomExportPreset[] = [];
	const seenIds = new Set<string>();
	const seenLabels: string[] = [];
	for (const entry of data) {
		const preset = parseStoredPreset(entry);
		if (!preset || seenIds.has(preset.id)) continue;
		preset.label = makeUniqueCustomPresetName(preset.label, seenLabels);
		seenIds.add(preset.id);
		seenLabels.push(preset.label);
		result.push(preset);
		if (result.length >= MAX_CUSTOM_PRESETS) break;
	}
	return result;
}
