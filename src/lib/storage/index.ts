export const STORAGE_WARNING_PERCENT = 80;

export type PersistenceState = 'persisted' | 'not-persisted' | 'unsupported';

export type StorageSnapshot = {
	persistence: PersistenceState;
	usage: number;
	quota: number;
};

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** Format a byte count with binary units and at most two decimals. */
export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
	return `${Number(value.toFixed(digits))} ${BYTE_UNITS[unit]}`;
}

/** Percentage of the quota that is in use, clamped to 0–100. */
export function computeUsagePercent(usage: number, quota: number): number {
	if (!Number.isFinite(usage) || !Number.isFinite(quota) || usage <= 0 || quota <= 0) return 0;
	return Math.min(100, Math.max(0, (usage / quota) * 100));
}

/** Format a percentage with one decimal at most. */
export function formatPercent(percent: number): string {
	if (!Number.isFinite(percent) || percent <= 0) return '0%';
	const rounded = Math.round(Math.min(100, percent) * 10) / 10;
	return `${rounded}%`;
}

export function isHighStorageUsage(percent: number): boolean {
	return Number.isFinite(percent) && percent > STORAGE_WARNING_PERCENT;
}

function getStorage(): StorageManager | null {
	if (typeof navigator === 'undefined') return null;
	return navigator.storage ?? null;
}

function readPersistenceState(storage: StorageManager | null): Promise<PersistenceState> {
	if (!storage || typeof storage.persisted !== 'function') {
		return Promise.resolve('unsupported');
	}
	try {
		return storage
			.persisted()
			.then((persisted) => (persisted ? 'persisted' : 'not-persisted'))
			.catch(() => 'unsupported');
	} catch {
		return Promise.resolve('unsupported');
	}
}

function readEstimate(storage: StorageManager): Promise<{ usage: number; quota: number } | null> {
	if (typeof storage.estimate !== 'function') return Promise.resolve(null);
	return storage
		.estimate()
		.then((estimate) => ({
			usage:
				typeof estimate.usage === 'number' && Number.isFinite(estimate.usage) && estimate.usage > 0
					? estimate.usage
					: 0,
			quota:
				typeof estimate.quota === 'number' && Number.isFinite(estimate.quota) && estimate.quota > 0
					? estimate.quota
					: 0
		}))
		.catch(() => null);
}

export function isStorageStatusSupported(): boolean {
	const storage = getStorage();
	return !!storage && typeof storage.estimate === 'function';
}

export async function readStorageSnapshot(): Promise<StorageSnapshot | null> {
	const storage = getStorage();
	if (!storage || typeof storage.estimate !== 'function') return null;
	const [estimate, persistence] = await Promise.all([
		readEstimate(storage),
		readPersistenceState(storage)
	]);
	if (!estimate) return null;
	return { persistence, ...estimate };
}

export async function requestPersistentStorage(): Promise<PersistenceState> {
	const storage = getStorage();
	if (!storage || typeof storage.persist !== 'function') return 'unsupported';
	try {
		const granted = await storage.persist();
		return granted ? 'persisted' : 'not-persisted';
	} catch {
		return 'not-persisted';
	}
}
