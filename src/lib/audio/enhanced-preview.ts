// Live preview playback for clips with audio enhancement enabled.
// Decodes the asset once, runs the same offline DSP the export mixer uses, and
// plays the processed buffer through the shared mixing engine so preview and
// export stay in sync. Processed buffers are cached by asset content, source
// URL and settings, so changing any of them invalidates the cache entry.
import { audioEngine } from './engine';
import { enhanceAudioBuffer } from './enhance-buffer';
import type { ClipAudioEnhance } from './enhance';

export type EnhancedAudioState = {
	playing: boolean;
	// absolute source time in seconds at the current timeline time
	sourceTime: number;
	rate: number;
	volume: number;
	trackId: string;
};

export type EnhancedAudioPlayer = {
	update(state: EnhancedAudioState): void;
	destroy(): void;
};

const RESYNC_THRESHOLD = 0.35;
const MIN_RATE = 0.01;
const MAX_SOURCE_END_SAFETY = 0.001;
const MAX_CACHE_ENTRIES = 8;

let sharedContext: AudioContext | null = null;
const decodedCache = new Map<string, Promise<AudioBuffer | null>>();
const processedCache = new Map<string, Promise<AudioBuffer | null>>();

function getContext(): AudioContext {
	if (!sharedContext) sharedContext = new AudioContext();
	return sharedContext;
}

function clampVolume(value: number): number {
	return Math.min(4, Math.max(0, Number.isFinite(value) ? value : 1));
}

function clampBufferOffset(value: number, duration: number): number {
	const maxOffset = Math.max(0, duration - MAX_SOURCE_END_SAFETY);
	return Math.min(maxOffset, Math.max(0, value));
}

function mirrorBuffer(buffer: AudioBuffer): AudioBuffer {
	const mirrored = new AudioBuffer({
		length: buffer.length,
		sampleRate: buffer.sampleRate,
		numberOfChannels: buffer.numberOfChannels
	});
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		const source = buffer.getChannelData(channel);
		const target = mirrored.getChannelData(channel);
		for (let index = 0; index < source.length; index += 1) {
			target[index] = source[source.length - 1 - index];
		}
	}
	return mirrored;
}

function trimCache(cache: Map<string, Promise<AudioBuffer | null>>): void {
	while (cache.size > MAX_CACHE_ENTRIES) {
		const oldest = cache.keys().next().value;
		if (oldest === undefined) break;
		cache.delete(oldest);
	}
}

function decodeSource(src: string): Promise<AudioBuffer | null> {
	const cached = decodedCache.get(src);
	if (cached) return cached;
	const promise = (async () => {
		try {
			const response = await fetch(src);
			const arrayBuffer = await response.arrayBuffer();
			return await getContext().decodeAudioData(arrayBuffer);
		} catch {
			return null;
		}
	})();
	decodedCache.set(src, promise);
	trimCache(decodedCache);
	return promise;
}

export function audioEnhanceCacheKey(
	assetId: string,
	src: string,
	enhance: ClipAudioEnhance,
	reversed: boolean
): string {
	return [
		assetId,
		src,
		enhance.denoise ? 1 : 0,
		enhance.denoiseStrength,
		enhance.isolateVoice ? 1 : 0,
		reversed ? 1 : 0
	].join('|');
}

async function getEnhancedBuffer(
	assetId: string,
	src: string,
	enhance: ClipAudioEnhance,
	reversed: boolean
): Promise<AudioBuffer | null> {
	const key = audioEnhanceCacheKey(assetId, src, enhance, reversed);
	const cached = processedCache.get(key);
	if (cached) return cached;
	const promise = (async () => {
		const decoded = await decodeSource(src);
		if (!decoded) return null;
		const processed = enhanceAudioBuffer(decoded, enhance);
		return reversed ? mirrorBuffer(processed) : processed;
	})();
	processedCache.set(key, promise);
	trimCache(processedCache);
	return promise;
}

export function clearAudioEnhancePreviewCache(): void {
	decodedCache.clear();
	processedCache.clear();
}

export async function createEnhancedAudioPlayer(
	assetId: string,
	src: string,
	enhance: ClipAudioEnhance,
	reversed: boolean,
	trackId: string
): Promise<EnhancedAudioPlayer | null> {
	const decoded = await getEnhancedBuffer(assetId, src, enhance, reversed);
	if (!decoded) return null;
	const buffer: AudioBuffer = decoded;

	const ctx = getContext();
	const gain = ctx.createGain();
	gain.gain.value = 0;
	gain.connect(audioEngine.getTrackInput(trackId));

	let source: AudioBufferSourceNode | null = null;
	let startCtxTime = 0;
	let startBufferOffset = 0;

	function stopSource() {
		const stopping = source;
		if (!stopping) return;
		source = null;
		try {
			const stopTime = ctx.currentTime + 0.03;
			gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
			stopping.stop(stopTime);
			window.setTimeout(() => stopping.disconnect(), 80);
		} catch {
			stopping.disconnect();
		}
	}

	function startSource(state: EnhancedAudioState) {
		stopSource();
		const offset = clampBufferOffset(
			reversed ? buffer.duration - state.sourceTime : state.sourceTime,
			buffer.duration
		);
		const next = ctx.createBufferSource();
		next.buffer = buffer;
		next.playbackRate.value = Math.max(MIN_RATE, state.rate);
		next.connect(gain);
		startCtxTime = ctx.currentTime;
		startBufferOffset = offset;
		next.start(0, offset);
		gain.gain.setTargetAtTime(clampVolume(state.volume), ctx.currentTime + 0.03, 0.012);
		source = next;
	}

	function apply(state: EnhancedAudioState) {
		if (!state.playing) {
			stopSource();
			return;
		}
		if (ctx.state === 'suspended') {
			void ctx.resume().catch(() => {});
		}
		const desiredOffset = clampBufferOffset(
			reversed ? buffer.duration - state.sourceTime : state.sourceTime,
			buffer.duration
		);
		const rate = Math.max(MIN_RATE, state.rate);
		if (!source) {
			startSource(state);
			return;
		}
		const elapsed = Math.max(0, ctx.currentTime - startCtxTime);
		const expectedOffset = startBufferOffset + elapsed * rate;
		if (Math.abs(expectedOffset - desiredOffset) > RESYNC_THRESHOLD) {
			startSource(state);
			return;
		}
		if (Math.abs(source.playbackRate.value - rate) > 0.001) {
			source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.02);
		}
		gain.gain.setTargetAtTime(clampVolume(state.volume), ctx.currentTime, 0.012);
	}

	return {
		update(state: EnhancedAudioState) {
			apply(state);
		},
		destroy() {
			stopSource();
			gain.disconnect();
		}
	};
}
