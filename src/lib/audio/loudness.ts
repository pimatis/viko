// ITU-R BS.1770 / EBU R128 integrated loudness measurement and gain math.
// Pure, offline and dependency-free: it runs over plain Float32Array channels
// in the editor, the export mix and unit tests alike.
//
// Pipeline: K-weighting (high shelf + RLB high-pass) per channel, 400 ms blocks
// with a 100 ms hop, an absolute -70 LUFS gate and a relative -10 LU gate.

export const LOUDNESS_ABSOLUTE_GATE_LUFS = -70;
export const LOUDNESS_RELATIVE_GATE_LU = 10;
export const LOUDNESS_BLOCK_SECONDS = 0.4;
export const LOUDNESS_HOP_SECONDS = 0.1;

export type LoudnessPresetId = 'streaming' | 'podcast' | 'broadcast';

export type LoudnessPreset = {
	id: LoudnessPresetId;
	targetLufs: number;
};

export const LOUDNESS_PRESETS: readonly LoudnessPreset[] = [
	{ id: 'streaming', targetLufs: -14 },
	{ id: 'podcast', targetLufs: -16 },
	{ id: 'broadcast', targetLufs: -23 }
];

export const DEFAULT_LOUDNESS_TARGET_LUFS = LOUDNESS_PRESETS[0].targetLufs;

export function normalizeLoudnessTargetLufs(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_LOUDNESS_TARGET_LUFS;
	return LOUDNESS_PRESETS.some((preset) => preset.targetLufs === value)
		? value
		: DEFAULT_LOUDNESS_TARGET_LUFS;
}

export type LoudnessMeasurement = {
	integratedLufs: number;
	gatedBlocks: number;
};

export type LoudnessMeasurementStatus =
	'idle' | 'measuring' | 'ready' | 'empty' | 'silent' | 'error';

type BiquadCoefficients = {
	b0: number;
	b1: number;
	b2: number;
	a1: number;
	a2: number;
};

// ITU-R BS.1770 channel weights: L, R, C, LFE (excluded), Ls, Rs.
const CHANNEL_WEIGHTS = [1, 1, 1, 0, 1.41, 1.41];

function highShelfCoefficients(sampleRate: number): BiquadCoefficients {
	const f0 = 1681.974450955533;
	const gainDb = 3.999843853973347;
	const q = 0.7071752369554196;
	const k = Math.tan((Math.PI * f0) / sampleRate);
	const vh = Math.pow(10, gainDb / 20);
	const vb = Math.pow(vh, 0.4996667741545416);
	const a0 = 1 + k / q + k * k;
	return {
		b0: (vh + (vb * k) / q + k * k) / a0,
		b1: (2 * (k * k - vh)) / a0,
		b2: (vh - (vb * k) / q + k * k) / a0,
		a1: (2 * (k * k - 1)) / a0,
		a2: (1 - k / q + k * k) / a0
	};
}

function rlbHighPassCoefficients(sampleRate: number): BiquadCoefficients {
	const f0 = 38.13547087602444;
	const q = 0.5003270373238773;
	const k = Math.tan((Math.PI * f0) / sampleRate);
	const a0 = 1 + k / q + k * k;
	return {
		b0: 1,
		b1: -2,
		b2: 1,
		a1: (2 * (k * k - 1)) / a0,
		a2: (1 - k / q + k * k) / a0
	};
}

function runBiquad(samples: Float64Array, coeffs: BiquadCoefficients): Float64Array {
	const output = new Float64Array(samples.length);
	let z1 = 0;
	let z2 = 0;
	for (let index = 0; index < samples.length; index += 1) {
		const input = samples[index];
		const value = coeffs.b0 * input + z1;
		z1 = coeffs.b1 * input - coeffs.a1 * value + z2;
		z2 = coeffs.b2 * input - coeffs.a2 * value;
		output[index] = value;
	}
	return output;
}

