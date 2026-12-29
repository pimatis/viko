import {
	openDB,
	idbRequest,
	waitForTransaction,
	STORE_PROJECT,
	STORE_MEDIA,
	PROJECT_KEY
} from './connection';
import type { ProjectDocument } from './types';
import { createProjectSnapshot } from './snapshot';

// read stored blobs two at a time: a project with many large files must not
// copy every blob into memory at once just to save
const BLOB_READ_CONCURRENCY = 2;

export async function saveProject(document: ProjectDocument): Promise<void> {
	const snapshot = createProjectSnapshot(document);
	const blobs = new Map<string, Blob>();

	const blobAssets = snapshot.mediaAssets.filter((asset) => asset.src.startsWith('blob:'));
	for (let cursor = 0; cursor < blobAssets.length; cursor += BLOB_READ_CONCURRENCY) {
		const batch = blobAssets.slice(cursor, cursor + BLOB_READ_CONCURRENCY);
		const results = await Promise.allSettled(
			batch.map(async (asset) => {
				const response = await fetch(asset.src);
				const blob = await response.blob();
				return { id: asset.id, blob };
			})
		);
		for (const result of results) {
			if (result.status === 'fulfilled') {
				blobs.set(result.value.id, result.value.blob);
			}
		}
	}

	const db = await openDB();
	const transaction = db.transaction([STORE_PROJECT, STORE_MEDIA], 'readwrite');

	transaction.objectStore(STORE_PROJECT).put(snapshot, PROJECT_KEY);

	for (const [assetId, blob] of blobs) {
		transaction.objectStore(STORE_MEDIA).put(blob, assetId);
	}

	return waitForTransaction(transaction);
}

// write only the working project snapshot; media blobs are shared and already
// stored, so switching projects does not re-read every file
export async function saveProjectDocument(document: ProjectDocument): Promise<void> {
	const snapshot = createProjectSnapshot(document);
	const db = await openDB();
	const transaction = db.transaction([STORE_PROJECT], 'readwrite');
	transaction.objectStore(STORE_PROJECT).put(snapshot, PROJECT_KEY);
	return waitForTransaction(transaction);
}

export async function loadProject(): Promise<ProjectDocument | null> {
	const db = await openDB();
	const transaction = db.transaction([STORE_PROJECT], 'readonly');
	const result = await idbRequest(transaction.objectStore(STORE_PROJECT).get(PROJECT_KEY));
	return result ?? null;
}
