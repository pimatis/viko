import type { AlphaMask } from './mask';
import type { BackgroundRemovalPhase } from './options';
import type {
	BackgroundRemovalWorkerRequest,
	BackgroundRemovalWorkerResponse
} from './background-removal.worker';

export const BACKGROUND_SEGMENTER_TEST_HOOK = '__vikoBackgroundSegmenter';

export type BackgroundRemovalFrame = {
	data: Uint8ClampedArray;
	width: number;
	height: number;
};

export type BackgroundRemovalProgress = {
	phase: BackgroundRemovalPhase;
	progress: number;
	fileName: string | null;
};

export type BackgroundSegmentationResult = {
	mask: Uint8Array | Uint8ClampedArray | number[];
	width: number;
	height: number;
};

// tests and browser verification can inject a deterministic segmenter through
// globalThis[BACKGROUND_SEGMENTER_TEST_HOOK]; production uses the model worker
export type BackgroundSegmenterHook = (
	frame: BackgroundRemovalFrame,
	options: {
		signal: AbortSignal;
		onProgress: (progress: BackgroundRemovalProgress) => void;
	}
) => Promise<BackgroundSegmentationResult> | BackgroundSegmentationResult;

export class BackgroundRemovalCancelledError extends Error {
	constructor() {
		super('Background removal cancelled');
		this.name = 'BackgroundRemovalCancelledError';
	}
}

type PendingRequest = {
	onProgress?: (progress: BackgroundRemovalProgress) => void;
	resolve: (mask: AlphaMask) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout> | null;
	controller: AbortController;
	worker: Worker | null;
	settled: boolean;
};

// model download plus segmentation can take a while on slow connections, but a
// stalled worker should never leave the properties panel spinning forever
const BACKGROUND_REMOVAL_TIMEOUT_MS = 5 * 60 * 1000;

let activeRequest: PendingRequest | null = null;

function normalizeError(error: unknown): Error {
	return error instanceof Error ? error : new Error(String(error ?? 'Background removal failed'));
}

function normalizeResult(result: BackgroundSegmentationResult | AlphaMask): AlphaMask {
	const raw =
		'alpha' in result ? result : { width: result.width, height: result.height, alpha: result.mask };
	const width = Math.round(raw.width);
	const height = Math.round(raw.height);
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
		throw new Error('The model returned an empty mask');
	}
	const alpha =
		raw.alpha instanceof Uint8Array
			? raw.alpha
			: raw.alpha instanceof Uint8ClampedArray
				? new Uint8Array(raw.alpha.buffer, raw.alpha.byteOffset, raw.alpha.byteLength)
				: Uint8Array.from(raw.alpha);
	if (alpha.length < width * height) throw new Error('The model returned an incomplete mask');
	return { width, height, alpha };
}

function settleRequest(request: PendingRequest, error: Error | null, mask?: AlphaMask) {
	if (request.settled) return;
	request.settled = true;
	if (activeRequest === request) activeRequest = null;
	if (request.timer) clearTimeout(request.timer);
	request.worker?.terminate();
	request.worker = null;
	if (error) request.reject(error);
	else if (mask) request.resolve(mask);
	else request.reject(new Error('Background removal failed'));
}

function getSegmenterHook(): BackgroundSegmenterHook | null {
	const candidate = (globalThis as Record<string, unknown>)[BACKGROUND_SEGMENTER_TEST_HOOK];
	return typeof candidate === 'function' ? (candidate as BackgroundSegmenterHook) : null;
}

function createWorkerForRequest(request: PendingRequest): Worker {
	const worker = new Worker(new URL('./background-removal.worker.ts', import.meta.url), {
		type: 'module'
	});
	worker.onmessage = (event: MessageEvent<BackgroundRemovalWorkerResponse>) => {
		const data = event.data;
		if (data.type === 'progress') {
			if (activeRequest === request) {
				request.onProgress?.({
					phase: 'loading',
					progress: data.progress,
					fileName: data.file
				});
			}
			return;
		}
		if (data.type === 'phase') {
			if (activeRequest === request) {
				request.onProgress?.({ phase: data.phase, progress: 100, fileName: null });
			}
			return;
		}
		if (data.type === 'error') {
			settleRequest(request, new Error(data.message));
			return;
		}
		settleRequest(request, null, {
			width: data.width,
			height: data.height,
			alpha: data.mask
		});
	};
	worker.onerror = (event) => {
		settleRequest(request, new Error(event.message || 'Background removal worker crashed'));
	};
	return worker;
}

export function removeBackgroundFromFrame(
	frame: BackgroundRemovalFrame,
	options?: { onProgress?: (progress: BackgroundRemovalProgress) => void }
): Promise<AlphaMask> {
	return new Promise((resolve, reject) => {
		if (activeRequest) {
			reject(new Error('A background removal is already running'));
			return;
		}
		if (
			frame.width <= 0 ||
			frame.height <= 0 ||
			frame.data.length < frame.width * frame.height * 4
		) {
			reject(new Error('The captured frame is empty'));
			return;
		}
		const request: PendingRequest = {
			onProgress: options?.onProgress,
			resolve,
			reject,
			timer: null,
			controller: new AbortController(),
			worker: null,
			settled: false
		};
		request.timer = setTimeout(() => {
			request.controller.abort();
			settleRequest(
				request,
				new Error(
					`Background removal timed out after ${Math.round(BACKGROUND_REMOVAL_TIMEOUT_MS / 60000)} minutes.`
				)
			);
		}, BACKGROUND_REMOVAL_TIMEOUT_MS);
		activeRequest = request;

		const hook = getSegmenterHook();
		if (hook) {
			Promise.resolve()
				.then(() =>
					hook(
						{ data: frame.data, width: frame.width, height: frame.height },
						{
							signal: request.controller.signal,
							onProgress: (progress) => {
								if (activeRequest === request) request.onProgress?.(progress);
							}
						}
					)
				)
				.then(
					(result) => {
						let mask: AlphaMask;
						try {
							mask = normalizeResult(result);
						} catch (error) {
							settleRequest(request, normalizeError(error));
							return;
						}
						settleRequest(request, null, mask);
					},
					(error) => settleRequest(request, normalizeError(error))
				);
			return;
		}

		const worker = createWorkerForRequest(request);
		request.worker = worker;
		const payload: BackgroundRemovalWorkerRequest = {
			type: 'segment',
			data: frame.data,
			width: frame.width,
			height: frame.height
		};
		worker.postMessage(payload, [frame.data.buffer as ArrayBuffer]);
	});
}

export function cancelBackgroundRemoval() {
	const request = activeRequest;
	if (!request) return;
	request.controller.abort();
	settleRequest(request, new BackgroundRemovalCancelledError());
}
