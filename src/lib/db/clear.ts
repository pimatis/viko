import {
	openDB,
	waitForTransaction,
	STORE_PROJECT,
	STORE_VERSIONS,
	STORE_MEDIA,
	STORE_HANDLES,
	STORE_AUTOSAVE,
	STORE_LIBRARY
} from './connection';

export async function clearProject(): Promise<void> {
	const db = await openDB();
	const transaction = db.transaction(
		[STORE_PROJECT, STORE_VERSIONS, STORE_MEDIA, STORE_HANDLES, STORE_AUTOSAVE, STORE_LIBRARY],
		'readwrite'
	);

	transaction.objectStore(STORE_PROJECT).clear();
	transaction.objectStore(STORE_VERSIONS).clear();
	transaction.objectStore(STORE_MEDIA).clear();
	transaction.objectStore(STORE_HANDLES).clear();
	transaction.objectStore(STORE_AUTOSAVE).clear();
	transaction.objectStore(STORE_LIBRARY).clear();

	return waitForTransaction(transaction);
}
