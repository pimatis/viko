// offline beat detection: pure numeric functions over mono PCM samples so the
// detector can be tested without a browser audio context.

export type BeatDetectionOptions = {
	/** analysis frame length in seconds (default 10 ms) */
	frameSeconds?: number;
	/** slowest tempo considered, in beats per minute */
	minBpm?: number;
	/** fastest tempo considered, in beats per minute */
	maxBpm?: number;
	/** peaks below local mean times this factor are ignored */
	thresholdFactor?: number;
};

export type BeatDetectionStatus = 'ok' | 'silent' | 'no-beats';

export type BeatDetectionResult = {
	status: BeatDetectionStatus;
	/** estimated tempo, beats per minute */
	bpm: number;
	/** beat times in source seconds */
	beats: number[];
	/** detected onset times in source seconds */
	onsets: number[];
	frameSeconds: number;
};

const DEFAULT_FRAME_SECONDS = 0.01;
const DEFAULT_MIN_BPM = 60;
const DEFAULT_MAX_BPM = 200;
const DEFAULT_THRESHOLD_FACTOR = 1.5;
const SILENCE_RMS = 1e-4;
const THRESHOLD_WINDOW_SECONDS = 0.5;

function clampNumber(value: number, min: number, max: number, fallback: number): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

// RMS energy per short frame, collapsed to mono when several channels are given
export function computeEnergyEnvelope(
	samples: Float32Array,
	sampleRate: number,
	frameSeconds = DEFAULT_FRAME_SECONDS
): { energy: Float32Array; hop: number; frameDuration: number } {
	const rate = sampleRate > 0 ? sampleRate : 44100;
	const frame = clampNumber(frameSeconds, 0.002, 0.05, DEFAULT_FRAME_SECONDS);
	const hop = Math.max(1, Math.round(rate * frame));
	const frameCount = Math.max(1, Math.ceil(samples.length / hop));
	const energy = new Float32Array(frameCount);
	for (let index = 0; index < frameCount; index += 1) {
		const start = index * hop;
		const end = Math.min(samples.length, start + hop);
		let sum = 0;
		for (let sample = start; sample < end; sample += 1) {
			const value = samples[sample];
			sum += value * value;
		}
		const length = Math.max(1, end - start);
		energy[index] = Math.sqrt(sum / length);
	}
	return { energy, hop, frameDuration: hop / rate };
}

// positive energy change between frames; only rises count as onsets
export function computeOnsetEnvelope(energy: Float32Array): Float32Array {
	const onset = new Float32Array(energy.length);
	for (let index = 1; index < energy.length; index += 1) {
		onset[index] = Math.max(0, energy[index] - energy[index - 1]);
	}
	return onset;
}

function pickOnsetPeaks(
	onset: Float32Array,
	frameDuration: number,
	minIntervalFrames: number,
	thresholdFactor: number,
	energyPeak: number
): number[] {
	const frameCount = onset.length;
	let globalMax = 0;
	for (let index = 0; index < frameCount; index += 1) {
		if (onset[index] > globalMax) globalMax = onset[index];
	}
	if (globalMax <= 0) return [];

	const windowFrames = Math.max(2, Math.round(THRESHOLD_WINDOW_SECONDS / frameDuration));
	// prefix sums give the local mean threshold in constant time per frame
	const prefix = new Float64Array(frameCount + 1);
	for (let index = 0; index < frameCount; index += 1) {
		prefix[index + 1] = prefix[index] + onset[index];
	}
	// steady tones wobble a little frame to frame, so require an onset to be a
	// meaningful step relative to the loudest frame as well as the local mean
	const floor = Math.max(globalMax * 0.02, energyPeak * 0.05);
	const peaks: number[] = [];
	let lastPeak = -minIntervalFrames;
	for (let index = 1; index < frameCount - 1; index += 1) {
		const value = onset[index];
		if (value <= floor) continue;
		const start = Math.max(0, index - windowFrames);
		const end = Math.min(frameCount, index + windowFrames + 1);
		const mean = (prefix[end] - prefix[start]) / Math.max(1, end - start);
		const threshold = Math.max(floor, mean * thresholdFactor);
		if (value <= threshold) continue;
		// keep the strongest frame of a broad onset
		if (
			value < onset[index - 1] ||
			value < onset[index + 1] ||
			(value === onset[index - 1] && onset[index - 1] > 0)
		) {
			continue;
		}
		if (index - lastPeak < minIntervalFrames) continue;
		peaks.push(index);
		lastPeak = index;
	}
	return peaks;
}

