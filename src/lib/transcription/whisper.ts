import { registerCaptionTranscriber, buildTimedCaptionSegments } from '$lib/editor/captions';
import type { CaptionSegment, TimedWord } from '$lib/editor/captions';
import { decodeMediaToMono16k, TRANSCRIBE_SAMPLE_RATE } from './audio';
import type { LoadProgressHandler } from './progress';
import {
	DEFAULT_TRANSCRIPTION_MODEL,
	isTranscriptionModelId,
	type TranscriptionModelId
} from './options';
import type { WhisperOutput, WhisperWorkerResponse } from './whisper.worker';

// decoding needs AudioContext/OfflineAudioContext, which do not exist in a worker,
// so the audio is decoded here and only the inference runs off the main thread
type PendingRequest = {
	onProgress?: LoadProgressHandler;
	resolve: (output: WhisperOutput) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout> | null;
};

// onnxruntime can stall on some machines; never leave the editor stuck on
// "Transcribing..." forever
const TRANSCRIBE_TIMEOUT_MS = 5 * 60 * 1000;

let whisperWorker: Worker | null = null;
let activeRequest: PendingRequest | null = null;

function stopWorker() {
	whisperWorker?.terminate();
	whisperWorker = null;
}

function settleActive(error: Error | null, output?: WhisperOutput) {
	const request = activeRequest;
	activeRequest = null;
	if (!request) return;
	if (request.timer) clearTimeout(request.timer);
	if (error) request.reject(error);
	else if (output) request.resolve(output);
}

function getWhisperWorker(): Worker {
	if (whisperWorker) return whisperWorker;
	const worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
	worker.onmessage = (event: MessageEvent<WhisperWorkerResponse>) => {
		const data = event.data;
		if (data.type === 'progress') {
			activeRequest?.onProgress?.(data.progress, data.file);
			return;
		}
		if (data.type === 'error') {
			settleActive(new Error(data.message));
			// the worker may be left in a broken state, start fresh next time
			stopWorker();
			return;
		}
		settleActive(null, data.output);
		// terminate the worker so the wasm heap and model weights are released;
		// the next run downloads from the HTTP cache and rebuilds the session
		stopWorker();
	};
	worker.onerror = (event) => {
		settleActive(new Error(event.message || 'Speech-to-text worker crashed'));
		stopWorker();
	};
	whisperWorker = worker;
	return worker;
}

function normalizeLanguage(language?: string): string | undefined {
	const value = language?.trim().toLowerCase();
	if (!value || value === 'auto') return undefined;
	return value;
}

function resolveModel(model?: string): TranscriptionModelId {
	return isTranscriptionModelId(model) ? model : DEFAULT_TRANSCRIPTION_MODEL;
}

function runWhisperInWorker(
	audio: Float32Array,
	options: {
		language?: string;
		model: TranscriptionModelId;
		onProgress?: LoadProgressHandler;
	}
): Promise<WhisperOutput> {
	return new Promise((resolve, reject) => {
		if (activeRequest) {
			reject(new Error('A transcription is already running'));
			return;
		}
		activeRequest = {
			onProgress: options.onProgress,
			resolve,
			reject,
			timer: setTimeout(() => {
				settleActive(
					new Error(
						`Speech-to-text timed out after ${Math.round(TRANSCRIBE_TIMEOUT_MS / 60000)} minutes. Retry with a shorter clip.`
					)
				);
				stopWorker();
			}, TRANSCRIBE_TIMEOUT_MS)
		};
		const request = {
			type: 'transcribe' as const,
			audio,
			model: options.model,
			...(options.language ? { language: options.language } : {})
		};
		getWhisperWorker().postMessage(request, [audio.buffer as ArrayBuffer]);
	});
}

async function transcribeWithWhisper(
	source: { assetId: string; name: string; media: Blob },
	options?: {
		language?: string;
		model?: TranscriptionModelId;
		onProgress?: LoadProgressHandler;
	}
): Promise<CaptionSegment[]> {
	// the model weights come from the Hugging Face hub; there is no offline copy
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		throw new Error('Transcription needs a connection. Reconnect and try again.');
	}
	const audio = await decodeMediaToMono16k(source.media);
	const audioDuration = audio.length / TRANSCRIBE_SAMPLE_RATE;
	const output = await runWhisperInWorker(audio, {
		language: normalizeLanguage(options?.language),
		model: resolveModel(options?.model),
		onProgress: options?.onProgress
	});
	const words: TimedWord[] = [];
	for (const chunk of output.chunks ?? []) {
		const start = Math.max(0, chunk.timestamp[0]);
		const end = Math.min(audioDuration, chunk.timestamp[1]);
		if (Number.isFinite(start) && Number.isFinite(end) && chunk.text.trim()) {
			words.push({ text: chunk.text, timestamp: [start, end] });
		}
	}
	return buildTimedCaptionSegments(words);
}

registerCaptionTranscriber({
	id: 'whisper-multilingual',
	name: 'Whisper (in-browser)',
	transcribe: transcribeWithWhisper
});