function filterChannel(
	samples: Float32Array,
	first: BiquadCoefficients,
	second: BiquadCoefficients
): Float64Array {
	const input = new Float64Array(samples.length);
	for (let index = 0; index < samples.length; index += 1) input[index] = samples[index];
	return runBiquad(runBiquad(input, first), second);
}

export function measureIntegratedLoudness(
	channels: readonly Float32Array[],
	sampleRate: number
): LoudnessMeasurement {
	if (!Number.isFinite(sampleRate) || sampleRate <= 0 || channels.length === 0) {
		return { integratedLufs: -Infinity, gatedBlocks: 0 };
	}
	const length = Math.min(...channels.map((channel) => channel.length));
	const hop = Math.max(1, Math.round(sampleRate * LOUDNESS_HOP_SECONDS));
	const blockLength = Math.max(1, Math.round(sampleRate * LOUDNESS_BLOCK_SECONDS));
	if (length < blockLength) return { integratedLufs: -Infinity, gatedBlocks: 0 };

	const firstStage = highShelfCoefficients(sampleRate);
	const secondStage = rlbHighPassCoefficients(sampleRate);
	const prefixes: { prefix: Float64Array; weight: number }[] = [];
	for (let index = 0; index < channels.length; index += 1) {
		const weight = CHANNEL_WEIGHTS[index] ?? 1;
		if (weight === 0) continue;
		const filtered = filterChannel(channels[index], firstStage, secondStage);
		const prefix = new Float64Array(length + 1);
		for (let sample = 0; sample < length; sample += 1) {
			const value = filtered[sample];
			prefix[sample + 1] = prefix[sample] + value * value;
		}
		prefixes.push({ prefix, weight });
	}
	if (prefixes.length === 0) return { integratedLufs: -Infinity, gatedBlocks: 0 };

	const blocks: { energy: number; loudness: number }[] = [];
	for (let start = 0; start + blockLength <= length; start += hop) {
		let energy = 0;
		const end = start + blockLength;
		for (const { prefix, weight } of prefixes) {
			energy += weight * ((prefix[end] - prefix[start]) / blockLength);
		}
		const loudness = energy > 0 ? -0.691 + 10 * Math.log10(energy) : -Infinity;
		blocks.push({ energy, loudness });
	}

	const absoluteGated = blocks.filter((block) => block.loudness > LOUDNESS_ABSOLUTE_GATE_LUFS);
	if (absoluteGated.length === 0) return { integratedLufs: -Infinity, gatedBlocks: 0 };

	const meanAbsEnergy =
		absoluteGated.reduce((sum, block) => sum + block.energy, 0) / absoluteGated.length;
	const relativeThreshold = -0.691 + 10 * Math.log10(meanAbsEnergy) - LOUDNESS_RELATIVE_GATE_LU;

	const gated = absoluteGated.filter((block) => block.loudness > relativeThreshold);
	if (gated.length === 0) return { integratedLufs: -Infinity, gatedBlocks: 0 };

	const meanGatedEnergy = gated.reduce((sum, block) => sum + block.energy, 0) / gated.length;
	return {
		integratedLufs: -0.691 + 10 * Math.log10(meanGatedEnergy),
		gatedBlocks: gated.length
	};
}

export function measureAudioBufferLoudness(buffer: AudioBuffer): LoudnessMeasurement {
	const channels: Float32Array[] = [];
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		channels.push(buffer.getChannelData(channel));
	}
	return measureIntegratedLoudness(channels, buffer.sampleRate);
}

export function loudnessGainDb(measuredLufs: number, targetLufs: number): number {
	if (!Number.isFinite(measuredLufs) || !Number.isFinite(targetLufs)) return 0;
	return targetLufs - measuredLufs;
}

export function dbToLinearGain(db: number): number {
	if (!Number.isFinite(db)) return 1;
	return Math.pow(10, db / 20);
}

export function applyGainToAudioBuffer(buffer: AudioBuffer, gain: number): void {
	if (!Number.isFinite(gain) || gain === 1) return;
	for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
		const data = buffer.getChannelData(channel);
		for (let index = 0; index < data.length; index += 1) {
			data[index] *= gain;
		}
	}
}
