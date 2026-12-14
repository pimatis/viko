import {
	openDB,
	idbRequest,
	waitForTransaction,
	STORE_AUTOSAVE,
	AUTOSAVE_KEY
} from './connection';
import type { ProjectDocument } from './types';
import { createProjectSnapshot } from './snapshot';

// keep a short ring of snapshots so one bad state cannot destroy the good one
export const MAX_AUTOSAVE_SNAPSHOTS = 3;

export type AutosaveSnapshot = {
	savedAt: number;
	document: ProjectDocument;
};

let saveChain: Promise<void> = Promise.resolve();

async function readSnapshots(): Promise<AutosaveSnapshot[]> {
	const db = await openDB();
	const transaction = db.transaction([STORE_AUTOSAVE], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_AUTOSAVE).get(AUTOSAVE_KEY));
	return Array.isArray(result) ? (result as AutosaveSnapshot[]) : [];
}

export async function saveAutosave(document: ProjectDocument): Promise<number> {
	const savedAt = Date.now();
	const snapshot: AutosaveSnapshot = {
		savedAt,
		document: createProjectSnapshot(document)
	};
	// serialize writes so two quick saves cannot drop each other's slot
	saveChain = saveChain.then(async () => {
		const existing = await readSnapshots();
		const next = [snapshot, ...existing].slice(0, MAX_AUTOSAVE_SNAPSHOTS);
		const db = await openDB();
		const transaction = db.transaction([STORE_AUTOSAVE], 'readwrite');
		transaction.objectStore(STORE_AUTOSAVE).put(next, AUTOSAVE_KEY);
		await waitForTransaction(transaction);
	});
	await saveChain;
	return savedAt;
}

export async function loadAutosaves(): Promise<AutosaveSnapshot[]> {
	const snapshots = await readSnapshots();
	return snapshots
		.filter((entry) => entry && entry.document && Number.isFinite(entry.savedAt))
		.sort((a, b) => b.savedAt - a.savedAt);
}

export async function loadLatestAutosave(): Promise<AutosaveSnapshot | null> {
	const [latest] = await loadAutosaves();
	return latest ?? null;
}

export async function clearAutosaves(): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction([STORE_AUTOSAVE], 'readwrite');
	transaction.objectStore(STORE_AUTOSAVE).delete(AUTOSAVE_KEY);
	await waitForTransaction(transaction);
}
