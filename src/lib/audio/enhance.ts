// Offline audio enhancement: spectral-gate noise reduction and voice isolation.
// Pure, dependency-free DSP that runs over plain Float32Array channels, so the
// export mixer, live preview and unit tests share the exact same signal path.

export type ClipAudioEnhance = {
	denoise: boolean;
	// 0-100; 0 disables the spectral gate
	denoiseStrength: number;
	isolateVoice: boolean;
};

export const DENOISE_STRENGTH_MIN = 0;
export const DENOISE_STRENGTH_MAX = 100;
export const DEFAULT_AUDIO_ENHANCE_DENOISE_STRENGTH = 60;
export const DEFAULT_CLIP_AUDIO_ENHANCE: ClipAudioEnhance = {
	denoise: false,
	denoiseStrength: DEFAULT_AUDIO_ENHANCE_DENOISE_STRENGTH,
	isolateVoice: false
};

export function clampDenoiseStrength(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return DEFAULT_AUDIO_ENHANCE_DENOISE_STRENGTH;
	}
	return Math.min(DENOISE_STRENGTH_MAX, Math.max(DENOISE_STRENGTH_MIN, Math.round(value)));
}

// rebuild the clip's enhance settings from untrusted project data
export function sanitizeClipAudioEnhance(value: unknown): ClipAudioEnhance | undefined {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
	const record = value as Record<string, unknown>;
	if (
		typeof record.denoise !== 'boolean' &&
		typeof record.isolateVoice !== 'boolean' &&
		typeof record.denoiseStrength !== 'number'
	) {
		return undefined;
	}
	return {
		denoise: record.denoise === true,
		denoiseStrength: clampDenoiseStrength(record.denoiseStrength),
		isolateVoice: record.isolateVoice === true
	};
}

export function isAudioEnhanceActive(enhance: ClipAudioEnhance | undefined | null): boolean {
	if (!enhance) return false;
	return (enhance.denoise && enhance.denoiseStrength > 0) || enhance.isolateVoice;
}

// ---------- radix-2 FFT ----------

type FftPlan = {
	size: number;
	bitReversed: Uint32Array;
	cos: Float64Array;
	sin: Float64Array;
};

const fftPlans = new Map<number, FftPlan>();

function getFftPlan(size: number): FftPlan {
	const cached = fftPlans.get(size);
	if (cached) return cached;
	const bitReversed = new Uint32Array(size);
	const bits = Math.round(Math.log2(size));
	for (let i = 0; i < size; i += 1) {
		let reversed = 0;
		for (let bit = 0; bit < bits; bit += 1) {
			if ((i & (1 << bit)) !== 0) reversed |= 1 << (bits - 1 - bit);
		}
		bitReversed[i] = reversed;
	}
	const cos = new Float64Array(size / 2);
	const sin = new Float64Array(size / 2);
	for (let k = 0; k < size / 2; k += 1) {
		const angle = (2 * Math.PI * k) / size;
		cos[k] = Math.cos(angle);
		sin[k] = Math.sin(angle);
	}
	const plan = { size, bitReversed, cos, sin };
	fftPlans.set(size, plan);
	return plan;
}

// in-place complex FFT; inverse is scaled by 1/size
function runFft(re: Float64Array, im: Float64Array, plan: FftPlan, inverse: boolean): void {
	const { size, bitReversed, cos, sin } = plan;
	for (let i = 0; i < size; i += 1) {
		const j = bitReversed[i];
		if (i < j) {
			const tr = re[i];
			re[i] = re[j];
			re[j] = tr;
			const ti = im[i];
			im[i] = im[j];
			im[j] = ti;
		}
	}
	const sign = inverse ? 1 : -1;
	for (let len = 2; len <= size; len <<= 1) {
		const half = len >> 1;
		const step = size / len;
		for (let start = 0; start < size; start += len) {
			for (let j = 0; j < half; j += 1) {
				const k = j * step;
				const wr = cos[k];
				const wi = sign * sin[k];
				const a = start + j;
				const b = a + half;
				const tr = re[b] * wr - im[b] * wi;
				const ti = re[b] * wi + im[b] * wr;
				re[b] = re[a] - tr;
				im[b] = im[a] - ti;
				re[a] += tr;
				im[a] += ti;
			}
		}
	}
	if (inverse) {
		const scale = 1 / size;
		for (let i = 0; i < size; i += 1) {
			re[i] *= scale;
			im[i] *= scale;
		}
	}
}

