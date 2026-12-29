// automatic project backup: writes the current .viko project document to a
// user-chosen local folder through the File System Access API. The directory
// handle is kept in IndexedDB so the connection survives a reload; permission
// is queried on load and requested again from a user gesture when needed.
import type { ProjectDocument } from '$lib/db/types';
import { createProjectSnapshot } from '$lib/db/snapshot';
import {
	deleteProjectBackupHandle,
	getProjectBackupHandle,
	saveProjectBackupHandle
} from '$lib/db/handles';
import { deleteSetting, getSetting, setSetting } from '$lib/db/settings';
import { backupFilesToDelete, projectBackupFileName, MAX_PROJECT_BACKUPS } from './helpers';

export { MAX_PROJECT_BACKUPS } from './helpers';

const BACKUP_META_SETTING_KEY = 'viko:project-backup';

export type ProjectBackupErrorCode =
	'unsupported' | 'no-folder' | 'permission' | 'folder-unavailable' | 'write-failed';

export type ProjectBackupResult =
	| { ok: true; fileName: string; lastBackupAt: number }
	| { ok: false; reason: ProjectBackupErrorCode };

export type ProjectBackupMeta = {
	folderName: string;
	lastBackupAt: number | null;
};

export type ProjectBackupConnection = {
	handle: FileSystemDirectoryHandle;
	meta: ProjectBackupMeta;
};

type PermissionAwareDirectoryHandle = FileSystemDirectoryHandle & {
	queryPermission?: (descriptor?: { mode: 'readwrite' }) => Promise<PermissionState>;
	requestPermission?: (descriptor?: { mode: 'readwrite' }) => Promise<PermissionState>;
};

type PickerWindow = Window & {
	showDirectoryPicker?: (options?: {
		id?: string;
		mode?: 'read' | 'readwrite';
	}) => Promise<FileSystemDirectoryHandle>;
};

function getDirectoryPicker(): PickerWindow['showDirectoryPicker'] {
	if (typeof window === 'undefined') return undefined;
	const picker = (window as unknown as PickerWindow).showDirectoryPicker;
	return typeof picker === 'function' ? picker.bind(window) : undefined;
}

export function isProjectBackupSupported(): boolean {
	return getDirectoryPicker() !== undefined;
}

function isAbortError(error: unknown): boolean {
	return (
		(typeof DOMException !== 'undefined' &&
			error instanceof DOMException &&
			error.name === 'AbortError') ||
		(error as { name?: string } | null)?.name === 'AbortError'
	);
}

export async function pickBackupDirectory(): Promise<FileSystemDirectoryHandle | null> {
	const picker = getDirectoryPicker();
	if (!picker) return null;
	try {
		return await picker({ id: 'viko-project-backup', mode: 'readwrite' });
	} catch (error) {
		if (isAbortError(error)) return null;
		throw error;
	}
}

export async function queryBackupPermission(
	handle: FileSystemDirectoryHandle
): Promise<PermissionState> {
	const aware = handle as PermissionAwareDirectoryHandle;
	if (typeof aware.queryPermission !== 'function') return 'granted';
	try {
		return await aware.queryPermission({ mode: 'readwrite' });
	} catch {
		return 'denied';
	}
}

export async function requestBackupPermission(
	handle: FileSystemDirectoryHandle
): Promise<PermissionState> {
	const aware = handle as PermissionAwareDirectoryHandle;
	if (typeof aware.requestPermission !== 'function') return queryBackupPermission(handle);
	try {
		return await aware.requestPermission({ mode: 'readwrite' });
	} catch {
		return 'denied';
	}
}

export async function loadProjectBackupConnection(): Promise<ProjectBackupConnection | null> {
	const handle = await getProjectBackupHandle().catch(() => null);
	if (!handle) return null;
	const stored = await getSetting<ProjectBackupMeta>(BACKUP_META_SETTING_KEY).catch(() => null);
	return {
		handle,
		meta: {
			folderName: handle.name || stored?.folderName || 'backup',
			lastBackupAt:
				typeof stored?.lastBackupAt === 'number' && Number.isFinite(stored.lastBackupAt)
					? stored.lastBackupAt
					: null
		}
	};
}

export async function saveProjectBackupConnection(
	handle: FileSystemDirectoryHandle,
	meta: ProjectBackupMeta
): Promise<void> {
	await saveProjectBackupHandle(handle);
	await setSetting(BACKUP_META_SETTING_KEY, meta);
}

export async function saveProjectBackupMeta(meta: ProjectBackupMeta): Promise<void> {
	await setSetting(BACKUP_META_SETTING_KEY, meta);
}

export async function removeProjectBackupConnection(): Promise<void> {
	await deleteProjectBackupHandle();
	await deleteSetting(BACKUP_META_SETTING_KEY);
}

function classifyBackupError(error: unknown): ProjectBackupErrorCode {
	const name = (error as { name?: string } | null)?.name;
	if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
	if (name === 'NotFoundError' || name === 'TypeMismatchError') return 'folder-unavailable';
	return 'write-failed';
}

async function pruneOldBackups(
	handle: FileSystemDirectoryHandle,
	projectName: string
): Promise<void> {
	const names: string[] = [];
	for await (const [name, entry] of handle.entries()) {
		if (entry.kind === 'file') names.push(name);
	}
	for (const stale of backupFilesToDelete(names, projectName)) {
		try {
			await handle.removeEntry(stale);
		} catch {
			// cleanup is best-effort; the fresh backup is already written
		}
	}
}

export async function backupProjectToDirectory(
	handle: FileSystemDirectoryHandle,
	document: ProjectDocument,
	timestamp: number = Date.now()
): Promise<ProjectBackupResult> {
	const permission = await queryBackupPermission(handle);
	if (permission !== 'granted') return { ok: false, reason: 'permission' };

	const fileName = projectBackupFileName(document.name, timestamp);
	try {
		const snapshot = createProjectSnapshot(document);
		const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
		const fileHandle = await handle.getFileHandle(fileName, { create: true });
		const writable = await fileHandle.createWritable();
		await writable.write(blob);
		await writable.close();
	} catch (error) {
		return { ok: false, reason: classifyBackupError(error) };
	}

	try {
		await pruneOldBackups(handle, document.name);
	} catch {
		// a folder that cannot be listed still received the new backup
	}

	return { ok: true, fileName, lastBackupAt: timestamp };
}
