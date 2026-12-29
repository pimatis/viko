/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { StorageLike } from './media-devices';
import {
	DUCK_PREVIEW_STORAGE_KEY,
	duckPreviewForRecording,
	isPreviewSilent,
	readDuckPreviewPreference,
	restorePreviewLevel,
	writeDuckPreviewPreference
} from './preview-audio';

function memoryStorage(): StorageLike & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: (key) => void values.delete(key)
	};
}

describe('preview ducking', () => {
	test('saves the user volume, mutes the preview, and restores the exact level', () => {
		const current = { muted: false, volume: 0.65 };
		const { level, state } = duckPreviewForRecording(current);
		expect(level).toEqual({ muted: true, volume: 0.65 });
		expect(state).toEqual({ active: true, previous: { muted: false, volume: 0.65 } });
		expect(restorePreviewLevel(state)).toEqual({ muted: false, volume: 0.65 });
		// The input object is not mutated.
		expect(current).toEqual({ muted: false, volume: 0.65 });
	});

	test('leaves an already muted preview untouched and restores nothing', () => {
		const current = { muted: true, volume: 0.8 };
		const { level, state } = duckPreviewForRecording(current);
		expect(level).toEqual({ muted: true, volume: 0.8 });
		expect(state).toBeNull();
		expect(restorePreviewLevel(state)).toBeNull();
	});

	test('leaves a zero-volume preview untouched and treats it as silent', () => {
		const current = { muted: false, volume: 0 };
		expect(isPreviewSilent(current)).toBe(true);
		const { level, state } = duckPreviewForRecording(current);
		expect(level).toEqual({ muted: false, volume: 0 });
		expect(state).toBeNull();
		expect(restorePreviewLevel(state)).toBeNull();
	});

	test('restores a muted previous state if a ducked state was created from it', () => {
		expect(restorePreviewLevel({ active: true, previous: { muted: true, volume: 0.35 } })).toEqual({
			muted: true,
			volume: 0.35
		});
	});
});

describe('duck preview preference', () => {
	test('defaults to enabled and persists both choices', () => {
		const storage = memoryStorage();
		expect(readDuckPreviewPreference(storage)).toBe(true);
		writeDuckPreviewPreference(storage, false);
		expect(storage.values.get(DUCK_PREVIEW_STORAGE_KEY)).toBe('false');
		expect(readDuckPreviewPreference(storage)).toBe(false);
		writeDuckPreviewPreference(storage, true);
		expect(readDuckPreviewPreference(storage)).toBe(true);
	});

	test('tolerates missing or throwing storage', () => {
		expect(readDuckPreviewPreference(null)).toBe(true);
		const throwing: StorageLike = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('quota');
			},
			removeItem: () => {
				throw new Error('blocked');
			}
		};
		expect(readDuckPreviewPreference(throwing)).toBe(true);
		expect(() => writeDuckPreviewPreference(throwing, false)).not.toThrow();
	});
});
