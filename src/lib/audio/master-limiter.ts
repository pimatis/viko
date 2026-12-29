// Master peak limiter for the exported audio mix.
// Pure, offline and dependency-free: it runs over plain Float32Array channels
// in the export mix and unit tests alike.
//
// Pipeline: 4x windowed-sinc oversampling estimates the inter-sample (true)
// peak per frame, a short lookahead window shapes a smooth attack around
// upcoming peaks, and an exponential release restores the gain afterwards.
// Frames whose estimated peak already sits under the ceiling are left bit
// identical.

export const PEAK_LIMITER_MIN_CEILING_DB = -6;
export const PEAK_LIMITER_MAX_CEILING_DB = 0;
export const DEFAULT_PEAK_LIMITER_CEILING_DB = -1;
export const PEAK_LIMITER_LOOKAHEAD_SECONDS = 0.0015;
export const PEAK_LIMITER_RELEASE_SECONDS = 0.08;

export function normalizePeakLimiterCeilingDb(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return DEFAULT_PEAK_LIMITER_CEILING_DB;
	}
	const clamped = Math.min(
		PEAK_LIMITER_MAX_CEILING_DB,
		Math.max(PEAK_LIMITER_MIN_CEILING_DB, value)
	);
	return Math.round(clamped * 10) / 10;
}

export type PeakLimiterStats = {
	/** estimated true peak of the input in dBFS */
	inputPeakDb: number;
	/** sample peak of the output in dBFS */
	outputPeakDb: number;
	/** largest gain reduction applied during the pass, in dB */
	peakReductionDb: number;
	/** number of frames whose gain was reduced */
	limitedFrames: number;
};

export type PeakLimiterResult = {
	/** present only when the signal was actually limited; same refs otherwise */
	channels: Float32Array[];
	limited: boolean;
	stats: PeakLimiterStats;
};

// 8-tap windowed-sinc interpolation kernels for the 4x oversampling grid.
const INTERP_TAPS = [-3, -2, -1, 0, 1, 2, 3, 4] as const;
const INTERP_FRACTIONS = [0.25, 0.5, 0.75] as const;

function sinc(x: number): number {
	if (Math.abs(x) < 1e-9) return 1;
	const px = Math.PI * x;
	return Math.sin(px) / px;
}

const INTERP_COEFFS: number[][] = INTERP_FRACTIONS.map((fraction) => {
	const raw = INTERP_TAPS.map((tap) => {
		const distance = fraction - tap;
		const window = Math.abs(distance) < 4 ? 0.5 * (1 + Math.cos((Math.PI * distance) / 4)) : 0;
		return sinc(distance) * window;
	});
	const sum = raw.reduce((total, value) => total + value, 0);
	return raw.map((value) => value / sum);
});

// Per-frame peak estimate across all channels: the larger of the sample peak
// and three interpolated points between each sample pair.
function estimateFramePeaks(
	channels: readonly Float32Array[],
	frameCount: number,
	samplePeak: number,
	ceiling: number
): Float64Array {
	const peaks = new Float64Array(frameCount);
	// A bandlimited signal with all samples under half the ceiling cannot
	// reconstruct above the ceiling, so quiet material skips oversampling.
	if (samplePeak <= ceiling * 0.5) {
		peaks.fill(samplePeak);
		return peaks;
	}
	for (const channel of channels) {
		for (let frame = 0; frame < frameCount; frame += 1) {
			const sample = Math.abs(channel[frame]);
			if (sample > peaks[frame]) peaks[frame] = sample;
			for (let kernel = 0; kernel < INTERP_COEFFS.length; kernel += 1) {
				const coeffs = INTERP_COEFFS[kernel];
				let sum = 0;
				for (let tap = 0; tap < INTERP_TAPS.length; tap += 1) {
					const index = frame + INTERP_TAPS[tap];
					if (index < 0 || index >= frameCount) continue;
					sum += channel[index] * coeffs[tap];
				}
				const magnitude = Math.abs(sum);
				if (magnitude > peaks[frame]) peaks[frame] = magnitude;
			}
		}
	}
	return peaks;
}