function estimatePeriodFrames(
	onset: Float32Array,
	minLag: number,
	maxLag: number
): number | null {
	const frameCount = onset.length;
	const limit = Math.min(maxLag, frameCount - 2);
	if (limit < minLag || minLag < 1) return null;
	const correlation = new Float64Array(limit + 2);
	let bestLag = -1;
	let bestValue = 0;
	for (let lag = minLag; lag <= limit; lag += 1) {
		let product = 0;
		let leftEnergy = 0;
		let rightEnergy = 0;
		for (let index = lag; index < frameCount; index += 1) {
			const left = onset[index];
			const right = onset[index - lag];
			product += left * right;
			leftEnergy += left * left;
			rightEnergy += right * right;
		}
		const denominator = Math.sqrt(leftEnergy * rightEnergy);
		const value = denominator > 0 ? product / denominator : 0;
		correlation[lag] = value;
		if (value > bestValue) {
			bestValue = value;
			bestLag = lag;
		}
	}
	if (bestLag < 0 || bestValue <= 0.05) return null;
	// a periodic train correlates just as well at multiples of the period, so
	// prefer the shortest lag that is nearly as strong as the best one
	let chosenLag = bestLag;
	for (let lag = minLag; lag < bestLag; lag += 1) {
		if (correlation[lag] >= bestValue * 0.9) {
			chosenLag = lag;
			break;
		}
	}
	const before = correlation[chosenLag - 1] ?? 0;
	const center = correlation[chosenLag];
	const after = correlation[chosenLag + 1] ?? 0;
	const curvature = before - 2 * center + after;
	const delta = curvature !== 0 ? (0.5 * (before - after)) / curvature : 0;
	const refined = chosenLag + Math.max(-0.5, Math.min(0.5, delta));
	return refined > 0 ? refined : chosenLag;
}

function estimatePhaseFrames(onset: Float32Array, periodFrames: number): number {
	let cosSum = 0;
	let sinSum = 0;
	for (let index = 0; index < onset.length; index += 1) {
		const strength = onset[index];
		if (strength <= 0) continue;
		const angle = (2 * Math.PI * index) / periodFrames;
		cosSum += strength * Math.cos(angle);
		sinSum += strength * Math.sin(angle);
	}
	if (cosSum === 0 && sinSum === 0) return 0;
	let phase = (Math.atan2(sinSum, cosSum) / (2 * Math.PI)) * periodFrames;
	if (phase < 0) phase += periodFrames;
	return phase;
}