function createSqrtHannWindow(size: number): Float64Array {
	const window = new Float64Array(size);
	for (let i = 0; i < size; i += 1) {
		window[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
	}
	return window;
}

// ---------- noise reduction (spectral gate) ----------

function denoiseChannel(input: Float32Array, sampleRate: number, strength01: number): Float32Array {
	const length = input.length;
	if (length === 0) return new Float32Array(0);
	const size = sampleRate <= 16000 ? 512 : 1024;
	const hop = size / 4;
	const bins = size / 2 + 1;
	const window = createSqrtHannWindow(size);

	// pad so every input sample is covered by full overlapping frames
	const paddedLength = length + size * 2;
	const padded = new Float32Array(paddedLength);
	padded.set(input, size);
	const frameCount = Math.max(1, Math.floor((paddedLength - size) / hop) + 1);

	// pass 1: time-domain frame energy to pick the quietest frames
	const energies = new Float64Array(frameCount);
	for (let frame = 0; frame < frameCount; frame += 1) {
		const start = frame * hop;
		let sum = 0;
		for (let i = 0; i < size; i += 1) {
			const sample = padded[start + i];
			sum += sample * sample;
		}
		energies[frame] = sum;
	}

	// ignore digital-silence frames when a noise floor exists elsewhere
	const candidateFrames: number[] = [];
	for (let frame = 0; frame < frameCount; frame += 1) {
		if (energies[frame] > 1e-12) candidateFrames.push(frame);
	}
	const noiseFrames = candidateFrames.length > 0 ? candidateFrames : [];
	noiseFrames.sort((left, right) => energies[left] - energies[right]);
	const noiseCount = Math.max(1, Math.ceil(noiseFrames.length * 0.2));

	const re = new Float64Array(size);
	const im = new Float64Array(size);

	// pass 2: average magnitude spectrum of the quietest frames = noise profile
	const noiseProfile = new Float32Array(bins);
	let usedNoiseFrames = 0;
	for (let index = 0; index < noiseCount && index < noiseFrames.length; index += 1) {
		const start = noiseFrames[index] * hop;
		for (let i = 0; i < size; i += 1) {
			re[i] = padded[start + i] * window[i];
			im[i] = 0;
		}
		runFft(re, im, getFftPlan(size), false);
		for (let k = 0; k < bins; k += 1) {
			noiseProfile[k] += Math.hypot(re[k], im[k]);
		}
		usedNoiseFrames += 1;
	}
	if (usedNoiseFrames > 0) {
		for (let k = 0; k < bins; k += 1) noiseProfile[k] /= usedNoiseFrames;
		// light frequency smoothing keeps the profile from being too spiky
		const smoothed = new Float32Array(bins);
		for (let k = 0; k < bins; k += 1) {
			const left = noiseProfile[Math.max(0, k - 1)];
			const centre = noiseProfile[k];
			const right = noiseProfile[Math.min(bins - 1, k + 1)];
			smoothed[k] = 0.25 * left + 0.5 * centre + 0.25 * right;
		}
		noiseProfile.set(smoothed);
	}

	// stronger settings raise the oversubtraction factor and lower the floor
	const alpha = 0.5 + strength01 * 3.0;
	const minGain = 0.06 + (1 - strength01) * 0.1;

	// pass 3: spectral gate with frequency + time gain smoothing
	const output = new Float32Array(paddedLength);
	const normalization = new Float64Array(paddedLength);
	const rawGains = new Float32Array(bins);
	const gains = new Float32Array(bins);
	const previousGains = new Float32Array(bins);
	previousGains.fill(1);

	for (let frame = 0; frame < frameCount; frame += 1) {
		const start = frame * hop;
		for (let i = 0; i < size; i += 1) {
			re[i] = padded[start + i] * window[i];
			im[i] = 0;
		}
		runFft(re, im, getFftPlan(size), false);

		for (let k = 0; k < bins; k += 1) {
			const power = re[k] * re[k] + im[k] * im[k];
			if (power <= 1e-12 || noiseProfile[k] <= 1e-9) {
				rawGains[k] = 1;
				continue;
			}
			const noise = noiseProfile[k] * alpha;
			const wiener = power / (power + noise * noise);
			rawGains[k] = Math.min(1, Math.max(minGain, wiener));
		}

		for (let k = 0; k < bins; k += 1) {
			const left = rawGains[Math.max(0, k - 1)];
			const centre = rawGains[k];
			const right = rawGains[Math.min(bins - 1, k + 1)];
			const smoothed = 0.25 * left + 0.5 * centre + 0.25 * right;
			// 70% current frame, 30% previous frame to suppress musical noise
			const temporal = 0.7 * smoothed + 0.3 * previousGains[k];
			gains[k] = temporal;
			previousGains[k] = temporal;
		}

		for (let k = 0; k < bins; k += 1) {
			const gain = gains[k];
			re[k] *= gain;
			im[k] *= gain;
		}
		// rebuild the conjugate half from the gated positive frequencies
		for (let k = 1; k < size / 2; k += 1) {
			re[size - k] = re[k];
			im[size - k] = -im[k];
		}
		im[size / 2] = 0;
		im[0] = 0;

		runFft(re, im, getFftPlan(size), true);
		for (let i = 0; i < size; i += 1) {
			const value = re[i] * window[i];
			output[start + i] += value;
			normalization[start + i] += window[i] * window[i];
		}
	}

	const result = new Float32Array(length);
	for (let i = 0; i < length; i += 1) {
		const index = i + size;
		const norm = normalization[index];
		const value = norm > 1e-6 ? output[index] / norm : 0;
		result[i] = Number.isFinite(value) ? value : 0;
	}
	return result;
}

// ---------- voice isolation ----------

const HIGHPASS_HZ = 90;
const LOWPASS_HZ = 11000;
const SIDE_GAIN = 0.35;
const GATE_THRESHOLD_DB = -42;
const GATE_FLOOR = 0.2;
const COMP_THRESHOLD_DB = -14;
const COMP_RATIO = 2;
const COMP_KNEE_DB = 6;
const COMP_MAKEUP_DB = 2.5;

type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };
type FilterPair = { first: Biquad; second: Biquad };

