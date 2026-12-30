// Audio-based multi-camera clip sync. The module is pure numeric code: it
// builds a short-time log energy envelope from mono PCM samples and finds the
// delay that best aligns a target clip's envelope to a reference clip's
// envelope with normalized cross-correlation. No Web Audio or DOM access, so
// the helpers run under `bun test`.

export const CLIP_SYNC_ENVELOPE_RATE = 50;
export const DEFAULT_MAX_LAG_SECONDS = 10;
export const MIN_CLIP_SYNC_CONFIDENCE = 0.35;

const DEFAULT_SAMPLE_RATE = 44_100;
const SILENCE_PEAK_RMS = 1e-4;
const MIN_ENVELOPE_FRAMES = 8;
const MIN_ENVELOPE_STD = 0.02;
const MIN_OVERLAP_RATIO = 0.5;
const EPSILON = 1e-9;

export type EnergyEnvelope = {
	/** log-compressed RMS energy per frame */
	values: Float32Array;
	frameRate: number;
	frameSeconds: number;
	peakRms: number;
	silent: boolean;
};

export type ClipSyncStatus = 'ok' | 'silent' | 'too-short' | 'low-confidence';

export type ClipSyncLagResult = {
	status: ClipSyncStatus;
	/**
	 * Positive lag: the target clip's sound happens later in its source, so
	 * moving the target clip later on the timeline aligns it with the reference.
	 */
	lagSeconds: number;
	lagFrames: number;
	confidence: number;
	overlapFrames: number;
};

export type EnvelopeOptions = {
	/** envelope frame rate in frames per second (default 50 Hz) */
	envelopeRate?: number;
	/** peak RMS under which the signal is treated as silent */
	silencePeakRms?: number;
	/** first-order high-pass cutoff in Hz, removes DC and rumble */
	highPassHz?: number;
};

export type ClipSyncOptions = {
	maxLagSeconds?: number;
	minConfidence?: number;
};

function finiteSample(value: number): number {
	return Number.isFinite(value) ? value : 0;
}

function sanitizeSampleRate(sampleRate: number): number {
	return Number.isFinite(sampleRate) && sampleRate > 0
		? Math.min(768_000, Math.max(1, sampleRate))
		: DEFAULT_SAMPLE_RATE;
}

function sanitizeFrameRate(frameRate: number | undefined): number {
	if (!Number.isFinite(frameRate) || !frameRate || frameRate <= 0) {
		return CLIP_SYNC_ENVELOPE_RATE;
	}
	return Math.min(400, Math.max(5, frameRate));
}

// remove DC and low-frequency rumble with a one-pole high-pass before framing.
// Non-finite input samples become silence so later sums never turn into NaN.
export function highPassSamples(
	samples: Float32Array,
	sampleRate: number,
	cutoffHz = 80
): Float32Array {
	const rate = sanitizeSampleRate(sampleRate);
	const output = new Float32Array(samples.length);
	if (samples.length === 0) return output;
	const cutoff = Math.min(Math.max(1, finiteSample(cutoffHz)), rate / 2 - 1);
	const rc = 1 / (2 * Math.PI * cutoff);
	const dt = 1 / rate;
	const alpha = rc / (rc + dt);
	let previousInput = 0;
	let previousOutput = 0;
	for (let index = 0; index < samples.length; index += 1) {
		const input = finiteSample(samples[index]);
		const value = alpha * (previousOutput + input - previousInput);
		output[index] = Number.isFinite(value) ? value : 0;
		previousInput = input;
		previousOutput = output[index];
	}
	return output;
}

