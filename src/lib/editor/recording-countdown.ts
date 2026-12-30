import type { StorageLike } from './media-devices';

export const RECORDING_COUNTDOWN_STORAGE_KEY = 'viko:recording:countdown';
export const RECORDING_COUNTDOWN_SECONDS = 3;

export function readRecordingCountdownPreference(
	storage: StorageLike | null | undefined
): boolean {
	if (!storage) return false;
	try {
		const raw = storage.getItem(RECORDING_COUNTDOWN_STORAGE_KEY);
		return raw === 'true' || raw === '1';
	} catch {
		return false;
	}
}

export function writeRecordingCountdownPreference(
	storage: StorageLike | null | undefined,
	enabled: boolean
): void {
	if (!storage) return;
	try {
		storage.setItem(RECORDING_COUNTDOWN_STORAGE_KEY, enabled ? 'true' : 'false');
	} catch {
		// Storage can be unavailable or full; the choice still works for the session.
	}
}