function highpassBiquad(frequency: number, sampleRate: number): Biquad {
	const w0 = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
	const cos = Math.cos(w0);
	const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
	const a0 = 1 + alpha;
	return {
		b0: ((1 + cos) / 2) / a0,
		b1: -(1 + cos) / a0,
		b2: ((1 + cos) / 2) / a0,
		a1: (-2 * cos) / a0,
		a2: (1 - alpha) / a0
	};
}

function lowpassBiquad(frequency: number, sampleRate: number): Biquad {
	const w0 = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
	const cos = Math.cos(w0);
	const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
	const a0 = 1 + alpha;
	return {
		b0: ((1 - cos) / 2) / a0,
		b1: (1 - cos) / a0,
		b2: ((1 - cos) / 2) / a0,
		a1: (-2 * cos) / a0,
		a2: (1 - alpha) / a0
	};
}

function runBiquad(input: Float32Array, coeffs: Biquad): Float32Array {
	const output = new Float32Array(input.length);
	let z1 = 0;
	let z2 = 0;
	for (let i = 0; i < input.length; i += 1) {
		const sample = input[i];
		const value = coeffs.b0 * sample + z1;
		z1 = coeffs.b1 * sample - coeffs.a1 * value + z2;
		z2 = coeffs.b2 * sample - coeffs.a2 * value;
		output[i] = value;
	}
	return output;
}

// cascade two biquads per band for a steeper 4th-order roll-off
function filterChannel(
	input: Float32Array,
	highpass: FilterPair,
	lowpass: FilterPair
): Float32Array {
	const filtered = runBiquad(
		runBiquad(runBiquad(runBiquad(input, highpass.first), highpass.second), lowpass.first),
		lowpass.second
	);
	for (let i = 0; i < filtered.length; i += 1) {
		if (!Number.isFinite(filtered[i])) filtered[i] = 0;
	}
	return filtered;
}

