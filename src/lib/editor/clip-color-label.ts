// Pure helpers for clip colour labels. Kept free of Svelte/runtime imports so
// they can be exercised directly in unit tests.
import type { MessageKey } from '$lib/i18n/en';

export const CLIP_COLOR_LABELS = [
	'red',
	'orange',
	'yellow',
	'green',
	'blue',
	'purple',
	'pink'
] as const;

export type ClipColorLabel = (typeof CLIP_COLOR_LABELS)[number];
export type ClipColorOptionId = 'none' | ClipColorLabel;

export type ClipColorOption = {
	id: ClipColorOptionId;
	hex: string | null;
};

export const CLIP_COLOR_PALETTE: readonly ClipColorOption[] = [
	{ id: 'none', hex: null },
	{ id: 'red', hex: '#ef4444' },
	{ id: 'orange', hex: '#f97316' },
	{ id: 'yellow', hex: '#eab308' },
	{ id: 'green', hex: '#22c55e' },
	{ id: 'blue', hex: '#3b82f6' },
	{ id: 'purple', hex: '#a855f7' },
	{ id: 'pink', hex: '#ec4899' }
];

export const CLIP_COLOR_LABEL_KEYS: Record<ClipColorOptionId, MessageKey> = {
	none: 'clipColorNone',
	red: 'clipColorRed',
	orange: 'clipColorOrange',
	yellow: 'clipColorYellow',
	green: 'clipColorGreen',
	blue: 'clipColorBlue',
	purple: 'clipColorPurple',
	pink: 'clipColorPink'
};

const LABEL_SET: ReadonlySet<string> = new Set(CLIP_COLOR_LABELS);

export function isClipColorOptionId(value: unknown): value is ClipColorOptionId {
	return value === 'none' || (typeof value === 'string' && LABEL_SET.has(value));
}

/** Unknown, missing or `none` values fall back to the default (no label). */
export function sanitizeClipColorLabel(value: unknown): ClipColorLabel | undefined {
	return typeof value === 'string' && LABEL_SET.has(value) ? (value as ClipColorLabel) : undefined;
}

export function normalizeClipColorOption(value: unknown): ClipColorOptionId {
	return sanitizeClipColorLabel(value) ?? 'none';
}

export function getClipColorHex(value: unknown): string | null {
	const label = sanitizeClipColorLabel(value);
	if (!label) return null;
	return CLIP_COLOR_PALETTE.find((option) => option.id === label)?.hex ?? null;
}

export type ColorLabelClip = {
	id: string;
	colorLabel?: ClipColorLabel;
};

export type ColorLabelTrack<TClip extends ColorLabelClip = ColorLabelClip> = {
	locked?: boolean;
	clips: TClip[];
};

export function getClipColorLabel(clip: Pick<ColorLabelClip, 'colorLabel'>): ClipColorOptionId {
	return normalizeClipColorOption(clip.colorLabel);
}

/** Returns the shared label, or null when the selection is empty or mixed. */
export function getCommonClipColorLabel(
	clips: readonly Pick<ColorLabelClip, 'colorLabel'>[]
): ClipColorOptionId | null {
	if (clips.length === 0) return null;
	const first = getClipColorLabel(clips[0]);
	return clips.every((clip) => getClipColorLabel(clip) === first) ? first : null;
}

/**
 * Collects every clip id carrying the given label across all tracks, including
 * locked tracks. `none`, unknown or empty labels match nothing.
 */
export function getClipIdsWithColorLabel<
	TClip extends ColorLabelClip,
	TTrack extends ColorLabelTrack<TClip>
>(tracks: readonly TTrack[], colorLabel: unknown): string[] {
	const wanted = sanitizeClipColorLabel(colorLabel);
	if (!wanted) return [];
	const ids: string[] = [];
	for (const track of tracks) {
		for (const clip of track.clips) {
			if (getClipColorLabel(clip) === wanted) ids.push(clip.id);
		}
	}
	return ids;
}

/**
 * Applies one label to every matching clip on unlocked tracks in a single
 * transform. The `none` option removes the field so the default stays clean.
 */
export function applyClipColorLabelToTracks<
	TClip extends ColorLabelClip,
	TTrack extends ColorLabelTrack<TClip>
>(tracks: TTrack[], clipIds: readonly string[], colorLabel: ClipColorOptionId): TTrack[] {
	const wanted = new Set(clipIds);
	if (wanted.size === 0) return tracks;
	const normalized = normalizeClipColorOption(colorLabel);
	const stored = normalized === 'none' ? undefined : normalized;
	let changed = false;
	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		let trackChanged = false;
		const nextClips = track.clips.map((clip) => {
			if (!wanted.has(clip.id)) return clip;
			const current = clip.colorLabel;
			if (stored === undefined ? current === undefined : current === stored) return clip;
			trackChanged = true;
			const { colorLabel: _old, ...rest } = clip;
			return (stored === undefined ? rest : { ...rest, colorLabel: stored }) as TClip;
		});
		if (!trackChanged) return track;
		changed = true;
		return { ...track, clips: nextClips };
	});
	return changed ? nextTracks : tracks;
}
