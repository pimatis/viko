export type MediaInputKind = 'camera' | 'microphone';
export type MediaDeviceKind = 'videoinput' | 'audioinput';

export type MediaDeviceLike = {
	deviceId?: string | null;
	kind?: string | null;
	label?: string | null;
};

export type DeviceOption = {
	id: string;
	label: string;
};

export type DeviceSelection = {
	/** Effective device id, or an empty string when the system default is used. */
	selectedId: string;
	/** True when a stored selection is no longer in the available list. */
	missing: boolean;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const DEVICE_STORAGE_KEYS: Record<MediaInputKind, string> = {
	camera: 'viko:device:camera',
	microphone: 'viko:device:microphone'
};

const DEVICE_KIND_BY_INPUT: Record<MediaInputKind, MediaDeviceKind> = {
	camera: 'videoinput',
	microphone: 'audioinput'
};

const DEVICE_UNAVAILABLE_ERRORS = new Set([
	'NotFoundError',
	'DevicesNotFoundError',
	'OverconstrainedError'
]);

export function deviceKindFor(input: MediaInputKind): MediaDeviceKind {
	return DEVICE_KIND_BY_INPUT[input];
}

/**
 * Turn a `enumerateDevices()` result into labelled options for one input kind.
 * Devices without an id are skipped, and unlabelled devices (which browsers
 * return before permission is granted) get a positional fallback label from
 * the caller so it can be localized.
 */
export function listDeviceOptions(
	devices: readonly MediaDeviceLike[],
	input: MediaInputKind,
	fallbackLabel: (position: number) => string
): DeviceOption[] {
	const target = deviceKindFor(input);
	const options: DeviceOption[] = [];
	for (const device of devices) {
		if (device.kind !== target) continue;
		const id = typeof device.deviceId === 'string' ? device.deviceId.trim() : '';
		if (!id) continue;
		const position = options.length + 1;
		const label = typeof device.label === 'string' ? device.label.trim() : '';
		options.push({ id, label: label || fallbackLabel(position) });
	}
	return options;
}

/**
 * Resolve a stored device id against the available options. With no options
 * (before permission or without `enumerateDevices()`) the stored id is kept so
 * `getUserMedia` can still target it. A stored id missing from a non-empty list
 * falls back to the default device and reports the fallback.
 */
export function resolveDeviceSelection(
	options: readonly DeviceOption[],
	storedId: string | null | undefined
): DeviceSelection {
	const stored = typeof storedId === 'string' ? storedId.trim() : '';
	if (!stored) return { selectedId: '', missing: false };
	if (options.length === 0) return { selectedId: stored, missing: false };
	if (options.some((option) => option.id === stored)) {
		return { selectedId: stored, missing: false };
	}
	return { selectedId: '', missing: true };
}

/** Add an exact `deviceId` constraint only when a specific device is selected. */
export function withDeviceId(
	constraints: MediaTrackConstraints,
	deviceId: string | null | undefined
): MediaTrackConstraints {
	const next: MediaTrackConstraints = { ...constraints };
	const id = typeof deviceId === 'string' ? deviceId.trim() : '';
	if (id) next.deviceId = { exact: id };
	return next;
}

export function readDevicePreference(
	storage: StorageLike | null | undefined,
	input: MediaInputKind
): string {
	if (!storage) return '';
	try {
		return storage.getItem(DEVICE_STORAGE_KEYS[input])?.trim() ?? '';
	} catch {
		return '';
	}
}

export function writeDevicePreference(
	storage: StorageLike | null | undefined,
	input: MediaInputKind,
	deviceId: string
): void {
	if (!storage) return;
	const id = typeof deviceId === 'string' ? deviceId.trim() : '';
	try {
		if (id) storage.setItem(DEVICE_STORAGE_KEYS[input], id);
		else storage.removeItem(DEVICE_STORAGE_KEYS[input]);
	} catch {
		// Storage can be unavailable or full; the choice still works for the session.
	}
}

export function mediaErrorName(error: unknown): string {
	if (!error || typeof error !== 'object') return '';
	const name = (error as { name?: unknown }).name;
	return typeof name === 'string' ? name : '';
}

export function isPermissionDeniedError(error: unknown): boolean {
	const name = mediaErrorName(error);
	return name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
}

export function isDeviceUnavailableError(error: unknown): boolean {
	return DEVICE_UNAVAILABLE_ERRORS.has(mediaErrorName(error));
}
