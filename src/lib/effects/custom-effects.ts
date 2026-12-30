// user-defined effect presets: pure validation, filter scaling, JSON and
// storage helpers. The module has no browser or Svelte dependencies so it can
// be tested in isolation and reused by preview, export and project documents.

export const CUSTOM_EFFECT_STORAGE_KEY = 'viko:custom-effects';
export const MAX_CUSTOM_EFFECT_NAME_LENGTH = 48;
export const MAX_CUSTOM_EFFECTS = 50;

export const CUSTOM_EFFECT_PARAM_KEYS = [
	'brightness',
	'contrast',
	'saturate',
	'hueRotate',
	'blur',
	'grayscale',
	'sepia'
] as const;

export type CustomEffectParamKey = (typeof CUSTOM_EFFECT_PARAM_KEYS)[number];

export type CustomEffectParams = {
	brightness: number;
	contrast: number;
	saturate: number;
	hueRotate: number;
	blur: number;
	grayscale: number;
	sepia: number;
};

export const CUSTOM_EFFECT_PARAM_SPECS: Record<
	CustomEffectParamKey,
	{ min: number; max: number; defaultValue: number; step: number; unit: string }
> = {
	brightness: { min: 0, max: 200, defaultValue: 100, step: 1, unit: '%' },
	contrast: { min: 0, max: 200, defaultValue: 100, step: 1, unit: '%' },
	saturate: { min: 0, max: 200, defaultValue: 100, step: 1, unit: '%' },
	hueRotate: { min: -180, max: 180, defaultValue: 0, step: 1, unit: 'deg' },
	blur: { min: 0, max: 20, defaultValue: 0, step: 0.1, unit: 'px' },
	grayscale: { min: 0, max: 100, defaultValue: 0, step: 1, unit: '%' },
	sepia: { min: 0, max: 100, defaultValue: 0, step: 1, unit: '%' }
};

export const DEFAULT_CUSTOM_EFFECT_PARAMS: CustomEffectParams = {
	brightness: 100,
	contrast: 100,
	saturate: 100,
	hueRotate: 0,
	blur: 0,
	grayscale: 0,
	sepia: 0
};

export type CustomEffectPreset = {
	id: string;
	name: string;
	params: CustomEffectParams;
	createdAt: number;
};

/** self-contained copy stored on a clip so the effect survives preset deletion */
export type CustomEffectSnapshot = {
	name: string;
	params: CustomEffectParams;
};

export type CustomEffectInput = {
	name: string;
	params: Partial<CustomEffectParams>;
};

export type CustomEffectError = 'name-required' | 'name-too-long';

export type CreateCustomEffectResult =
	| { ok: true; preset: CustomEffectPreset }
	| { ok: false; error: CustomEffectError };

export type CustomEffectImportError =
	| 'invalid-json'
	| 'invalid-format'
	| 'invalid-preset'
	| 'empty';

export type CustomEffectImportResult =
	| { ok: true; presets: CustomEffectPreset[] }
	| { ok: false; error: CustomEffectImportError };

export type CustomEffectImportOutcome =
	| { ok: true; added: number }
	| { ok: false; error: CustomEffectImportError };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

export function clampCustomEffectParam(key: CustomEffectParamKey, value: unknown): number {
	const spec = CUSTOM_EFFECT_PARAM_SPECS[key];
	return clampNumber(value, spec.min, spec.max, spec.defaultValue);
}

export function isCustomEffectPresetId(value: unknown): value is string {
	return typeof value === 'string' && /^custom-[a-z0-9-]{1,80}$/.test(value);
}

/** trims and collapses whitespace, then clamps to the maximum length */
export function sanitizeCustomEffectName(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value.replace(/\s+/g, ' ').trim().slice(0, MAX_CUSTOM_EFFECT_NAME_LENGTH);
}

/** clamps every known parameter; missing or non-finite values fall back to neutral */
export function sanitizeCustomEffectParams(value: unknown): CustomEffectParams {
	if (!isRecord(value)) return { ...DEFAULT_CUSTOM_EFFECT_PARAMS };
	const result = { ...DEFAULT_CUSTOM_EFFECT_PARAMS };
	for (const key of CUSTOM_EFFECT_PARAM_KEYS) {
		result[key] = clampCustomEffectParam(key, value[key]);
	}
	return result;
}