function dbToLinear(db: number): number {
	return Math.pow(10, db / 20);
}

function applySoftGate(channels: Float32Array[], sampleRate: number): void {
	const length = channels[0]?.length ?? 0;
	if (length === 0) return;
	const threshold = dbToLinear(GATE_THRESHOLD_DB);
	const low = threshold * dbToLinear(-8);
	const high = threshold * dbToLinear(8);
	const attack = 1 - Math.exp(-1 / (0.005 * sampleRate));
	const release = 1 - Math.exp(-1 / (0.08 * sampleRate));
	const gainOpen = 1 - Math.exp(-1 / (0.004 * sampleRate));
	const gainClose = 1 - Math.exp(-1 / (0.14 * sampleRate));
	let envelope = 0;
	let gain = GATE_FLOOR;
	for (let i = 0; i < length; i += 1) {
		let peak = 0;
		for (const channel of channels) {
			const value = Math.abs(channel[i]);
			if (value > peak) peak = value;
		}
		const coeff = peak > envelope ? attack : release;
		envelope += (peak - envelope) * coeff;
		let target = GATE_FLOOR;
		if (envelope >= high) {
			target = 1;
		} else if (envelope > low) {
			const t = (Math.log(envelope) - Math.log(low)) / (Math.log(high) - Math.log(low));
			const smooth = t * t * (3 - 2 * t);
			target = GATE_FLOOR + (1 - GATE_FLOOR) * smooth;
		}
		const gainCoeff = target > gain ? gainOpen : gainClose;
		gain += (target - gain) * gainCoeff;
		for (const channel of channels) channel[i] *= gain;
	}
}

function applyCompressor(channels: Float32Array[], sampleRate: number): void {
	const length = channels[0]?.length ?? 0;
	if (length === 0) return;
	const threshold = dbToLinear(COMP_THRESHOLD_DB);
	const attack = 1 - Math.exp(-1 / (0.008 * sampleRate));
	const release = 1 - Math.exp(-1 / (0.12 * sampleRate));
	const makeup = dbToLinear(COMP_MAKEUP_DB);
	const halfKnee = COMP_KNEE_DB / 2;
	let envelope = 0;
	let gain = makeup;
	for (let i = 0; i < length; i += 1) {
		let peak = 0;
		for (const channel of channels) {
			const value = Math.abs(channel[i]);
			if (value > peak) peak = value;
		}
		const coeff = peak > envelope ? attack : release;
		envelope += (peak - envelope) * coeff;
		let targetGain = makeup;
		if (envelope > 1e-9) {
			const overDb = 20 * Math.log10(envelope / threshold);
			let compressedOverDb: number;
			if (overDb <= -halfKnee) {
				compressedOverDb = overDb;
			} else if (overDb >= halfKnee) {
				compressedOverDb = overDb / COMP_RATIO;
			} else {
				const kneeOffset = overDb + halfKnee;
				compressedOverDb =
					overDb + (1 / COMP_RATIO - 1) * (kneeOffset * kneeOffset) / (2 * COMP_KNEE_DB);
			}
			targetGain = dbToLinear(compressedOverDb - overDb + COMP_MAKEUP_DB);
		}
		const gainCoeff = targetGain < gain ? attack : release;
		gain += (targetGain - gain) * gainCoeff;
		const appliedGain = Number.isFinite(gain) ? gain : 1;
		for (const channel of channels) channel[i] *= appliedGain;
	}
}

