/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { StorageLike } from './media-devices';
import {
	RECORDING_COUNTDOWN_STORAGE_KEY,
	readRecordingCountdownPreference,
	writeRecordingCountdownPreference
} from './recording-countdown';

function memoryStorage(): StorageLike & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: (key) => void values.delete(key)
	};
}

describe('recording countdown preference', () => {
	test('defaults to off', () => {
		const storage = memoryStorage();
		expect(readRecordingCountdownPreference(storage)).toBe(false);
		expect(readRecordingCountdownPreference(null)).toBe(false);
	});

	test('persists both choices and reads only explicit truthy values', () => {
		const storage = memoryStorage();
		writeRecordingCountdownPreference(storage, true);
		expect(storage.values.get(RECORDING_COUNTDOWN_STORAGE_KEY)).toBe('true');
		expect(readRecordingCountdownPreference(storage)).toBe(true);

		writeRecordingCountdownPreference(storage, false);
		expect(storage.values.get(RECORDING_COUNTDOWN_STORAGE_KEY)).toBe('false');
		expect(readRecordingCountdownPreference(storage)).toBe(false);

		storage.setItem(RECORDING_COUNTDOWN_STORAGE_KEY, '1');
		expect(readRecordingCountdownPreference(storage)).toBe(true);
		for (const raw of ['0', 'yes', '', 'TRUE']) {
			storage.setItem(RECORDING_COUNTDOWN_STORAGE_KEY, raw);
			expect(readRecordingCountdownPreference(storage)).toBe(false);
		}
	});

	test('tolerates throwing storage', () => {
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
		expect(readRecordingCountdownPreference(throwing)).toBe(false);
		expect(() => writeRecordingCountdownPreference(throwing, true)).not.toThrow();
	});
});
