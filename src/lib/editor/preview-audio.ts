import type { StorageLike } from './media-devices';

export type PreviewAudioLevel = {
	muted: boolean;
	volume: number;
};

export type PreviewDuckState = {
	active: true;
	previous: PreviewAudioLevel;
};

export type PreviewDuckResult = {
	level: PreviewAudioLevel;
	state: PreviewDuckState | null;
};

export const DUCK_PREVIEW_STORAGE_KEY = 'viko:voiceover:duck-preview';

export function isPreviewSilent(level: PreviewAudioLevel): boolean {
	return level.muted || !(level.volume > 0);
}

/**
 * Save the user's preview level and mute the preview for the recording.
 * An already silent preview is left untouched and needs no restore.
 */
export function duckPreviewForRecording(current: PreviewAudioLevel): PreviewDuckResult {
	const previous: PreviewAudioLevel = { muted: current.muted, volume: current.volume };
	if (isPreviewSilent(previous)) {
		return { level: previous, state: null };
	}
	return {
		level: { muted: true, volume: previous.volume },
		state: { active: true, previous }
	};
}

/** Return the exact pre-recording level, or null when nothing was ducked. */
export function restorePreviewLevel(state: PreviewDuckState | null): PreviewAudioLevel | null {
	if (!state?.active) return null;
	return { muted: state.previous.muted, volume: state.previous.volume };
}

export function readDuckPreviewPreference(storage: StorageLike | null | undefined): boolean {
	if (!storage) return true;
	try {
		const raw = storage.getItem(DUCK_PREVIEW_STORAGE_KEY);
		if (raw === 'false' || raw === '0') return false;
		return true;
	} catch {
		return true;
	}
}

export function writeDuckPreviewPreference(
	storage: StorageLike | null | undefined,
	enabled: boolean
): void {
	if (!storage) return;
	try {
		storage.setItem(DUCK_PREVIEW_STORAGE_KEY, enabled ? 'true' : 'false');
	} catch {
		// Storage can be unavailable or full; the choice still works for the session.
	}
}