// Short-time RMS envelope with log compression. The last partial frame is
// averaged over its real samples instead of zero-padding, so a clip that does
// not divide evenly into 20 ms frames keeps the same energy at its edges.
export function computeEnergyEnvelope(
	samples: Float32Array,
	sampleRate: number,
	options: EnvelopeOptions = {}
): EnergyEnvelope {
	const rate = sanitizeSampleRate(sampleRate);
	const frameRate = sanitizeFrameRate(options.envelopeRate);
	const hop = Math.max(1, Math.round(rate / frameRate));
	const effectiveFrameRate = rate / hop;
	const frameSeconds = hop / rate;
	if (samples.length === 0) {
		return {
			values: new Float32Array(0),
			frameRate: effectiveFrameRate,
			frameSeconds,
			peakRms: 0,
			silent: true
		};
	}
	const filtered = highPassSamples(samples, rate, options.highPassHz ?? 80);
	const frameCount = Math.max(1, Math.ceil(filtered.length / hop));
	const values = new Float32Array(frameCount);
	let peakRms = 0;
	for (let frame = 0; frame < frameCount; frame += 1) {
		const start = frame * hop;
		const end = Math.min(filtered.length, start + hop);
		let sum = 0;
		for (let index = start; index < end; index += 1) {
			const value = filtered[index];
			sum += value * value;
		}
		const length = Math.max(1, end - start);
		const rms = Math.sqrt(Number.isFinite(sum) ? sum / length : 0);
		if (rms > peakRms) peakRms = rms;
		values[frame] = Math.log(rms + 1e-6);
	}
	const silenceThreshold =
		Number.isFinite(options.silencePeakRms) && (options.silencePeakRms ?? 0) >= 0
			? (options.silencePeakRms ?? SILENCE_PEAK_RMS)
			: SILENCE_PEAK_RMS;
	return {
		values,
		frameRate: effectiveFrameRate,
		frameSeconds,
		peakRms,
		silent: peakRms < silenceThreshold
	};
}

// Slice the source window a clip plays and resample it to timeline duration, so
// sourceStart, speed and reverse all line up with timeline seconds before the
// envelope is built. Non-finite samples are treated as silence.
export function extractClipAudioWindow(
	samples: Float32Array,
	sampleRate: number,
	window: {
		sourceStart: number;
		sourceDuration: number;
		timelineDuration: number;
		reversed?: boolean;
	}
): Float32Array {
	const rate = sanitizeSampleRate(sampleRate);
	const sourceStart = Math.max(0, finiteSample(window.sourceStart));
	const sourceDuration = Math.max(0, finiteSample(window.sourceDuration));
	const timelineDuration = Math.max(0, finiteSample(window.timelineDuration));
	const outputLength = Math.round(timelineDuration * rate);
	const span = sourceDuration * rate;
	if (samples.length === 0 || outputLength <= 0 || span <= 0) return new Float32Array(0);
	const start = sourceStart * rate;
	if (start >= samples.length) return new Float32Array(0);
	const output = new Float32Array(outputLength);
	const ratio = span / outputLength;
	const at = (index: number): number => {
		if (index < 0 || index >= samples.length) return 0;
		return finiteSample(samples[index]);
	};
	for (let index = 0; index < outputLength; index += 1) {
		const offset = index * ratio;
		const position = window.reversed ? start + span - 1 - offset : start + offset;
		const base = Math.floor(position);
		const fraction = position - base;
		const left = at(base);
		const right = at(base + 1);
		output[index] = left + (right - left) * fraction;
	}
	return output;
}

function centerAndVariance(values: Float32Array): { centered: Float32Array; variance: number } {
	const centered = new Float32Array(values.length);
	if (values.length === 0) return { centered, variance: 0 };
	let sum = 0;
	for (let index = 0; index < values.length; index += 1) {
		sum += finiteSample(values[index]);
	}
	const mean = sum / values.length;
	let squares = 0;
	for (let index = 0; index < values.length; index += 1) {
		const value = finiteSample(values[index]) - mean;
		centered[index] = value;
		squares += value * value;
	}
	return { centered, variance: squares / values.length };
}

function emptyLagResult(status: ClipSyncStatus): ClipSyncLagResult {
	return { status, lagSeconds: 0, lagFrames: 0, confidence: 0, overlapFrames: 0 };
}

