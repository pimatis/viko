import {
	isAudioEnhanceActive,
	processAudioChannels,
	type ClipAudioEnhance
} from './enhance';

// run the offline enhancement chain over a decoded WebAudio buffer
export function enhanceAudioBuffer(
	buffer: AudioBuffer,
	enhance: ClipAudioEnhance
): AudioBuffer {
	if (!isAudioEnhanceActive(enhance)) return buffer;
	const channels: Float32Array[] = [];
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		channels.push(buffer.getChannelData(channel));
	}
	const processed = processAudioChannels(channels, buffer.sampleRate, enhance);
	const output = new AudioBuffer({
		length: buffer.length,
		numberOfChannels: buffer.numberOfChannels,
		sampleRate: buffer.sampleRate
	});
	for (let channel = 0; channel < output.numberOfChannels; channel += 1) {
		output.getChannelData(channel).set(processed[channel]);
	}
	return output;
}
