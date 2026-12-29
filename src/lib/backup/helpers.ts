export const MAX_PROJECT_BACKUPS = 5;
export const PROJECT_BACKUP_EXTENSION = '.viko';

function pad(value: number, length: number): string {
	return String(value).padStart(length, '0');
}

/** UTC timestamp used in backup file names so names sort chronologically. */
export function formatBackupTimestamp(timestamp: number): string {
	const date = new Date(Number.isFinite(timestamp) ? timestamp : 0);
	const year = pad(date.getUTCFullYear(), 4);
	const month = pad(date.getUTCMonth() + 1, 2);
	const day = pad(date.getUTCDate(), 2);
	const hours = pad(date.getUTCHours(), 2);
	const minutes = pad(date.getUTCMinutes(), 2);
	const seconds = pad(date.getUTCSeconds(), 2);
	const milliseconds = pad(date.getUTCMilliseconds(), 3);
	return `${year}${month}${day}-${hours}${minutes}${seconds}-${milliseconds}`;
}

/** Safe project name fragment used in downloaded and backed-up .viko files. */
export function sanitizeProjectBaseName(projectName: string): string {
	const sanitized = projectName
		.trim()
		.replace(/[^a-z0-9-_]+/gi, '-')
		.replace(/^-+|-+$/g, '');
	return sanitized || 'project';
}

export function projectBackupFileName(projectName: string, timestamp: number): string {
	return `${sanitizeProjectBaseName(projectName)}-${formatBackupTimestamp(timestamp)}${PROJECT_BACKUP_EXTENSION}`;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when a file name is one of this project's timestamped backups. */
export function isProjectBackupFileName(fileName: string, projectName: string): boolean {
	const base = escapeRegExp(sanitizeProjectBaseName(projectName));
	return new RegExp(`^${base}-\\d{8}-\\d{6}-\\d{3}\\.viko$`).test(fileName);
}

/**
 * Given the file names in a folder, returns the oldest project backups beyond
 * the keep limit. Unrelated files and other projects' backups are untouched.
 */
export function backupFilesToDelete(
	fileNames: readonly string[],
	projectName: string,
	keep: number = MAX_PROJECT_BACKUPS
): string[] {
	const safeKeep = Number.isFinite(keep) ? Math.max(0, Math.floor(keep)) : MAX_PROJECT_BACKUPS;
	const backups = fileNames
		.filter((fileName) => isProjectBackupFileName(fileName, projectName))
		.slice()
		.sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
	return backups.slice(safeKeep);
}
