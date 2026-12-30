import type { ShortcutSpec } from '$lib/shortcuts';
import {
	isShortcutProfileId,
	keymapEntry,
	sanitizeShortcutSpec,
	type ShortcutProfileId
} from './keymap';

export const SHORTCUT_PROFILE_FORMAT = 'viko-shortcut-profile';
export const SHORTCUT_PROFILE_VERSION = 1;

export type ShortcutProfileExport = {
	format: typeof SHORTCUT_PROFILE_FORMAT;
	version: typeof SHORTCUT_PROFILE_VERSION;
	profileId: ShortcutProfileId;
	overrides: Record<string, ShortcutSpec>;
};

export type ShortcutProfileImportError = 'invalid-json' | 'invalid-format' | 'invalid-override';

export type ShortcutProfileImportResult =
	| { ok: true; profileId: ShortcutProfileId; overrides: Record<string, ShortcutSpec> }
	| { ok: false; error: ShortcutProfileImportError };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function shortcutProfileFileName(profileId: ShortcutProfileId): string {
	return `viko-shortcuts-${profileId}.json`;
}

export function serializeShortcutProfile(
	profileId: ShortcutProfileId,
	overrides: Record<string, ShortcutSpec>
): string {
	const payload: ShortcutProfileExport = {
		format: SHORTCUT_PROFILE_FORMAT,
		version: SHORTCUT_PROFILE_VERSION,
		profileId,
		overrides
	};
	return JSON.stringify(payload, null, 2);
}

/** Strict import of exported profile JSON; malformed data is rejected with a reason. */
export function parseShortcutProfileImport(raw: string): ShortcutProfileImportResult {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return { ok: false, error: 'invalid-json' };
	}
	if (!isRecord(data)) return { ok: false, error: 'invalid-format' };
	if (data.format !== SHORTCUT_PROFILE_FORMAT) return { ok: false, error: 'invalid-format' };
	if (data.version !== SHORTCUT_PROFILE_VERSION) return { ok: false, error: 'invalid-format' };
	if (!isShortcutProfileId(data.profileId)) return { ok: false, error: 'invalid-format' };
	if (!isRecord(data.overrides)) return { ok: false, error: 'invalid-format' };

	const overrides: Record<string, ShortcutSpec> = {};
	for (const [entryId, rawSpec] of Object.entries(data.overrides)) {
		if (!keymapEntry(entryId)) return { ok: false, error: 'invalid-override' };
		const spec = sanitizeShortcutSpec(rawSpec);
		if (!spec) return { ok: false, error: 'invalid-override' };
		overrides[entryId] = spec;
	}
	return { ok: true, profileId: data.profileId, overrides };
}