export function createCustomEffectId(existingIds: Iterable<string> = []): string {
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

export function makeUniqueCustomEffectName(
	base: string,
	existingNames: Iterable<string>,
	ignoreName?: string
): string {
	const cleanBase = sanitizeCustomEffectName(base);
	const taken = new Set(
		Array.from(existingNames, (name) => name.trim().toLowerCase()).filter(
			(name) => name && name !== ignoreName?.trim().toLowerCase()
		)
	);
	if (!taken.has(cleanBase.toLowerCase())) return cleanBase;
	for (let index = 2; index < 10000; index += 1) {
		const suffix = ` ${index}`;
		const candidate = `${cleanBase.slice(0, MAX_CUSTOM_EFFECT_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
		if (!taken.has(candidate.toLowerCase())) return candidate;
	}
	return cleanBase.slice(0, MAX_CUSTOM_EFFECT_NAME_LENGTH - 4).trimEnd() + ' 999';
}

function validateInputName(name: unknown): { ok: true; name: string } | { ok: false; error: CustomEffectError } {
	const raw = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
	if (!raw) return { ok: false, error: 'name-required' };
	if (raw.length > MAX_CUSTOM_EFFECT_NAME_LENGTH) return { ok: false, error: 'name-too-long' };
	return { ok: true, name: raw };
}

export function createCustomEffect(
	input: CustomEffectInput,
	existing: readonly CustomEffectPreset[] = []
): CreateCustomEffectResult {
	const nameResult = validateInputName(input.name);
	if (!nameResult.ok) return nameResult;
	const name = makeUniqueCustomEffectName(
		nameResult.name,
		existing.map((preset) => preset.name)
	);
	return {
		ok: true,
		preset: {
			id: createCustomEffectId(existing.map((preset) => preset.id)),
			name,
			params: sanitizeCustomEffectParams(input.params),
			createdAt: Date.now()
		}
	};
}

export function updateCustomEffect(
	preset: CustomEffectPreset,
	input: CustomEffectInput,
	existing: readonly CustomEffectPreset[] = []
): CreateCustomEffectResult {
	const nameResult = validateInputName(input.name);
	if (!nameResult.ok) return nameResult;
	const name = makeUniqueCustomEffectName(
		nameResult.name,
		existing.map((item) => item.name),
		preset.name
	);
	return {
		ok: true,
		preset: {
			id: preset.id,
			name,
			params: sanitizeCustomEffectParams(input.params),
			createdAt: preset.createdAt
		}
	};
}

export function addCustomEffect(
	presets: readonly CustomEffectPreset[],
	preset: CustomEffectPreset
): CustomEffectPreset[] {
	const withoutSame = presets.filter((item) => item.id !== preset.id);
	if (withoutSame.length >= MAX_CUSTOM_EFFECTS && !presets.some((item) => item.id === preset.id)) {
		return [...presets];
	}
	return [...withoutSame, preset];
}

export function removeCustomEffect(
	presets: readonly CustomEffectPreset[],
	id: string
): CustomEffectPreset[] {
	return presets.filter((preset) => preset.id !== id);
}

function formatFilterNumber(value: number): string {
	const rounded = Math.round(value * 100) / 100;
	return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** scales the target parameters towards neutral by strength (0-100) */
export function scaleCustomEffectParams(
	params: CustomEffectParams,
	intensity = 100
): CustomEffectParams {
	const safe = sanitizeCustomEffectParams(params);
	const strength =
		typeof intensity === 'number' && Number.isFinite(intensity)
			? Math.min(100, Math.max(0, intensity)) / 100
			: 1;
	return {
		brightness: 100 + (safe.brightness - 100) * strength,
		contrast: 100 + (safe.contrast - 100) * strength,
		saturate: 100 + (safe.saturate - 100) * strength,
		hueRotate: safe.hueRotate * strength,
		blur: safe.blur * strength,
		grayscale: safe.grayscale * strength,
		sepia: safe.sepia * strength
	};
}

/**
 * CSS/canvas filter string for the given params and intensity. Returns an
 * empty string when the result is neutral so callers can skip the filter.
 */
export function buildCustomEffectFilter(
	params: CustomEffectParams,
	intensity = 100
): string {
	const strength =
		typeof intensity === 'number' && Number.isFinite(intensity)
			? Math.min(100, Math.max(0, intensity)) / 100
			: 1;
	if (strength <= 0) return '';
	const scaled = scaleCustomEffectParams(params, intensity);
	const parts: string[] = [];
	if (Math.abs(scaled.brightness - 100) > 0.001) {
		parts.push(`brightness(${formatFilterNumber(scaled.brightness)}%)`);
	}
	if (Math.abs(scaled.contrast - 100) > 0.001) {
		parts.push(`contrast(${formatFilterNumber(scaled.contrast)}%)`);
	}
	if (Math.abs(scaled.saturate - 100) > 0.001) {
		parts.push(`saturate(${formatFilterNumber(scaled.saturate)}%)`);
	}
	if (Math.abs(scaled.hueRotate) > 0.001) {
		parts.push(`hue-rotate(${formatFilterNumber(scaled.hueRotate)}deg)`);
	}
	if (scaled.blur > 0.001) parts.push(`blur(${formatFilterNumber(scaled.blur)}px)`);
	if (scaled.grayscale > 0.001) {
		parts.push(`grayscale(${formatFilterNumber(scaled.grayscale)}%)`);
	}
	if (scaled.sepia > 0.001) parts.push(`sepia(${formatFilterNumber(scaled.sepia)}%)`);
	return parts.join(' ');
}

/** same as buildCustomEffectFilter, falling back to 'none' for CSS style use */
export function customEffectCssFilter(params: CustomEffectParams, intensity = 100): string {
	return buildCustomEffectFilter(params, intensity) || 'none';
}

export function createCustomEffectSnapshot(preset: CustomEffectPreset): CustomEffectSnapshot {
	return { name: preset.name, params: { ...preset.params } };
}

export function sanitizeCustomEffectSnapshot(value: unknown): CustomEffectSnapshot | null {
	if (!isRecord(value)) return null;
	const name = sanitizeCustomEffectName(value.name);
	if (!name) return null;
	if (!isRecord(value.params)) return null;
	return { name, params: sanitizeCustomEffectParams(value.params) };
}

function parseStoredPreset(raw: unknown): CustomEffectPreset | null {
	if (!isRecord(raw)) return null;
	if (!isCustomEffectPresetId(raw.id)) return null;
	const name = sanitizeCustomEffectName(raw.name);
	if (!name) return null;
	if (!isRecord(raw.params)) return null;
	return {
		id: raw.id,
		name,
		params: sanitizeCustomEffectParams(raw.params),
		createdAt:
			typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0
	};
}

/** tolerates corrupt JSON and drops entries with invalid fields */
export function parseCustomEffects(raw: unknown): CustomEffectPreset[] {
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
	const result: CustomEffectPreset[] = [];
	const seenIds = new Set<string>();
	const seenNames: string[] = [];
	for (const entry of data) {
		const preset = parseStoredPreset(entry);
		if (!preset || seenIds.has(preset.id)) continue;
		preset.name = makeUniqueCustomEffectName(preset.name, seenNames);
		seenIds.add(preset.id);
		seenNames.push(preset.name);
		result.push(preset);
		if (result.length >= MAX_CUSTOM_EFFECTS) break;
	}
	return result;
}

export function serializeCustomEffects(presets: readonly CustomEffectPreset[]): string {
	return JSON.stringify(presets, null, 2);
}

function parseImportedPreset(raw: unknown): CustomEffectPreset | null {
	if (!isRecord(raw)) return null;
	if (typeof raw.name !== 'string') return null;
	const name = raw.name.replace(/\s+/g, ' ').trim();
	if (!name || name.length > MAX_CUSTOM_EFFECT_NAME_LENGTH) return null;
	if (!isRecord(raw.params)) return null;
	for (const key of CUSTOM_EFFECT_PARAM_KEYS) {
		const value = raw.params[key];
		if (typeof value !== 'number' || !Number.isFinite(value)) return null;
	}
	return {
		id: isCustomEffectPresetId(raw.id) ? raw.id : createCustomEffectId(),
		name,
		params: sanitizeCustomEffectParams(raw.params),
		createdAt:
			typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now()
	};
}

/** strict import of exported JSON; unknown fields are ignored, invalid data is rejected */
export function parseCustomEffectsImport(raw: string): CustomEffectImportResult {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return { ok: false, error: 'invalid-json' };
	}
	if (isRecord(data) && Array.isArray(data.presets)) data = data.presets;
	if (!Array.isArray(data)) return { ok: false, error: 'invalid-format' };
	if (data.length === 0) return { ok: false, error: 'empty' };
	const presets: CustomEffectPreset[] = [];
	const seenIds = new Set<string>();
	for (const entry of data) {
		const preset = parseImportedPreset(entry);
		if (!preset) return { ok: false, error: 'invalid-preset' };
		if (seenIds.has(preset.id)) preset.id = createCustomEffectId(seenIds);
		preset.name = makeUniqueCustomEffectName(
			preset.name,
			presets.map((item) => item.name)
		);
		seenIds.add(preset.id);
		presets.push(preset);
		if (presets.length >= MAX_CUSTOM_EFFECTS) break;
	}
	return { ok: true, presets };
}

export function mergeImportedCustomEffects(
	existing: readonly CustomEffectPreset[],
	imported: readonly CustomEffectPreset[]
): { presets: CustomEffectPreset[]; added: number } {
	const next = [...existing];
	let added = 0;
	for (const preset of imported) {
		if (next.length >= MAX_CUSTOM_EFFECTS) break;
		const idTaken = next.some((item) => item.id === preset.id);
		const id = idTaken ? createCustomEffectId(next.map((item) => item.id)) : preset.id;
		const name = makeUniqueCustomEffectName(
			preset.name,
			next.map((item) => item.name)
		);
		next.push({ ...preset, id, name, params: { ...preset.params } });
		added += 1;
	}
	return { presets: next, added };
}
