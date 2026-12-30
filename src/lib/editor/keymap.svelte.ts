import { formatShortcut, isMacOS, normalizeKey, type ShortcutSpec } from '$lib/shortcuts';
import { t } from '$lib/i18n/index.svelte';
import {
	KEYMAP,
	KEYMAP_GROUPS,
	DEFAULT_SHORTCUT_PROFILE,
	isShortcutProfileId,
	keymapEntry,
	profileShortcutSpec,
	sanitizeShortcutSpec,
	type KeymapEntry,
	type KeymapGroup,
	type ShortcutProfileId
} from './keymap';
import {
	parseShortcutProfileImport,
	serializeShortcutProfile,
	type ShortcutProfileImportResult
} from './shortcut-profile-io';

const STORAGE_KEY = 'viko:shortcut-settings:v1';

type ProfileOverrides = Record<string, ShortcutSpec>;
type StoredOverrides = Partial<Record<ShortcutProfileId, ProfileOverrides>>;

type StoredSettings = {
	profileId: ShortcutProfileId;
	overrides: StoredOverrides;
};

function loadStoredSettings(): StoredSettings {
	const fallback: StoredSettings = { profileId: DEFAULT_SHORTCUT_PROFILE, overrides: {} };
	if (typeof window === 'undefined') return fallback;
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return fallback;
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== 'object' || parsed === null) return fallback;
		const record = parsed as Record<string, unknown>;
		const profileId = isShortcutProfileId(record.profileId)
			? record.profileId
			: DEFAULT_SHORTCUT_PROFILE;
		const overrides: StoredOverrides = {};
		if (typeof record.overrides === 'object' && record.overrides !== null) {
			for (const [profileKey, value] of Object.entries(record.overrides)) {
				if (!isShortcutProfileId(profileKey)) continue;
				if (typeof value !== 'object' || value === null) continue;
				const profileOverrides: ProfileOverrides = {};
				for (const [entryId, rawSpec] of Object.entries(value)) {
					if (!keymapEntry(entryId)) continue;
					const spec = sanitizeShortcutSpec(rawSpec);
					if (spec) profileOverrides[entryId] = spec;
				}
				if (Object.keys(profileOverrides).length > 0) overrides[profileKey] = profileOverrides;
			}
		}
		return { profileId, overrides };
	} catch {
		return fallback;
	}
}

const loaded = loadStoredSettings();
let profileId = $state<ShortcutProfileId>(loaded.profileId);
let overrides = $state<StoredOverrides>(loaded.overrides);

function persist() {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ profileId, overrides } satisfies StoredSettings)
		);
	} catch {
		// private mode: keep the choice in memory for this session
	}
}

function effectiveSpec(profile: ShortcutProfileId, id: string): ShortcutSpec {
	const override = overrides[profile]?.[id];
	return override ?? profileShortcutSpec(profile, id);
}

function specsEqual(left: ShortcutSpec, right: ShortcutSpec): boolean {
	if (normalizeKey(left.key) !== normalizeKey(right.key)) return false;
	const leftKeys = (left.keys ?? [left.key]).map(normalizeKey).join('|');
	const rightKeys = (right.keys ?? [right.key]).map(normalizeKey).join('|');
	if (leftKeys !== rightKeys) return false;
	return (
		Boolean(left.ctrl) === Boolean(right.ctrl) &&
		Boolean(left.meta) === Boolean(right.meta) &&
		Boolean(left.ctrlOrMeta) === Boolean(right.ctrlOrMeta) &&
		Boolean(left.shift) === Boolean(right.shift) &&
		Boolean(left.alt) === Boolean(right.alt)
	);
}

