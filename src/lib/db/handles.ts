// durable FileSystemFileHandle storage for media relinking. Handles are saved
// when a user relinks (or imports via the File System Access picker) and let a
// later session reconnect an asset whose blob URL expired - silently when the
// read permission is still granted, otherwise through the Relink button which
// requests permission inside its own user gesture.
import { openDB, idbRequest, waitForTransaction, STORE_HANDLES } from './connection';

const PROJECT_BACKUP_HANDLE_KEY = 'project-backup-directory';

export async function saveMediaHandle(
	assetId: string,
	handle: FileSystemFileHandle
): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readwrite');
	transaction.objectStore(STORE_HANDLES).put(handle, assetId);
	return waitForTransaction(transaction);
}

export async function getMediaHandle(assetId: string): Promise<FileSystemFileHandle | null> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_HANDLES).get(assetId));
	return (result as FileSystemFileHandle | undefined) ?? null;
}

export async function deleteMediaHandle(assetId: string): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readwrite');
	transaction.objectStore(STORE_HANDLES).delete(assetId);
	return waitForTransaction(transaction);
}

// the project backup folder is a directory handle with its own reserved key so
// it cannot collide with media file handles
export async function saveProjectBackupHandle(handle: FileSystemDirectoryHandle): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readwrite');
	transaction.objectStore(STORE_HANDLES).put(handle, PROJECT_BACKUP_HANDLE_KEY);
	return waitForTransaction(transaction);
}

export async function getProjectBackupHandle(): Promise<FileSystemDirectoryHandle | null> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readonly');
	const result = await idbRequest(
		transaction.objectStore(STORE_HANDLES).get(PROJECT_BACKUP_HANDLE_KEY)
	);
	return (result as FileSystemDirectoryHandle | undefined) ?? null;
}

export async function deleteProjectBackupHandle(): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_HANDLES], 'readwrite');
	transaction.objectStore(STORE_HANDLES).delete(PROJECT_BACKUP_HANDLE_KEY);
	return waitForTransaction(transaction);
}