function isolateChannels(channels: Float32Array[], sampleRate: number): Float32Array[] {
	if (channels.length === 0) return [];
	const highpass: FilterPair = {
		first: highpassBiquad(HIGHPASS_HZ, sampleRate),
		second: highpassBiquad(HIGHPASS_HZ, sampleRate)
	};
	const lowpass: FilterPair = {
		first: lowpassBiquad(LOWPASS_HZ, sampleRate),
		second: lowpassBiquad(LOWPASS_HZ, sampleRate)
	};
	let processed: Float32Array[];

	if (channels.length === 2) {
		const left = channels[0];
		const right = channels[1];
		const length = Math.min(left.length, right.length);
		const mid = new Float32Array(length);
		const side = new Float32Array(length);
		for (let i = 0; i < length; i += 1) {
			mid[i] = (left[i] + right[i]) * 0.5;
			side[i] = (left[i] - right[i]) * 0.5;
		}
		const midFiltered = filterChannel(mid, highpass, lowpass);
		const sideFiltered = filterChannel(side, highpass, lowpass);
		const outLeft = new Float32Array(length);
		const outRight = new Float32Array(length);
		for (let i = 0; i < length; i += 1) {
			const sideValue = sideFiltered[i] * SIDE_GAIN;
			outLeft[i] = midFiltered[i] + sideValue;
			outRight[i] = midFiltered[i] - sideValue;
		}
		processed = [outLeft, outRight];
		if (left.length !== right.length) {
			// keep the caller's channel lengths; pad/trim mirrors left/right
			processed = processed.map((channel, index) =>
				channel.length === channels[index].length
					? channel
					: resizeChannel(channel, channels[index].length)
			);
		}
	} else {
		processed = channels.map((channel) => filterChannel(channel, highpass, lowpass));
	}

	applySoftGate(processed, sampleRate);
	applyCompressor(processed, sampleRate);
	for (const channel of processed) {
		for (let i = 0; i < channel.length; i += 1) {
			if (!Number.isFinite(channel[i])) channel[i] = 0;
		}
	}
	return processed;
}

function resizeChannel(source: Float32Array, length: number): Float32Array {
	const target = new Float32Array(length);
	target.set(source.subarray(0, Math.min(source.length, length)));
	return target;
}

// ---------- public API ----------

export function denoise(
	input: Float32Array,
	sampleRate: number,
	strength: number
): Float32Array;
export function denoise(
	input: Float32Array[],
	sampleRate: number,
	strength: number
): Float32Array[];
export function denoise(
	input: Float32Array | Float32Array[],
	sampleRate: number,
	strength: number
): Float32Array | Float32Array[] {
	const channels = Array.isArray(input) ? input : [input];
	const raw = Number.isFinite(strength) ? strength : 0;
	const strength01 = raw > 1 ? Math.min(1, raw / 100) : Math.max(0, raw);
	const process = (channel: Float32Array) =>
		strength01 <= 0 ||
		!Number.isFinite(sampleRate) ||
		sampleRate <= 0 ||
		channel.length === 0
			? new Float32Array(channel)
			: denoiseChannel(channel, sampleRate, strength01);
	const output = channels.map(process);
	return Array.isArray(input) ? output : output[0];
}

export function isolateVoice(
	input: Float32Array,
	sampleRate: number
): Float32Array;
export function isolateVoice(
	input: Float32Array[],
	sampleRate: number
): Float32Array[];
export function isolateVoice(
	input: Float32Array | Float32Array[],
	sampleRate: number
): Float32Array | Float32Array[] {
	const channels = Array.isArray(input) ? input : [input];
	const copies = channels.map((channel) => new Float32Array(channel));
	if (!Number.isFinite(sampleRate) || sampleRate <= 0 || copies.length === 0) {
		return Array.isArray(input) ? copies : copies[0];
	}
	const maxLength = Math.max(0, ...copies.map((channel) => channel.length));
	if (maxLength === 0) return Array.isArray(input) ? copies : copies[0];
	const output = isolateChannels(copies, sampleRate);
	return Array.isArray(input) ? output : output[0];
}

// apply the clip's enabled enhancement chain to fresh channel copies
export function processAudioChannels(
	channels: Float32Array[],
	sampleRate: number,
	enhance: ClipAudioEnhance
): Float32Array[] {
	let result: Float32Array[] = channels.map((channel) => new Float32Array(channel));
	if (!Number.isFinite(sampleRate) || sampleRate <= 0) return result;
	if (enhance.denoise && enhance.denoiseStrength > 0) {
		result = denoise(result, sampleRate, enhance.denoiseStrength);
	}
	if (enhance.isolateVoice) {
		result = isolateVoice(result, sampleRate);
	}
	return result;
}
