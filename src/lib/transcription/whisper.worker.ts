import { env, pipeline } from '@huggingface/transformers';
import { createLoadProgressTracker, type LoadProgressEvent } from './progress';
import {
	DEFAULT_TRANSCRIPTION_MODEL,
	isTranscriptionModelId,
	type TranscriptionModelId
} from './options';

// whisper inference is CPU heavy and blocks whatever thread runs it; this worker
// keeps the editor responsive while the model downloads and transcribes
const WHISPER_TASK = 'automatic-speech-recognition';
const WEBGPU_PROBE_TIMEOUT_MS = 3000;

export type WhisperWord = { text: string; timestamp: [number, number] };
export type WhisperOutput = { text: string; chunks?: WhisperWord[] };

export type WhisperWorkerRequest = {
	type: 'transcribe';
	audio: Float32Array;
	model?: TranscriptionModelId;
	language?: string;
};

export type WhisperWorkerResponse =
	| { type: 'progress'; progress: number; file: string | null }
	| { type: 'result'; output: WhisperOutput }
	| { type: 'error'; message: string };

type WhisperCallOptions = {
	chunk_length_s: number;
	stride_length_s: number;
	return_timestamps: 'word';
	task: 'transcribe';
	language?: string;
};

type WhisperCall = (audio: Float32Array, options: WhisperCallOptions) => Promise<WhisperOutput>;

const WHISPER_OPTIONS = {
	chunk_length_s: 30,
	stride_length_s: 5,
	return_timestamps: 'word' as const,
	task: 'transcribe' as const
};

let whisperCallPromise: Promise<WhisperCall> | null = null;
let whisperCallModel: TranscriptionModelId | null = null;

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

async function createWhisperCall(modelId: TranscriptionModelId): Promise<WhisperCall> {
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
		pipeline(WHISPER_TASK, modelId, {
			device,
			dtype,
			progress_callback: trackProgress as (event: LoadProgressEvent) => void
		}) as unknown as Promise<WhisperCall>;

	if (await hasWebGpuAdapter()) {
		try {
			return await load('webgpu', 'q8');
		} catch {
			// fall through to the wasm backend
		}
	}

	return load('wasm', 'q8');
}

self.onmessage = async (event: MessageEvent<WhisperWorkerRequest>) => {
	const data = event.data;
	if (data?.type !== 'transcribe') return;
	const model = isTranscriptionModelId(data.model) ? data.model : DEFAULT_TRANSCRIPTION_MODEL;
	const options: WhisperCallOptions = { ...WHISPER_OPTIONS };
	// auto-detect leaves the language unset so the model infers it
	if (data.language) options.language = data.language;
	try {
		if (!whisperCallPromise || whisperCallModel !== model) {
			whisperCallPromise = createWhisperCall(model);
			whisperCallModel = model;
		}
		const whisperCall = await whisperCallPromise;
		const output = await whisperCall(data.audio, options);
		post({ type: 'result', output: { text: output.text, chunks: output.chunks } });
	} catch (error) {
		// let the next request retry the load instead of replaying the failure
		if (whisperCallModel === model) {
			whisperCallPromise = null;
			whisperCallModel = null;
		}
		post({
			type: 'error',
			message: error instanceof Error ? error.message : 'Speech-to-text failed'
		});
	}
};
