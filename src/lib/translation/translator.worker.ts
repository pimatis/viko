import { env, pipeline, Tensor } from '@huggingface/transformers';
import { createLoadProgressTracker, type LoadProgressEvent } from '$lib/transcription/progress';
import {
	getTranslationModel,
	isTranslationLanguageId,
	type TranslationLanguageId
} from './options';

// translation models are encoder/decoder networks; running them in a worker
// keeps the editor responsive while the model downloads and generates text
const WEBGPU_PROBE_TIMEOUT_MS = 3000;
const MAX_INPUT_TOKENS = 500;
const MAX_NEW_TOKENS = 256;

export type TranslationWorkerRequest = {
	type: 'translate';
	texts: string[];
	from: TranslationLanguageId;
	to: TranslationLanguageId;
};

export type TranslationWorkerResponse =
	| { type: 'progress'; progress: number; file: string | null }
	| { type: 'phase'; phase: 'translating' }
	| { type: 'text-progress'; completed: number; total: number }
	| { type: 'result'; translations: string[] }
	| { type: 'error'; message: string };

type TranslationTokenizer = {
	encode: (text: string, options?: { add_special_tokens?: boolean }) => number[];
	convert_tokens_to_ids: (token: string) => number;
	batch_decode: (batch: unknown, options?: { skip_special_tokens?: boolean }) => string[];
};

type TranslationModel = {
	generate: (inputs: Record<string, unknown>) => Promise<unknown>;
};

type LoadedTranslator = {
	model: TranslationModel;
	tokenizer: TranslationTokenizer;
	prefixId: number | null;
};

let translatorPromise: Promise<LoadedTranslator> | null = null;
let translatorKey: string | null = null;

function post(message: TranslationWorkerResponse) {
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

async function createTranslator(
	from: TranslationLanguageId,
	to: TranslationLanguageId
): Promise<LoadedTranslator> {
	const spec = getTranslationModel(from, to);
	if (!spec) throw new Error(`Unsupported language pair: ${from} -> ${to}`);
	env.allowLocalModels = false;
	env.backends.onnx.wasm!.numThreads = 1;
	env.backends.onnx.wasm!.proxy = false;
	const trackProgress = createLoadProgressTracker((progress, file) => {
		post({ type: 'progress', progress, file });
	});
	const load = (device: 'webgpu' | 'wasm', dtype: 'q8' | 'fp32') =>
		pipeline('translation', spec.model, {
			device,
			dtype,
			progress_callback: trackProgress as (event: LoadProgressEvent) => void
		});

	let loaded: Awaited<ReturnType<typeof load>> | null = null;
	if (await hasWebGpuAdapter()) {
		try {
			loaded = await load('webgpu', 'q8');
		} catch {
			// fall through to the wasm backend
		}
	}
	if (!loaded) loaded = await load('wasm', 'q8');
	const tokenizer = loaded.tokenizer as unknown as TranslationTokenizer;
	const prefixId = spec.prefix ? Number(tokenizer.convert_tokens_to_ids(spec.prefix)) : null;
	return {
		model: loaded.model as unknown as TranslationModel,
		tokenizer,
		prefixId: prefixId !== null && Number.isFinite(prefixId) ? prefixId : null
	};
}

async function translateText(translator: LoadedTranslator, text: string): Promise<string> {
	const trimmed = text.trim();
	if (!trimmed) return '';
	let inputIds = translator.tokenizer.encode(trimmed, { add_special_tokens: true });
	if (inputIds.length > MAX_INPUT_TOKENS) {
		inputIds = [...inputIds.slice(0, MAX_INPUT_TOKENS - 1), inputIds[inputIds.length - 1]];
	}
	// transformers.js' Marian fast tokenizer splits the language token; feeding
	// the id directly keeps models such as opus-mt-en-trk locked to Turkish
	if (translator.prefixId !== null) inputIds = [translator.prefixId, ...inputIds];
	const input = new Tensor('int64', BigInt64Array.from(inputIds.map((id) => BigInt(id))), [
		1,
		inputIds.length
	]);
	const attentionMask = new Tensor('int64', BigInt64Array.from(inputIds.map(() => 1n)), [
		1,
		inputIds.length
	]);
	const output = await translator.model.generate({
		input_ids: input,
		attention_mask: attentionMask,
		max_new_tokens: MAX_NEW_TOKENS
	});
	const [translated] = translator.tokenizer.batch_decode(output, { skip_special_tokens: true });
	return (translated ?? '').trim();
}

self.onmessage = async (event: MessageEvent<TranslationWorkerRequest>) => {
	const data = event.data;
	if (data?.type !== 'translate') return;
	if (!isTranslationLanguageId(data.from) || !isTranslationLanguageId(data.to)) {
		post({ type: 'error', message: 'Unsupported translation language' });
		return;
	}
	const key = `${data.from}-${data.to}`;
	try {
		if (!translatorPromise || translatorKey !== key) {
			translatorPromise = createTranslator(data.from, data.to);
			translatorKey = key;
		}
		const translator = await translatorPromise;
		post({ type: 'phase', phase: 'translating' });
		const translations: string[] = [];
		for (let index = 0; index < data.texts.length; index += 1) {
			translations.push(await translateText(translator, data.texts[index]));
			post({ type: 'text-progress', completed: index + 1, total: data.texts.length });
		}
		post({ type: 'result', translations });
	} catch (error) {
		// let the next request retry the load instead of replaying the failure
		if (translatorKey === key) {
			translatorPromise = null;
			translatorKey = null;
		}
		post({
			type: 'error',
			message: error instanceof Error ? error.message : 'Translation failed'
		});
	}
};
