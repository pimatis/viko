import { openDB, idbRequest, waitForTransaction, STORE_LIBRARY } from './connection';
import type { ProjectDocument } from './types';
import type { StorageLike } from '$lib/editor/media-devices';

export const ACTIVE_LIBRARY_PROJECT_KEY = 'viko:active-library-project';
export const MAX_PROJECT_NAME_LENGTH = 120;

export type ProjectSummary = {
	clipCount: number;
	duration: number;
};

export type LibraryProject = {
	id: string;
	name: string;
	/** the saved project snapshot, in the same format as a `.viko` file */
	document: ProjectDocument;
	createdAt: number;
	updatedAt: number;
	summary: ProjectSummary;
};

export function summarizeProjectDocument(
	document: Pick<ProjectDocument, 'tracks'>
): ProjectSummary {
	let clipCount = 0;
	let duration = 0;
	for (const track of document.tracks ?? []) {
		for (const clip of track.clips ?? []) {
			clipCount += 1;
			const end = clip.startTime + clip.duration;
			if (Number.isFinite(end) && end > duration) duration = end;
		}
	}
	return { clipCount, duration };
}

export function normalizeProjectName(
	name: string | null | undefined,
	fallback = 'Untitled project'
): string {
	const normalized = (name ?? '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_PROJECT_NAME_LENGTH)
		.trim();
	return normalized || fallback;
}

export function uniqueProjectName(baseName: string, existingNames: Iterable<string>): string {
	const base = normalizeProjectName(baseName);
	const taken = new Set(
		Array.from(existingNames, (name) => normalizeProjectName(name).toLocaleLowerCase())
	);
	if (!taken.has(base.toLocaleLowerCase())) return base;

	const suffixMatch = /^(.*\S)\s+(\d+)$/.exec(base);
	const hasNumberedSuffix = suffixMatch !== null && Number(suffixMatch[2]) >= 2;
	const stem = hasNumberedSuffix ? suffixMatch[1].trim() : base;
	let index = hasNumberedSuffix ? Number(suffixMatch[2]) + 1 : 2;

	while (true) {
		const suffix = ` ${index}`;
		const maxStemLength = Math.max(1, MAX_PROJECT_NAME_LENGTH - suffix.length);
		const candidate = `${stem.slice(0, maxStemLength).trimEnd()}${suffix}`;
		if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
		index += 1;
	}
}

export function sortLibraryProjects(projects: readonly LibraryProject[]): LibraryProject[] {
	return [...projects].sort(
		(a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt || a.name.localeCompare(b.name)
	);
}

export function createLibraryProject(input: {
	id: string;
	name: string;
	document: ProjectDocument;
	now: number;
	createdAt?: number;
}): LibraryProject {
	const name = normalizeProjectName(input.name);
	const document = { ...input.document, name, updatedAt: input.now };
	return {
		id: input.id,
		name,
		document,
		createdAt: input.createdAt ?? input.now,
		updatedAt: input.now,
		summary: summarizeProjectDocument(document)
	};
}

export function updateLibraryProject(
	project: LibraryProject,
	document: ProjectDocument,
	now: number,
	name = project.name
): LibraryProject {
	const normalizedName = normalizeProjectName(name, project.name);
	const nextDocument = { ...document, name: normalizedName, updatedAt: now };
	return {
		...project,
		name: normalizedName,
		document: nextDocument,
		updatedAt: now,
		summary: summarizeProjectDocument(nextDocument)
	};
}

export function duplicateLibraryProject(
	project: LibraryProject,
	existingNames: Iterable<string>,
	now: number,
	id: string
): LibraryProject {
	const name = uniqueProjectName(project.name, existingNames);
	const document = { ...project.document, name, updatedAt: now };
	return {
		id,
		name,
		document,
		createdAt: now,
		updatedAt: now,
		summary: summarizeProjectDocument(document)
	};
}

export function renameLibraryProject(
	project: LibraryProject,
	rawName: string,
	now: number
): LibraryProject {
	const name = normalizeProjectName(rawName, project.name);
	const document = { ...project.document, name, updatedAt: now };
	return {
		...project,
		name,
		document,
		updatedAt: now,
		summary: summarizeProjectDocument(document)
	};
}

export function readActiveLibraryProjectId(storage: StorageLike | null | undefined): string | null {
	if (!storage) return null;
	try {
		const value = storage.getItem(ACTIVE_LIBRARY_PROJECT_KEY);
		return value && value.trim() ? value : null;
	} catch {
		return null;
	}
}

export function writeActiveLibraryProjectId(
	storage: StorageLike | null | undefined,
	id: string | null
): void {
	if (!storage) return;
	try {
		if (id) storage.setItem(ACTIVE_LIBRARY_PROJECT_KEY, id);
		else storage.removeItem(ACTIVE_LIBRARY_PROJECT_KEY);
	} catch {
		// private mode or storage disabled: the active marker lasts this session
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hydrateLibraryProject(value: unknown): LibraryProject | null {
	if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
		return null;
	}
	if (!isRecord(value.document) || !Array.isArray(value.document.tracks)) return null;
	const now = Date.now();
	const createdAt =
		typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : now;
	const updatedAt =
		typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
			? value.updatedAt
			: createdAt;
	const document = value.document as unknown as ProjectDocument;
	const name = normalizeProjectName(value.name);
	return {
		id: value.id,
		name,
		document,
		createdAt,
		updatedAt,
		summary: summarizeProjectDocument(document)
	};
}

export async function loadLibraryProjects(): Promise<LibraryProject[]> {
	const db = await openDB();
	const transaction = db.transaction([STORE_LIBRARY], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_LIBRARY).getAll());
	if (!Array.isArray(result)) return [];
	return sortLibraryProjects(
		result.flatMap((entry) => {
			const hydrated = hydrateLibraryProject(entry);
			return hydrated ? [hydrated] : [];
		})
	);
}

export async function saveLibraryProject(project: LibraryProject): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_LIBRARY], 'readwrite');
	transaction.objectStore(STORE_LIBRARY).put(project);
	return waitForTransaction(transaction);
}

export async function deleteLibraryProject(id: string): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_LIBRARY], 'readwrite');
	transaction.objectStore(STORE_LIBRARY).delete(id);
	return waitForTransaction(transaction);
}
