import { openDB, idbRequest, waitForTransaction, STORE_SETTINGS } from './connection';

export async function getSetting<T>(key: string): Promise<T | null> {
	const db = await openDB();
	const transaction = db.transaction([STORE_SETTINGS], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_SETTINGS).get(key));
	return (result as T) ?? null;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_SETTINGS], 'readwrite');
	transaction.objectStore(STORE_SETTINGS).put(value, key);
	return waitForTransaction(transaction);
}

export async function deleteSetting(key: string): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_SETTINGS], 'readwrite');
	transaction.objectStore(STORE_SETTINGS).delete(key);
	return waitForTransaction(transaction);
}

// finished export files are kept as blobs next to the job metadata so the
// download button still works after a reload
export async function getSettingBlob(key: string): Promise<Blob | null> {
	const db = await openDB();
	const transaction = db.transaction([STORE_SETTINGS], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_SETTINGS).get(key));
	return result instanceof Blob ? result : null;
}
