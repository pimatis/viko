import { getClipSourceOffset, type Clip } from '$lib/editor/timeline';
import type { MediaAsset } from '$lib/editor/sidebar';
import { decodeAudioAssets, type LoadedAudioClip } from '$lib/export/audio';
import { measureIntegratedLoudness, type LoudnessMeasurement } from '$lib/audio/loudness';
import { planClipLoudnessGain, type ClipLoudnessPlan } from '$lib/audio/clip-loudness';

// Integrated loudness of the source window the clip actually plays:
// [sourceStart, sourceStart + consumed source duration]. Reversed clips play
// the same window backward, so the measurement is direction-independent.
export async function analyzeClipLoudness(
	clip: Clip,
	asset: MediaAsset
): Promise<LoudnessMeasurement | null> {
	if (!clip.assetId || (asset.kind !== 'audio' && asset.kind !== 'video')) return null;
	const loaded: LoadedAudioClip = {
		clip,
		trackId: 'normalize',
		startTime: clip.startTime,
		duration: clip.duration,
		sourceStart: clip.sourceStart ?? 0,
		speed: clip.speed ?? 1,
		ramped: clip.keyframes?.some((keyframe) => keyframe.property === 'speed') ?? false,
		reversed: clip.reversed === true,
		assetId: clip.assetId,
		assetSrc: asset.src,
		trackVolume: 1,
		trackPan: 0
	};
	const { buffers } = await decodeAudioAssets([loaded]);
	const buffer = buffers.get(clip.assetId);
	if (!buffer || buffer.length === 0) return null;

	const sampleRate = buffer.sampleRate;
	const sourceStart = clip.sourceStart ?? 0;
	const windowDuration = getClipSourceOffset(clip, clip.duration);
	const startSample = Math.max(0, Math.floor(sourceStart * sampleRate));
	const endSample = Math.min(buffer.length, Math.ceil((sourceStart + windowDuration) * sampleRate));
	if (endSample <= startSample) return null;

	const channels: Float32Array[] = [];
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		channels.push(buffer.getChannelData(channel).subarray(startSample, endSample));
	}
	return measureIntegratedLoudness(channels, sampleRate);
}

/**
 * Decode the clip's window, measure integrated loudness and plan the gain that
 * lands on the target. A missing/unreadable window is reported as unmeasurable
 * so the editor can show the same info path as a silent clip.
 */
export async function normalizeClipLoudness(
	clip: Clip,
	asset: MediaAsset,
	targetLufs: number
): Promise<ClipLoudnessPlan> {
	const measurement = await analyzeClipLoudness(clip, asset);
	if (!measurement) return planClipLoudnessGain(Number.NaN, targetLufs);
	return planClipLoudnessGain(measurement.integratedLufs, targetLufs);
}