// Normalized cross-correlation over every candidate lag in +-maxLagSeconds.
// Positive lag matches reference frame i to target frame j with i - j = lag:
// positive means the target feature is earlier in the target source than the
// reference feature is in the reference source.
export function correlateEnvelopes(
	referenceValues: Float32Array,
	targetValues: Float32Array,
	frameRate: number,
	options: ClipSyncOptions = {}
): ClipSyncLagResult {
	const rate = sanitizeFrameRate(frameRate);
	if (referenceValues.length === 0 || targetValues.length === 0) {
		return emptyLagResult('too-short');
	}
	if (referenceValues.length < MIN_ENVELOPE_FRAMES || targetValues.length < MIN_ENVELOPE_FRAMES) {
		return emptyLagResult('too-short');
	}
	const reference = centerAndVariance(referenceValues);
	const target = centerAndVariance(targetValues);
	if (
		Math.sqrt(reference.variance) < MIN_ENVELOPE_STD ||
		Math.sqrt(target.variance) < MIN_ENVELOPE_STD
	) {
		return emptyLagResult('low-confidence');
	}
	const maxLagSeconds =
		Number.isFinite(options.maxLagSeconds) && (options.maxLagSeconds ?? 0) > 0
			? (options.maxLagSeconds ?? DEFAULT_MAX_LAG_SECONDS)
			: DEFAULT_MAX_LAG_SECONDS;
	const minConfidence =
		Number.isFinite(options.minConfidence) && (options.minConfidence ?? 0) >= 0
			? (options.minConfidence ?? MIN_CLIP_SYNC_CONFIDENCE)
			: MIN_CLIP_SYNC_CONFIDENCE;
	const maxLagFrames = Math.round(maxLagSeconds * rate);
	const shorterLength = Math.min(referenceValues.length, targetValues.length);
	const minOverlap = Math.max(1, Math.ceil(shorterLength * MIN_OVERLAP_RATIO));
	const minLag = Math.max(-maxLagFrames, -(targetValues.length - minOverlap));
	const maxLag = Math.min(maxLagFrames, referenceValues.length - minOverlap);
	let bestLag = 0;
	let bestCorrelation = 0;
	let bestOverlap = 0;
	let found = false;

	for (let lag = minLag; lag <= maxLag; lag += 1) {
		const referenceStart = Math.max(0, lag);
		const targetStart = Math.max(0, -lag);
		const overlap = Math.min(
			referenceValues.length - referenceStart,
			targetValues.length - targetStart
		);
		if (overlap < minOverlap) continue;
		let dot = 0;
		let referenceEnergy = 0;
		let targetEnergy = 0;
		for (let offset = 0; offset < overlap; offset += 1) {
			const left = reference.centered[referenceStart + offset];
			const right = target.centered[targetStart + offset];
			dot += left * right;
			referenceEnergy += left * left;
			targetEnergy += right * right;
		}
		const denominator = Math.sqrt(referenceEnergy * targetEnergy);
		const correlation = denominator > EPSILON ? dot / denominator : 0;
		const safeCorrelation = Number.isFinite(correlation) ? correlation : 0;
		if (
			!found ||
			safeCorrelation > bestCorrelation + EPSILON ||
			(Math.abs(safeCorrelation - bestCorrelation) <= EPSILON && Math.abs(lag) < Math.abs(bestLag))
		) {
			found = true;
			bestLag = lag;
			bestCorrelation = safeCorrelation;
			bestOverlap = overlap;
		}
	}

	if (!found || bestCorrelation <= 0) return emptyLagResult('low-confidence');
	const confidence = Math.min(1, Math.max(0, bestCorrelation));
	return {
		status: confidence >= minConfidence ? 'ok' : 'low-confidence',
		lagSeconds: bestLag / rate,
		lagFrames: bestLag,
		confidence,
		overlapFrames: bestOverlap
	};
}

export function estimateEnvelopeLag(
	reference: EnergyEnvelope,
	target: EnergyEnvelope,
	options: ClipSyncOptions = {}
): ClipSyncLagResult {
	if (reference.values.length < MIN_ENVELOPE_FRAMES || target.values.length < MIN_ENVELOPE_FRAMES) {
		return emptyLagResult('too-short');
	}
	if (reference.silent || target.silent) return emptyLagResult('silent');
	return correlateEnvelopes(reference.values, target.values, reference.frameRate, options);
}

export function estimateAudioLag(
	referenceSamples: Float32Array,
	referenceSampleRate: number,
	targetSamples: Float32Array,
	targetSampleRate: number,
	options: ClipSyncOptions & EnvelopeOptions = {}
): ClipSyncLagResult {
	const referenceEnvelope = computeEnergyEnvelope(referenceSamples, referenceSampleRate, options);
	const targetEnvelope = computeEnergyEnvelope(targetSamples, targetSampleRate, options);
	return estimateEnvelopeLag(referenceEnvelope, targetEnvelope, options);
}
