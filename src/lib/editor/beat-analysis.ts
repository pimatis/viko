// browser wrapper around the pure beat detector: decode the clip's audio with
// the shared waveform decoder and collapse every channel into one mono buffer
import { decodeAudioBuffer } from '$lib/audio/waveform';
import { detectBeatsFromSamples, type BeatDetectionOptions, type BeatDetectionResult } from './beat-detect';

export function mixBufferToMono(buffer: AudioBuffer): Float32Array {
	const channels = Math.max(1, buffer.numberOfChannels);
	const length = buffer.length;
	const mono = new Float32Array(length);
	for (let channel = 0; channel < channels; channel += 1) {
		const data = buffer.getChannelData(channel);
		for (let index = 0; index < length; index += 1) {
			mono[index] += data[index];
		}
	}
	if (channels > 1) {
		const scale = 1 / channels;
		for (let index = 0; index < length; index += 1) mono[index] *= scale;
	}
	return mono;
}

export async function analyzeClipBeats(
	src: string,
	options: BeatDetectionOptions = {}
): Promise<BeatDetectionResult> {
	const buffer = await decodeAudioBuffer(src);
	return detectBeatsFromSamples(mixBufferToMono(buffer), buffer.sampleRate, options);
}
