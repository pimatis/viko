import { env, pipeline, RawImage } from '@huggingface/transformers';
import { createLoadProgressTracker, type LoadProgressEvent } from '$lib/transcription/progress';
import { BACKGROUND_REMOVAL_MODEL } from './options';

// MODNet runs on the image thread in its own worker so model download and
// inference never block the editor; WebGPU is used when a real adapter exists
const BACKGROUND_REMOVAL_TASK = 'background-removal';
const WEBGPU_PROBE_TIMEOUT_MS = 3000;

export type BackgroundRemovalWorkerRequest = {
	type: 'segment';
	data: Uint8ClampedArray;
	width: number;
	height: number;
};

export type BackgroundRemovalWorkerResponse =
	| { type: 'progress'; progress: number; file: string | null }
	| { type: 'phase'; phase: 'segmenting' }
	| { type: 'result'; mask: Uint8Array; width: number; height: number }
	| { type: 'error'; message: string };

type RemoverOutput = {
	data: Uint8ClampedArray | Uint8Array;
	width: number;
	height: number;
};

type RemoverCall = (
	input: RawImage,
	options?: Record<string, unknown>
) => Promise<RemoverOutput | RemoverOutput[]>;

let removerPromise: Promise<RemoverCall> | null = null;

function post(message: BackgroundRemovalWorkerResponse, transfer?: Transferable[]) {
	if (transfer && transfer.length > 0) self.postMessage(message, { transfer });
	else self.postMessage(message);
}

// navigator.gpu existing does not mean an adapter is available, and a failing
// WebGPU session can leave the worker stuck on some drivers
async function hasWebGpuAdapter(): Promise<boolean> {
	const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
	if (!gpu?.requestAdapter) return false;
	try {
		const adapter = await Promise.race([
			gpu.requestAdapter(),
			new Promise<null>((resolve) => setTimeout(() => resolve(null), WEBGPU_PROBE_TIMEOUT_MS))
		]);
		return adapter !== null && adapter !== undefined;
	} catch {
		return false;
	}
}

async function createRemover(): Promise<RemoverCall> {
	env.allowLocalModels = false;
	// onnxruntime can deadlock while creating an inference session in a worker
	// when the thread count is inferred from a cross-origin isolated context
	env.backends.onnx.wasm!.numThreads = 1;
	env.backends.onnx.wasm!.proxy = false;
	const trackProgress = createLoadProgressTracker((progress, file) => {
		post({ type: 'progress', progress, file });
	});
	const load = (device: 'webgpu' | 'wasm', dtype: 'q8' | 'fp32') =>
		pipeline(BACKGROUND_REMOVAL_TASK, BACKGROUND_REMOVAL_MODEL, {
			device,
			dtype,
			progress_callback: trackProgress as (event: LoadProgressEvent) => void
		}) as unknown as Promise<RemoverCall>;

	if (await hasWebGpuAdapter()) {
		try {
			return await load('webgpu', 'q8');
		} catch {
			// fall through to the wasm backend
		}
	}
	return load('wasm', 'q8');
}

self.onmessage = async (event: MessageEvent<BackgroundRemovalWorkerRequest>) => {
	const data = event.data;
	if (data?.type !== 'segment') return;
	try {
		if (!removerPromise) removerPromise = createRemover();
		const remover = await removerPromise;
		post({ type: 'phase', phase: 'segmenting' });
		const input = new RawImage(new Uint8ClampedArray(data.data), data.width, data.height, 4);
		const output = await remover(input);
		const result = Array.isArray(output) ? output[0] : output;
		if (!result || result.width <= 0 || result.height <= 0) {
			throw new Error('The model returned an empty mask');
		}
		const width = result.width;
		const height = result.height;
		const mask = new Uint8Array(width * height);
		const pixels = result.data;
		for (let index = 0; index < mask.length; index += 1) {
			mask[index] = pixels[index * 4 + 3] ?? 0;
		}
		post({ type: 'result', mask, width, height }, [mask.buffer as ArrayBuffer]);
	} catch (error) {
		// let the next request retry the load instead of replaying the failure
		removerPromise = null;
		post({
			type: 'error',
			message: error instanceof Error ? error.message : 'Background removal failed'
		});
	}
};
