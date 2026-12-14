// silence detection for the "silence cut" tool: decode a clip's audio and
// return the ranges where it stays under the threshold for long enough
import { decodeAudioBuffer } from '$lib/audio/waveform';
import { roundToFrame } from './timeline';

export type SilenceOptions = {
	/** level under which audio counts as silence, in dBFS (e.g. -40) */
	thresholdDb: number;
	/** shortest silence worth cutting, in seconds */
	minDuration: number;
};

export type SilenceRange = { start: number; end: number };

export const DEFAULT_SILENCE_OPTIONS: SilenceOptions = {
	thresholdDb: -40,
	minDuration: 0.5
};

const WINDOW_SECONDS = 0.05;
// leave a little air at each edge so cut points never clip a word
const PAD_SECONDS = 0.05;

// find silent stretches in a decoded buffer, in source seconds
export function detectSilentRanges(
	buffer: AudioBuffer,
	options: SilenceOptions
): SilenceRange[] {
	const threshold = Math.pow(10, options.thresholdDb / 20);
	const channels = Math.max(1, buffer.numberOfChannels);
	const sampleRate = Math.max(1, buffer.sampleRate);
	const windowSize = Math.max(1, Math.round(sampleRate * WINDOW_SECONDS));
	const data: Float32Array[] = [];
	for (let channel = 0; channel < channels; channel += 1) {
		data.push(buffer.getChannelData(channel));
	}
	const ranges: SilenceRange[] = [];
	let silentStart = -1;
	for (let offset = 0; offset < buffer.length; offset += windowSize) {
		const end = Math.min(buffer.length, offset + windowSize);
		let peak = 0;
		for (const channel of data) {
			for (let index = offset; index < end; index += 1) {
				const value = Math.abs(channel[index]);
				if (value > peak) peak = value;
			}
		}
		if (peak <= threshold) {
			if (silentStart < 0) silentStart = offset / sampleRate;
		} else if (silentStart >= 0) {
			ranges.push({ start: silentStart, end: offset / sampleRate });
			silentStart = -1;
		}
	}
	if (silentStart >= 0) ranges.push({ start: silentStart, end: buffer.length / sampleRate });
	return ranges.filter((range) => range.end - range.start >= options.minDuration);
}

// map source-time silence to timeline ranges for one clip, then pad and merge
// them so the caller can cut them in one step
export function getClipSilenceCutRanges(
	ranges: SilenceRange[],
	clip: { startTime: number; duration: number; sourceStart?: number; speed?: number }
): SilenceRange[] {
	const sourceStart = clip.sourceStart ?? 0;
	const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
	const clipEnd = clip.startTime + clip.duration;
	const mapped: SilenceRange[] = [];
	for (const range of ranges) {
		const start = clip.startTime + (range.start - sourceStart) / speed;
		const end = clip.startTime + (range.end - sourceStart) / speed;
		const clampedStart = Math.max(clip.startTime, start);
		const clampedEnd = Math.min(clipEnd, end);
		if (clampedEnd - clampedStart <= 0) continue;
		// never cut the whole clip away
		if (clampedEnd - clampedStart >= clip.duration - 1e-3) continue;
		const paddedStart = Math.max(clip.startTime, clampedStart + PAD_SECONDS);
		const paddedEnd = Math.min(clipEnd, clampedEnd - PAD_SECONDS);
		if (paddedEnd - paddedStart <= 0) continue;
		mapped.push({ start: roundToFrame(paddedStart), end: roundToFrame(paddedEnd) });
	}
	mapped.sort((a, b) => a.start - b.start);
	const merged: SilenceRange[] = [];
	for (const range of mapped) {
		const last = merged.at(-1);
		if (last && range.start <= last.end + 1e-4) {
			last.end = Math.max(last.end, range.end);
		} else {
			merged.push({ ...range });
		}
	}
	return merged.filter((range) => range.end - range.start > 1e-3);
}

export function formatSilenceDuration(seconds: number): string {
	return `${seconds.toFixed(2)}s`;
}

// decode the clip's audio; throws a readable error when the browser can't
export async function analyzeClipSilence(
	src: string,
	options: SilenceOptions
): Promise<SilenceRange[]> {
	let buffer: AudioBuffer;
	try {
		buffer = await decodeAudioBuffer(src);
	} catch {
		throw new Error(
			'This file has no decodable audio track (Web Audio could not decode it). Try an MP4, MOV or audio file with AAC/PCM audio.'
		);
	}
	return detectSilentRanges(buffer, options);
}
