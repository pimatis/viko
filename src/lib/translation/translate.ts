import type { TranslationLanguageId } from './options';
import type { TranslationWorkerRequest, TranslationWorkerResponse } from './translator.worker';

export type TranslationProgress = {
	phase: 'loading' | 'translating';
	progress: number;
	fileName: string | null;
	completed: number;
	total: number;
};

export type TranslateOptions = {
	from: TranslationLanguageId;
	to: TranslationLanguageId;
	onProgress?: (progress: TranslationProgress) => void;
};

export class TranslationCancelledError extends Error {
	constructor() {
		super('Translation cancelled');
		this.name = 'TranslationCancelledError';
	}
}

type PendingRequest = {
	onProgress?: (progress: TranslationProgress) => void;
	resolve: (translations: string[]) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout> | null;
	total: number;
};

const TRANSLATE_TIMEOUT_MS = 10 * 60 * 1000;

let translationWorker: Worker | null = null;
let activeRequest: PendingRequest | null = null;

function stopWorker() {
	translationWorker?.terminate();
	translationWorker = null;
}

function settleActive(error: Error | null, translations?: string[]) {
	const request = activeRequest;
	activeRequest = null;
	if (!request) return;
	if (request.timer) clearTimeout(request.timer);
	if (error) request.reject(error);
	else if (translations) request.resolve(translations);
}

function getTranslationWorker(): Worker {
	if (translationWorker) return translationWorker;
	const worker = new Worker(new URL('./translator.worker.ts', import.meta.url), {
		type: 'module'
	});
	worker.onmessage = (event: MessageEvent<TranslationWorkerResponse>) => {
		const data = event.data;
		if (data.type === 'progress') {
			activeRequest?.onProgress?.({
				phase: 'loading',
				progress: data.progress,
				fileName: data.file,
				completed: 0,
				total: activeRequest.total
			});
			return;
		}
		if (data.type === 'phase') {
			activeRequest?.onProgress?.({
				phase: 'translating',
				progress: 0,
				fileName: null,
				completed: 0,
				total: activeRequest.total
			});
			return;
		}
		if (data.type === 'text-progress') {
			activeRequest?.onProgress?.({
				phase: 'translating',
				progress: data.total > 0 ? Math.round((data.completed / data.total) * 100) : 100,
				fileName: null,
				completed: data.completed,
				total: data.total
			});
			return;
		}
		if (data.type === 'error') {
			settleActive(new Error(data.message));
			stopWorker();
			return;
		}
		settleActive(null, data.translations);
		// release the wasm heap and model weights; the next run reuses the HTTP cache
		stopWorker();
	};
	worker.onerror = (event) => {
		settleActive(new Error(event.message || 'Translation worker crashed'));
		stopWorker();
	};
	translationWorker = worker;
	return worker;
}

export function translateCaptionTexts(
	texts: string[],
	options: TranslateOptions
): Promise<string[]> {
	return new Promise((resolve, reject) => {
		if (activeRequest) {
			reject(new Error('A translation is already running'));
			return;
		}
		activeRequest = {
			onProgress: options.onProgress,
			resolve,
			reject,
			total: texts.length,
			timer: setTimeout(() => {
				settleActive(
					new Error(
						`Translation timed out after ${Math.round(TRANSLATE_TIMEOUT_MS / 60000)} minutes. Retry with fewer or shorter captions.`
					)
				);
				stopWorker();
			}, TRANSLATE_TIMEOUT_MS)
		};
		const request: TranslationWorkerRequest = {
			type: 'translate',
			texts,
			from: options.from,
			to: options.to
		};
		getTranslationWorker().postMessage(request);
	});
}

export function cancelTranslation() {
	if (!activeRequest) return;
	settleActive(new TranslationCancelledError());
	stopWorker();
}