// detect onsets, estimate tempo from the onset-envelope autocorrelation and
// lay out a beat grid across the analysed samples
export function detectBeatsFromSamples(
	samples: Float32Array,
	sampleRate: number,
	options: BeatDetectionOptions = {}
): BeatDetectionResult {
	const frameSeconds = clampNumber(
		options.frameSeconds ?? DEFAULT_FRAME_SECONDS,
		0.002,
		0.05,
		DEFAULT_FRAME_SECONDS
	);
	const minBpm = clampNumber(options.minBpm ?? DEFAULT_MIN_BPM, 20, 400, DEFAULT_MIN_BPM);
	const maxBpm = clampNumber(options.maxBpm ?? DEFAULT_MAX_BPM, minBpm, 400, DEFAULT_MAX_BPM);
	const thresholdFactor = clampNumber(
		options.thresholdFactor ?? DEFAULT_THRESHOLD_FACTOR,
		0.1,
		10,
		DEFAULT_THRESHOLD_FACTOR
	);
	const { energy, frameDuration } = computeEnergyEnvelope(samples, sampleRate, frameSeconds);
	let rms = 0;
	let energyPeak = 0;
	for (let index = 0; index < energy.length; index += 1) {
		rms += energy[index] * energy[index];
		if (energy[index] > energyPeak) energyPeak = energy[index];
	}
	rms = Math.sqrt(rms / Math.max(1, energy.length));
	if (!(rms > SILENCE_RMS)) {
		return { status: 'silent', bpm: 0, beats: [], onsets: [], frameSeconds: frameDuration };
	}

	const onset = computeOnsetEnvelope(energy);
	const minIntervalFrames = Math.max(1, Math.round(60 / maxBpm / frameDuration));
	const peaks = pickOnsetPeaks(
		onset,
		frameDuration,
		minIntervalFrames,
		thresholdFactor,
		energyPeak
	);
	const onsets = peaks.map((frame) => frame * frameDuration);
	if (peaks.length < 2) {
		return { status: 'no-beats', bpm: 0, beats: [], onsets, frameSeconds: frameDuration };
	}

	const minLag = Math.max(1, Math.floor(60 / maxBpm / frameDuration));
	const maxLag = Math.max(minLag + 1, Math.ceil(60 / minBpm / frameDuration));
	const periodFrames = estimatePeriodFrames(onset, minLag, maxLag);
	if (periodFrames === null) {
		return { status: 'no-beats', bpm: 0, beats: [], onsets, frameSeconds: frameDuration };
	}
	const periodSeconds = periodFrames * frameDuration;
	const bpm = 60 / periodSeconds;
	const durationSeconds = samples.length / Math.max(1, sampleRate);
	const phaseFrames = estimatePhaseFrames(onset, periodFrames);
	const beats: number[] = [];
	const epsilon = frameDuration * 0.25;
	for (let beat = phaseFrames * frameDuration; beat < durationSeconds - epsilon; beat += periodSeconds) {
		beats.push(Math.max(0, beat));
		if (beats.length > 10000) break;
	}
	if (beats.length === 0) {
		return { status: 'no-beats', bpm: 0, beats: [], onsets, frameSeconds: frameDuration };
	}
	return { status: 'ok', bpm, beats, onsets, frameSeconds: frameDuration };
}

// snap times to project frame boundaries and sort/deduplicate the result
export function snapTimesToFrames(times: number[], frameRate = 30): number[] {
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
	const snapped = times
		.filter((time) => Number.isFinite(time) && time >= 0)
		.map((time) => Math.round(time * fps) / fps);
	return [...new Set(snapped)].sort((left, right) => left - right);
}

export type BeatClipWindow = {
	startTime: number;
	duration: number;
	sourceStart?: number;
	speed?: number;
	reversed?: boolean;
	frozen?: boolean;
};

// map source-time beats into timeline time for one clip, keeping only beats
// that fall inside the clip's used source window and snapping to frames
export function mapBeatsToClip(
	beats: number[],
	clip: BeatClipWindow,
	frameRate = 30
): number[] {
	if (clip.frozen === true) return [];
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
	const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
	const sourceStart = clip.sourceStart ?? 0;
	const windowDuration = clip.duration * speed;
	const windowEnd = sourceStart + windowDuration;
	const mapped: number[] = [];
	for (const beat of beats) {
		if (!Number.isFinite(beat)) continue;
		if (beat < sourceStart - 1e-6 || beat > windowEnd + 1e-6) continue;
		const offset = clip.reversed === true ? windowEnd - beat : beat - sourceStart;
		const clipTime = offset / speed;
		if (clipTime < -1e-6 || clipTime > clip.duration + 1e-6) continue;
		const timelineTime = clip.startTime + Math.min(clip.duration, Math.max(0, clipTime));
		mapped.push(timelineTime);
	}
	return snapTimesToFrames(mapped, fps);
}
