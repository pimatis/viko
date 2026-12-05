import { env, pipeline } from '@huggingface/transformers';
import { createLoadProgressTracker, type LoadProgressEvent } from './progress';

// whisper inference is CPU heavy and blocks whatever thread runs it; this worker
// keeps the editor responsive while the model downloads and transcribes
const WHISPER_MODEL_ID = 'Xenova/whisper-tiny.en';
const WHISPER_TASK = 'automatic-speech-recognition';
const WEBGPU_PROBE_TIMEOUT_MS = 3000;

export type WhisperWord = { text: string; timestamp: [number, number] };
export type WhisperOutput = { text: string; chunks?: WhisperWord[] };

export type WhisperWorkerRequest = { type: 'transcribe'; audio: Float32Array };

export type WhisperWorkerResponse =
	| { type: 'progress'; progress: number; file: string | null }
	| { type: 'result'; output: WhisperOutput }
	| { type: 'error'; message: string };

type WhisperCall = (
	audio: Float32Array,
	options: { chunk_length_s: number; stride_length_s: number; return_timestamps: 'word' }
) => Promise<WhisperOutput>;

const WHISPER_OPTIONS = {
	chunk_length_s: 30,
	stride_length_s: 5,
	return_timestamps: 'word' as const
};

let whisperCallPromise: Promise<WhisperCall> | null = null;

function post(message: WhisperWorkerResponse) {
	self.postMessage(message);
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

async function createWhisperCall(): Promise<WhisperCall> {
	env.allowLocalModels = false;
	// onnxruntime can deadlock while creating an inference session in a worker
	// when the thread count is inferred from a cross-origin isolated context
	env.backends.onnx.wasm!.numThreads = 1;
	// we already run inside a worker, so onnxruntime does not need its own proxy
	// worker and must stay on the multithreaded build's own single thread
	env.backends.onnx.wasm!.proxy = false;
	const trackProgress = createLoadProgressTracker((progress, file) => {
		post({ type: 'progress', progress, file });
	});
	const load = (device: 'webgpu' | 'wasm', dtype: 'q8' | 'fp32') =>
		pipeline(WHISPER_TASK, WHISPER_MODEL_ID, {
			device,
			dtype,
			progress_callback: trackProgress as (event: LoadProgressEvent) => void
		}) as unknown as Promise<WhisperCall>;

	if (await hasWebGpuAdapter()) {
		try {
			const call = await load('webgpu', 'q8');
			return (audio) => call(audio, WHISPER_OPTIONS) as Promise<WhisperOutput>;
		} catch {
			// fall through to the wasm backend
		}
	}

	const call = await load('wasm', 'q8');
	return (audio) => call(audio, WHISPER_OPTIONS) as Promise<WhisperOutput>;
}

self.onmessage = async (event: MessageEvent<WhisperWorkerRequest>) => {
	const data = event.data;
	if (data?.type !== 'transcribe') return;
	try {
		if (!whisperCallPromise) whisperCallPromise = createWhisperCall();
		const whisperCall = await whisperCallPromise;
		const output = await whisperCall(data.audio, WHISPER_OPTIONS);
		post({ type: 'result', output: { text: output.text, chunks: output.chunks } });
	} catch (error) {
		// let the next request retry the load instead of replaying the failure
		whisperCallPromise = null;
		post({
			type: 'error',
			message: error instanceof Error ? error.message : 'Speech-to-text failed'
		});
	}
};
