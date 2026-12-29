/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	DEVICE_STORAGE_KEYS,
	isDeviceUnavailableError,
	isPermissionDeniedError,
	listDeviceOptions,
	mediaErrorName,
	readDevicePreference,
	resolveDeviceSelection,
	withDeviceId,
	writeDevicePreference,
	type StorageLike
} from './media-devices';

const devices = [
	{ deviceId: 'cam-1', kind: 'videoinput', label: 'FaceTime HD Camera' },
	{ deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in Microphone' },
	{ deviceId: 'cam-2', kind: 'videoinput', label: '  USB Camera  ' },
	{ deviceId: 'mic-2', kind: 'audioinput', label: '' },
	{ deviceId: 'speaker-1', kind: 'audiooutput', label: 'Speakers' },
	{ deviceId: '', kind: 'videoinput', label: 'Default without id' }
];

function memoryStorage(): StorageLike & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: (key) => void values.delete(key)
	};
}

describe('device list extraction', () => {
	test('filters by kind and skips entries without a usable id', () => {
		const cameras = listDeviceOptions(devices, 'camera', (n) => `Camera ${n}`);
		expect(cameras).toEqual([
			{ id: 'cam-1', label: 'FaceTime HD Camera' },
			{ id: 'cam-2', label: 'USB Camera' }
		]);

		const microphones = listDeviceOptions(devices, 'microphone', (n) => `Microphone ${n}`);
		expect(microphones).toEqual([
			{ id: 'mic-1', label: 'Built-in Microphone' },
			{ id: 'mic-2', label: 'Microphone 2' }
		]);
	});

	test('uses fallback labels with the position in the filtered list', () => {
		const unnamed = [
			{ deviceId: 'c1', kind: 'videoinput', label: '' },
			{ deviceId: 'c2', kind: 'videoinput', label: '   ' },
			{ deviceId: 'm1', kind: 'audioinput', label: null }
		];
		expect(listDeviceOptions(unnamed, 'camera', (n) => `Camera ${n}`)).toEqual([
			{ id: 'c1', label: 'Camera 1' },
			{ id: 'c2', label: 'Camera 2' }
		]);
		expect(listDeviceOptions(unnamed, 'microphone', (n) => `Mic ${n}`)).toEqual([
			{ id: 'm1', label: 'Mic 1' }
		]);
		expect(listDeviceOptions([], 'camera', (n) => `Camera ${n}`)).toEqual([]);
	});
});

describe('stored device selection', () => {
	const options = [
		{ id: 'cam-1', label: 'Camera 1' },
		{ id: 'cam-2', label: 'Camera 2' }
	];

	test('keeps a stored id that is still available and empty selects the default', () => {
		expect(resolveDeviceSelection(options, 'cam-2')).toEqual({
			selectedId: 'cam-2',
			missing: false
		});
		expect(resolveDeviceSelection(options, ' cam-2 ')).toEqual({
			selectedId: 'cam-2',
			missing: false
		});
		expect(resolveDeviceSelection(options, '')).toEqual({ selectedId: '', missing: false });
		expect(resolveDeviceSelection(options, null)).toEqual({ selectedId: '', missing: false });
	});

	test('keeps the stored id before devices are listed, but falls back when it disappears', () => {
		expect(resolveDeviceSelection([], 'cam-9')).toEqual({ selectedId: 'cam-9', missing: false });
		expect(resolveDeviceSelection(options, 'cam-9')).toEqual({ selectedId: '', missing: true });
		// After fallback the empty selection stays the default rather than warning again.
		expect(resolveDeviceSelection(options, '')).toEqual({ selectedId: '', missing: false });
	});

	test('reads and writes preferences per input kind and removes cleared selections', () => {
		const storage = memoryStorage();
		expect(readDevicePreference(storage, 'camera')).toBe('');
		writeDevicePreference(storage, 'camera', 'cam-2');
		writeDevicePreference(storage, 'microphone', 'mic-1');
		expect(storage.values.get(DEVICE_STORAGE_KEYS.camera)).toBe('cam-2');
		expect(readDevicePreference(storage, 'camera')).toBe('cam-2');
		expect(readDevicePreference(storage, 'microphone')).toBe('mic-1');

		writeDevicePreference(storage, 'camera', '  ');
		expect(readDevicePreference(storage, 'camera')).toBe('');
		expect(storage.values.has(DEVICE_STORAGE_KEYS.camera)).toBe(false);
		expect(readDevicePreference(storage, 'microphone')).toBe('mic-1');
	});

	test('tolerates unavailable or throwing storage', () => {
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
		expect(readDevicePreference(null, 'camera')).toBe('');
		expect(readDevicePreference(throwing, 'camera')).toBe('');
		expect(() => writeDevicePreference(throwing, 'camera', 'cam-1')).not.toThrow();
		writeDevicePreference(null, 'camera', 'cam-1');
	});
});

describe('constraints and media errors', () => {
	test('adds an exact deviceId constraint only when one is selected', () => {
		expect(withDeviceId({ width: { ideal: 1280 } }, 'cam-1')).toEqual({
			width: { ideal: 1280 },
			deviceId: { exact: 'cam-1' }
		});
		expect(withDeviceId({ echoCancellation: true }, ' mic-2 ')).toEqual({
			echoCancellation: true,
			deviceId: { exact: 'mic-2' }
		});
		expect(withDeviceId({ echoCancellation: true }, '')).toEqual({ echoCancellation: true });
		expect(withDeviceId({ echoCancellation: true }, null)).toEqual({ echoCancellation: true });
	});

	test('classifies permission and missing-device errors by name', () => {
		expect(mediaErrorName({ name: 'NotAllowedError' })).toBe('NotAllowedError');
		expect(mediaErrorName(null)).toBe('');
		expect(mediaErrorName('boom')).toBe('');
		expect(isPermissionDeniedError({ name: 'SecurityError' })).toBe(true);
		expect(isPermissionDeniedError({ name: 'NotFoundError' })).toBe(false);
		expect(isDeviceUnavailableError({ name: 'OverconstrainedError' })).toBe(true);
		expect(isDeviceUnavailableError({ name: 'NotFoundError' })).toBe(true);
		expect(isDeviceUnavailableError({ name: 'NotReadableError' })).toBe(false);
	});
});
