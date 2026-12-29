import type { ProjectDocument } from '$lib/db/types';
import type { MessageKey } from '$lib/i18n/en';
import {
	backupProjectToDirectory,
	isProjectBackupSupported,
	loadProjectBackupConnection,
	pickBackupDirectory,
	queryBackupPermission,
	removeProjectBackupConnection,
	requestBackupPermission,
	saveProjectBackupConnection,
	saveProjectBackupMeta,
	type ProjectBackupErrorCode,
	type ProjectBackupMeta,
	type ProjectBackupResult
} from './index';

export type ProjectBackupStatus = 'disconnected' | 'connected' | 'needs-permission' | 'denied';

export function projectBackupErrorKey(reason: ProjectBackupErrorCode): MessageKey {
	switch (reason) {
		case 'unsupported':
			return 'projectBackupUnsupported';
		case 'no-folder':
			return 'projectBackupNoFolder';
		case 'permission':
			return 'projectBackupPermissionDeniedError';
		case 'folder-unavailable':
			return 'projectBackupFolderUnavailable';
		default:
			return 'projectBackupWriteFailed';
	}
}

class ProjectBackupState {
	supported = $state(false);
	loaded = $state(false);
	folderName = $state<string | null>(null);
	lastBackupAt = $state<number | null>(null);
	permission = $state<PermissionState | 'unknown'>('unknown');
	saving = $state(false);
	requestingPermission = $state(false);
	choosing = $state(false);
	error = $state<ProjectBackupErrorCode | null>(null);
	// keep the native handle out of Svelte's proxy so it stays cloneable for IDB
	private handle: FileSystemDirectoryHandle | null = null;
	private refreshPromise: Promise<void> | null = null;

	get hasFolder(): boolean {
		return this.handle !== null;
	}

	get status(): ProjectBackupStatus {
		if (!this.handle) return 'disconnected';
		if (this.permission === 'granted') return 'connected';
		if (this.permission === 'denied') return 'denied';
		return 'needs-permission';
	}

	async refresh(): Promise<void> {
		if (!this.refreshPromise) {
			this.refreshPromise = this.performRefresh().finally(() => {
				this.refreshPromise = null;
			});
		}
		return this.refreshPromise;
	}

	private async performRefresh(): Promise<void> {
		this.supported = isProjectBackupSupported();
		if (!this.supported) {
			this.handle = null;
			this.folderName = null;
			this.lastBackupAt = null;
			this.permission = 'unknown';
			this.loaded = true;
			return;
		}
		try {
			const connection = await loadProjectBackupConnection();
			if (!connection) {
				this.handle = null;
				this.folderName = null;
				this.lastBackupAt = null;
				this.permission = 'unknown';
				return;
			}
			this.handle = connection.handle;
			this.folderName = connection.meta.folderName;
			this.lastBackupAt = connection.meta.lastBackupAt;
			this.permission = await queryBackupPermission(connection.handle);
		} catch {
			this.handle = null;
			this.folderName = null;
			this.lastBackupAt = null;
			this.permission = 'unknown';
		} finally {
			this.loaded = true;
		}
	}

	async chooseFolder(): Promise<boolean> {
		if (this.choosing) return false;
		this.choosing = true;
		this.error = null;
		try {
			const handle = await pickBackupDirectory();
			if (!handle) return false;
			const meta: ProjectBackupMeta = {
				folderName: handle.name || 'backup',
				lastBackupAt: null
			};
			await saveProjectBackupConnection(handle, meta);
			this.handle = handle;
			this.folderName = meta.folderName;
			this.lastBackupAt = null;
			this.permission = await queryBackupPermission(handle);
			if (this.permission !== 'granted') this.error = 'permission';
			return true;
		} catch (error) {
			const name = (error as { name?: string } | null)?.name;
			if (name === 'AbortError') return false;
			this.error =
				name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : 'write-failed';
			return false;
		} finally {
			this.choosing = false;
		}
	}

	async requestPermission(): Promise<boolean> {
		if (!this.handle || this.requestingPermission) return false;
		this.requestingPermission = true;
		this.error = null;
		try {
			this.permission = await requestBackupPermission(this.handle);
			if (this.permission !== 'granted') {
				this.error = 'permission';
				return false;
			}
			return true;
		} catch {
			this.permission = 'denied';
			this.error = 'permission';
			return false;
		} finally {
			this.requestingPermission = false;
		}
	}

	async disconnect(): Promise<void> {
		try {
			await removeProjectBackupConnection();
		} catch {
			// still clear the in-memory connection so the UI is not stuck
		}
		this.handle = null;
		this.folderName = null;
		this.lastBackupAt = null;
		this.permission = 'unknown';
		this.error = null;
	}

	async backup(
		document: ProjectDocument,
		timestamp: number = Date.now()
	): Promise<ProjectBackupResult> {
		if (!this.supported) {
			this.error = 'unsupported';
			return { ok: false, reason: 'unsupported' };
		}
		if (!this.handle) {
			this.error = 'no-folder';
			return { ok: false, reason: 'no-folder' };
		}
		this.saving = true;
		this.error = null;
		try {
			const result = await backupProjectToDirectory(this.handle, document, timestamp);
			if (!result.ok) {
				this.error = result.reason;
				if (result.reason === 'permission') {
					this.permission = await queryBackupPermission(this.handle).catch(
						() => 'denied' as PermissionState
					);
				}
				return result;
			}
			this.lastBackupAt = result.lastBackupAt;
			this.permission = 'granted';
			const folderName = this.folderName ?? this.handle.name ?? 'backup';
			await saveProjectBackupMeta({ folderName, lastBackupAt: result.lastBackupAt }).catch(
				() => {}
			);
			return result;
		} catch {
			this.error = 'write-failed';
			return { ok: false, reason: 'write-failed' };
		} finally {
			this.saving = false;
		}
	}
}

export const projectBackup = new ProjectBackupState();