function specSignatures(spec: ShortcutSpec): string[] {
	let ctrl = spec.ctrl === true;
	let meta = spec.meta === true;
	if (spec.ctrlOrMeta) {
		if (isMacOS()) meta = true;
		else ctrl = true;
	}
	const modifiers = `${ctrl ? 1 : 0}${meta ? 1 : 0}${spec.alt ? 1 : 0}${spec.shift ? 1 : 0}`;
	const keys = spec.keys && spec.keys.length > 0 ? spec.keys : [spec.key];
	return keys.map((key) => `${modifiers}:${normalizeKey(key)}`);
}

export function activeShortcutProfileId(): ShortcutProfileId {
	return profileId;
}

export function key(id: string): ShortcutSpec {
	if (!keymapEntry(id)) throw new Error(`Unknown keymap entry: ${id}`);
	return effectiveSpec(profileId, id);
}

export function isShortcutModified(id: string): boolean {
	return Boolean(overrides[profileId]?.[id]);
}

export function isShortcutProfileCustomized(profile: ShortcutProfileId = profileId): boolean {
	return Object.keys(overrides[profile] ?? {}).length > 0;
}

export function setShortcutProfile(next: ShortcutProfileId) {
	if (!isShortcutProfileId(next)) return;
	profileId = next;
	persist();
}

export function findShortcutConflict(entryId: string, spec: ShortcutSpec): KeymapEntry | null {
	const wanted = new Set(specSignatures(spec));
	for (const entry of KEYMAP) {
		if (entry.id === entryId) continue;
		const current = effectiveSpec(profileId, entry.id);
		if (specSignatures(current).some((signature) => wanted.has(signature))) return entry;
	}
	return null;
}

export function assignShortcut(entryId: string, spec: ShortcutSpec) {
	const entry = keymapEntry(entryId);
	if (!entry) return;
	const clean = sanitizeShortcutSpec(spec);
	if (!clean) return;
	const nextProfileOverrides: ProfileOverrides = { ...(overrides[profileId] ?? {}) };
	if (specsEqual(clean, profileShortcutSpec(profileId, entryId))) {
		delete nextProfileOverrides[entryId];
	} else {
		nextProfileOverrides[entryId] = clean;
	}
	overrides = { ...overrides, [profileId]: nextProfileOverrides };
	persist();
}

export function resetShortcut(entryId: string) {
	if (!overrides[profileId]?.[entryId]) return;
	const nextProfileOverrides: ProfileOverrides = { ...overrides[profileId] };
	delete nextProfileOverrides[entryId];
	overrides = { ...overrides, [profileId]: nextProfileOverrides };
	persist();
}

export function resetShortcutProfile() {
	overrides = { ...overrides, [profileId]: {} };
	persist();
}

export function exportActiveShortcutProfile(): string {
	return serializeShortcutProfile(profileId, { ...(overrides[profileId] ?? {}) });
}

export function importShortcutProfile(raw: string): ShortcutProfileImportResult {
	const parsed = parseShortcutProfileImport(raw);
	if (!parsed.ok) return parsed;
	const nextOverrides: StoredOverrides = { ...overrides };
	if (Object.keys(parsed.overrides).length > 0) {
		nextOverrides[parsed.profileId] = parsed.overrides;
	} else {
		delete nextOverrides[parsed.profileId];
	}
	overrides = nextOverrides;
	profileId = parsed.profileId;
	persist();
	return parsed;
}

export function labelFor(entry: KeymapEntry): string {
	return formatShortcut(key(entry.id));
}

export function labelOf(entry: KeymapEntry): string {
	return t(entry.label);
}

const GROUP_LABELS: Record<KeymapGroup, Parameters<typeof t>[0]> = {
	File: 'file',
	Edit: 'edit',
	Tools: 'tools',
	Playback: 'playback',
	Timeline: 'timeline',
	View: 'view'
};

export function groupLabel(group: KeymapGroup): string {
	return t(GROUP_LABELS[group]);
}

export function keymapGroups(): { group: KeymapGroup; entries: KeymapEntry[] }[] {
	return KEYMAP_GROUPS.map((group) => ({
		group,
		entries: KEYMAP.filter((entry) => entry.group === group)
	}));
}