export function processPeakLimiter(
	channels: readonly Float32Array[],
	sampleRate: number,
	ceilingDb: number
): PeakLimiterResult {
	const ceiling = Math.pow(10, normalizePeakLimiterCeilingDb(ceilingDb) / 20);
	const validChannels = channels.filter((channel) => channel.length > 0);
	const frameCount = validChannels.length
		? Math.min(...validChannels.map((channel) => channel.length))
		: 0;
	if (frameCount === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
		const peakDb = -Infinity;
		return {
			channels: [...channels],
			limited: false,
			stats: { inputPeakDb: peakDb, outputPeakDb: peakDb, peakReductionDb: 0, limitedFrames: 0 }
		};
	}

	let samplePeak = 0;
	for (const channel of validChannels) {
		for (let frame = 0; frame < frameCount; frame += 1) {
			const magnitude = Math.abs(channel[frame]);
			if (magnitude > samplePeak) samplePeak = magnitude;
		}
	}

	const peaks = estimateFramePeaks(validChannels, frameCount, samplePeak, ceiling);
	let inputPeak = 0;
	for (let frame = 0; frame < frameCount; frame += 1) {
		if (peaks[frame] > inputPeak) inputPeak = peaks[frame];
	}
	const inputPeakDb = inputPeak > 0 ? 20 * Math.log10(inputPeak) : -Infinity;

	// Fast path: nothing crosses the ceiling, leave the signal untouched.
	if (inputPeak <= ceiling) {
		const outputPeakDb = samplePeak > 0 ? 20 * Math.log10(samplePeak) : -Infinity;
		return {
			channels: [...channels],
			limited: false,
			stats: { inputPeakDb, outputPeakDb, peakReductionDb: 0, limitedFrames: 0 }
		};
	}

	const targets = new Float32Array(frameCount);
	for (let frame = 0; frame < frameCount; frame += 1) {
		targets[frame] = peaks[frame] > ceiling ? ceiling / peaks[frame] : 1;
	}

	const lookahead = Math.max(1, Math.round(sampleRate * PEAK_LIMITER_LOOKAHEAD_SECONDS));
	// Sliding minimum of the required gain over [frame, frame + lookahead], so
	// the gain starts dropping before a peak arrives.
	const minFuture = new Float32Array(frameCount);
	const deque = new Int32Array(frameCount + 1);
	let head = 0;
	let tail = 0;
	let nextAdd = 0;
	for (let frame = 0; frame < frameCount; frame += 1) {
		const windowEnd = Math.min(frameCount - 1, frame + lookahead);
		while (nextAdd <= windowEnd) {
			const value = targets[nextAdd];
			while (tail > head && targets[deque[tail - 1]] >= value) tail -= 1;
			deque[tail] = nextAdd;
			tail += 1;
			nextAdd += 1;
		}
		while (deque[head] < frame) head += 1;
		minFuture[frame] = targets[deque[head]];
	}

	// Moving average over the previous lookahead window turns the gain steps
	// into linear attack ramps. Every sample in the window is already <= the
	// current target, so the smoothed gain never rises above it.
	const smoothed = new Float32Array(frameCount);
	let runningSum = 0;
	for (let frame = 0; frame < frameCount; frame += 1) {
		runningSum += minFuture[frame];
		if (frame - lookahead - 1 >= 0) runningSum -= minFuture[frame - lookahead - 1];
		const count = Math.min(frame + 1, lookahead + 1);
		smoothed[frame] = runningSum / count;
	}

	const releaseCoeff = 1 - Math.exp(-1 / (sampleRate * PEAK_LIMITER_RELEASE_SECONDS));
	const output = validChannels.map((channel) => new Float32Array(channel.length));
	let gain = 1;
	let minGain = 1;
	let limitedFrames = 0;
	let outputPeak = 0;
	for (let frame = 0; frame < frameCount; frame += 1) {
		const target = smoothed[frame];
		if (target <= gain) {
			gain = target;
		} else {
			gain += (target - gain) * releaseCoeff;
		}
		if (gain < minGain) minGain = gain;
		if (gain < 1 - 1e-6) limitedFrames += 1;
		for (let channel = 0; channel < validChannels.length; channel += 1) {
			let sample = validChannels[channel][frame] * gain;
			// Float rounding must never push an output sample past the ceiling.
			if (sample > ceiling) sample = ceiling;
			else if (sample < -ceiling) sample = -ceiling;
			output[channel][frame] = sample;
			const magnitude = Math.abs(sample);
			if (magnitude > outputPeak) outputPeak = magnitude;
		}
	}

	const outputPeakDb = outputPeak > 0 ? 20 * Math.log10(outputPeak) : -Infinity;
	return {
		channels: output,
		limited: true,
		stats: {
			inputPeakDb,
			outputPeakDb,
			peakReductionDb: minGain > 0 ? -20 * Math.log10(minGain) : Infinity,
			limitedFrames
		}
	};
}

export function applyPeakLimiterToAudioBuffer(
	buffer: AudioBuffer,
	ceilingDb: number
): PeakLimiterStats {
	const channels: Float32Array[] = [];
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		channels.push(buffer.getChannelData(channel));
	}
	const result = processPeakLimiter(channels, buffer.sampleRate, ceilingDb);
	if (result.limited) {
		for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
			buffer.getChannelData(channel).set(result.channels[channel]);
		}
	}
	return result.stats;
}
