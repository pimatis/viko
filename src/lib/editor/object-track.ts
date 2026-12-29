import type { Keyframe } from './timeline';

// motion tracking for layers: estimate the dominant translation between
// consecutive grayscale frames, smooth the path and turn it into x/y position
// keyframes. The pure tracking core is unit tested; the video sampler only
// touches the DOM when it is called in the browser.

export type GrayFrame = {
	width: number;
	height: number;
	/** row-major grayscale pixels, 0-255 */
	data: ArrayLike<number>;
};

export type MotionTrackOptions = {
	/** search radius in pixels on each side */
	searchRadius?: number;
	/** smallest frame difference that counts as changed */
	diffThreshold?: number;
	/** minimum number of changed pixels required for a match */
	minMotionPixels?: number;
	/** highest accepted mean absolute error for a template match */
	maxMatchError?: number;
	/** largest step allowed per sample, in percent of the frame dimension */
	maxStepPercent?: number;
	/** largest change of velocity between samples, in percent */
	maxAccelPercent?: number;
	/** moving-average window applied to the step vectors */
	smoothingWindow?: number;
};

export type TrackSample = {
	index: number;
	/** cumulative offset from the first frame, percent of frame width */
	x: number;
	/** cumulative offset from the first frame, percent of frame height */
	y: number;
};

export type MotionTrackResult = {
	samples: TrackSample[];
	/** largest absolute offset reached on either axis, percent */
	motion: number;
	hasMotion: boolean;
};

export type MotionPathSample = {
	time: number;
	x: number;
	y: number;
};

export type PositionKeyframeOptions = {
	clipDuration: number;
	baseX: number;
	baseY: number;
	/** scales the tracked offset; 1 is 100% */
	strength?: number;
	frameRate?: number;
	idPrefix?: string;
};

const DEFAULT_SEARCH_RADIUS = 8;
const DEFAULT_DIFF_THRESHOLD = 8;
const DEFAULT_MIN_MOTION_PIXELS = 6;
const DEFAULT_MAX_MATCH_ERROR = 12;
const DEFAULT_MAX_STEP_PERCENT = 8;
const DEFAULT_MAX_ACCEL_PERCENT = 5;
const DEFAULT_SMOOTHING_WINDOW = 3;
const MAX_MATCH_POINTS = 512;
const MOTION_EPSILON_PERCENT = 0.15;
const MAX_STRENGTH = 1.5;

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function clampAbs(value: number, limit: number): number {
	return clamp(value, -limit, limit);
}

function median(values: number[]): number {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) return sorted[middle];
	return (sorted[middle - 1] + sorted[middle]) / 2;
}

function medianFilterSteps(steps: { x: number; y: number }[]): { x: number; y: number }[] {
	if (steps.length < 3) return steps;
	return steps.map((step, index) => ({
		x: median([
			steps[Math.max(0, index - 1)].x,
			step.x,
			steps[Math.min(steps.length - 1, index + 1)].x
		]),
		y: median([
			steps[Math.max(0, index - 1)].y,
			step.y,
			steps[Math.min(steps.length - 1, index + 1)].y
		])
	}));
}

function averageSteps(
	steps: { x: number; y: number }[],
	windowSize: number
): { x: number; y: number }[] {
	const radius = Math.max(0, Math.floor(windowSize / 2));
	if (radius === 0 || steps.length <= 1) return steps;
	return steps.map((step, index) => {
		let sumX = 0;
		let sumY = 0;
		let count = 0;
		for (let offset = -radius; offset <= radius; offset += 1) {
			const neighbour = steps[index + offset];
			if (!neighbour) continue;
			sumX += neighbour.x;
			sumY += neighbour.y;
			count += 1;
		}
		return { x: sumX / count, y: sumY / count };
	});
}

function createOffsets(radius: number): { x: number; y: number; distance: number }[] {
	const offsets: { x: number; y: number; distance: number }[] = [];
	for (let y = -radius; y <= radius; y += 1) {
		for (let x = -radius; x <= radius; x += 1) {
			offsets.push({ x, y, distance: x * x + y * y });
		}
	}
	// closest offsets first so equal-cost matches prefer the smallest motion
	offsets.sort(
		(left, right) => left.distance - right.distance || left.y - right.y || left.x - right.x
	);
	return offsets;
}

type MotionPixel = { x: number; y: number; value: number; weight: number };

// matches the pixels that changed between two frames against the next frame.
// covering only changed pixels keeps static background out of the estimate,
// while the masked SAD finds the shift that explains the motion best.
function estimateStep(
	previous: GrayFrame,
	current: GrayFrame,
	options: MotionTrackOptions
): { x: number; y: number } {
	const width = previous.width;
	const height = previous.height;
	if (current.width !== width || current.height !== height) return { x: 0, y: 0 };

	const diffThreshold = options.diffThreshold ?? DEFAULT_DIFF_THRESHOLD;
	const minMotionPixels = options.minMotionPixels ?? DEFAULT_MIN_MOTION_PIXELS;
	const maxMatchError = options.maxMatchError ?? DEFAULT_MAX_MATCH_ERROR;
	const searchRadius = Math.max(
		1,
		Math.min(32, Math.floor(options.searchRadius ?? DEFAULT_SEARCH_RADIUS))
	);

	const changed: MotionPixel[] = [];
	const pixelCount = width * height;
	for (let index = 0; index < pixelCount; index += 1) {
		const before = Number(previous.data[index] ?? 0);
		const after = Number(current.data[index] ?? 0);
		const difference = Math.abs(after - before);
		if (difference <= diffThreshold) continue;
		changed.push({
			x: index % width,
			y: Math.floor(index / width),
			value: before,
			weight: difference - diffThreshold
		});
	}
	if (changed.length < minMotionPixels) return { x: 0, y: 0 };

	let pixels = changed;
	if (changed.length > MAX_MATCH_POINTS) {
		const stride = changed.length / MAX_MATCH_POINTS;
		pixels = [];
		for (let index = 0; index < MAX_MATCH_POINTS; index += 1) {
			pixels.push(changed[Math.floor(index * stride)]);
		}
	}

	let totalWeight = 0;
	for (const pixel of pixels) totalWeight += pixel.weight;
	if (totalWeight <= 0) return { x: 0, y: 0 };

	const costAt = (shiftX: number, shiftY: number): number => {
		let cost = 0;
		let matchedWeight = 0;
		for (const pixel of pixels) {
			const targetX = pixel.x + shiftX;
			const targetY = pixel.y + shiftY;
			if (targetX < 0 || targetX >= width || targetY < 0 || targetY >= height) continue;
			const value = Number(current.data[targetY * width + targetX] ?? 0);
			cost += Math.abs(pixel.value - value) * pixel.weight;
			matchedWeight += pixel.weight;
		}
		// a shift that pushes most of the motion out of frame is not a match
		if (matchedWeight < totalWeight * 0.5) return Number.POSITIVE_INFINITY;
		return cost / matchedWeight;
	};

	const zeroCost = costAt(0, 0);
	if (!Number.isFinite(zeroCost) || zeroCost <= 0) return { x: 0, y: 0 };

	let bestCost = Number.POSITIVE_INFINITY;
	let bestX = 0;
	let bestY = 0;
	for (const offset of createOffsets(searchRadius)) {
		const cost = costAt(offset.x, offset.y);
		if (cost + 1e-9 < bestCost) {
			bestCost = cost;
			bestX = offset.x;
			bestY = offset.y;
		}
	}

	if (!Number.isFinite(bestCost) || bestCost > maxMatchError) return { x: 0, y: 0 };
	// noise and static detail barely improve on the zero shift; a real motion
	// match has to explain the changed pixels clearly better
	if (bestCost > zeroCost * 0.5) return { x: 0, y: 0 };
	if (bestX === 0 && bestY === 0) return { x: 0, y: 0 };

	return {
		x: (bestX / width) * 100,
		y: (bestY / height) * 100
	};
}

/**
 * Tracks the dominant translation across a sequence of grayscale frames.
 * The result is a cumulative path in percent of the frame width and height,
 * smoothed with a moving average and capped by per-step and acceleration
 * limits so noise spikes cannot throw the path off course.
 */
export function trackMotion(
	frames: GrayFrame[],
	options: MotionTrackOptions = {}
): MotionTrackResult {
	if (!Array.isArray(frames) || frames.length === 0) {
		return { samples: [], motion: 0, hasMotion: false };
	}
	if (frames.length === 1) {
		return { samples: [{ index: 0, x: 0, y: 0 }], motion: 0, hasMotion: false };
	}

	const maxStepPercent = options.maxStepPercent ?? DEFAULT_MAX_STEP_PERCENT;
	const maxAccelPercent = options.maxAccelPercent ?? DEFAULT_MAX_ACCEL_PERCENT;
	const smoothingWindow = Math.max(
		1,
		Math.floor(options.smoothingWindow ?? DEFAULT_SMOOTHING_WINDOW)
	);

	const rawSteps: { x: number; y: number }[] = [];
	for (let index = 1; index < frames.length; index += 1) {
		const previous = frames[index - 1];
		const current = frames[index];
		if (!previous || !current) {
			rawSteps.push({ x: 0, y: 0 });
			continue;
		}
		const step = estimateStep(previous, current, options);
		rawSteps.push({
			x: clampAbs(step.x, maxStepPercent),
			y: clampAbs(step.y, maxStepPercent)
		});
	}

	const despiked = medianFilterSteps(rawSteps);
	const averaged = averageSteps(despiked, smoothingWindow);

	const samples: TrackSample[] = [{ index: 0, x: 0, y: 0 }];
	let previousStepX = 0;
	let previousStepY = 0;
	let totalX = 0;
	let totalY = 0;
	let maxAbs = 0;
	for (let index = 0; index < averaged.length; index += 1) {
		const step = averaged[index];
		const boundedX =
			previousStepX + clamp(step.x - previousStepX, -maxAccelPercent, maxAccelPercent);
		const boundedY =
			previousStepY + clamp(step.y - previousStepY, -maxAccelPercent, maxAccelPercent);
		previousStepX = boundedX;
		previousStepY = boundedY;
		totalX += boundedX;
		totalY += boundedY;
		maxAbs = Math.max(maxAbs, Math.abs(totalX), Math.abs(totalY));
		samples.push({ index: index + 1, x: totalX, y: totalY });
	}

	return {
		samples,
		motion: maxAbs,
		hasMotion: maxAbs >= MOTION_EPSILON_PERCENT
	};
}

function sampleValueAt(samples: MotionPathSample[], time: number): { x: number; y: number } {
	if (samples.length === 0) return { x: 0, y: 0 };
	const first = samples[0];
	if (time <= first.time) return { x: first.x, y: first.y };
	const last = samples[samples.length - 1];
	if (time >= last.time) return { x: last.x, y: last.y };
	for (let index = 1; index < samples.length; index += 1) {
		const next = samples[index];
		if (time > next.time) continue;
		const previous = samples[index - 1];
		const span = next.time - previous.time;
		const progress = span > 0 ? (time - previous.time) / span : 0;
		return {
			x: previous.x + (next.x - previous.x) * progress,
			y: previous.y + (next.y - previous.y) * progress
		};
	}
	return { x: last.x, y: last.y };
}

/**
 * Converts the tracked path into x/y position keyframes for a target clip.
 * Keyframe times stay aligned with the start of the reference clip: the path
 * starts at time 0 and is cut at the target duration, or held at the last
 * value when the target is longer than the reference motion.
 */
export function buildPositionKeyframes(
	path: MotionPathSample[],
	options: PositionKeyframeOptions
): Keyframe[] {
	const duration = options.clipDuration;
	if (!Array.isArray(path) || path.length === 0 || !Number.isFinite(duration) || duration <= 0) {
		return [];
	}
	const frameRate = options.frameRate && options.frameRate > 0 ? options.frameRate : 30;
	const strength = clamp(
		Number.isFinite(options.strength ?? 1) ? (options.strength ?? 1) : 1,
		0,
		MAX_STRENGTH
	);
	const baseX = Number.isFinite(options.baseX) ? options.baseX : 50;
	const baseY = Number.isFinite(options.baseY) ? options.baseY : 50;
	const idPrefix = options.idPrefix ?? 'object-track';

	const sorted = path
		.filter(
			(sample) =>
				Number.isFinite(sample.time) && Number.isFinite(sample.x) && Number.isFinite(sample.y)
		)
		.sort((left, right) => left.time - right.time);
	if (sorted.length === 0) return [];

	const roundTime = (time: number) => Math.round(clamp(time, 0, duration) * frameRate) / frameRate;
	const times = new Set<number>([0, roundTime(duration)]);
	for (const sample of sorted) {
		if (sample.time <= 0 || sample.time >= duration) continue;
		times.add(roundTime(sample.time));
	}
	const orderedTimes = [...times].sort((left, right) => left - right);

	// static scenes collapse to two keyframes so the timeline stays clean
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const sample of sorted) {
		minX = Math.min(minX, sample.x);
		maxX = Math.max(maxX, sample.x);
		minY = Math.min(minY, sample.y);
		maxY = Math.max(maxY, sample.y);
	}
	const isStatic = maxX - minX <= MOTION_EPSILON_PERCENT && maxY - minY <= MOTION_EPSILON_PERCENT;
	const keyframeTimes = isStatic ? [0, roundTime(duration)] : orderedTimes;

	const keyframes: Keyframe[] = [];
	for (const time of keyframeTimes) {
		const offset = isStatic ? { x: 0, y: 0 } : sampleValueAt(sorted, time);
		const x = clamp(baseX + offset.x * strength, -50, 150);
		const y = clamp(baseY + offset.y * strength, -50, 150);
		const ms = Math.round(time * 1000);
		keyframes.push({
			id: `${idPrefix}-x-${ms}`,
			time,
			property: 'x',
			value: x,
			easing: 'linear'
		});
		keyframes.push({
			id: `${idPrefix}-y-${ms}`,
			time,
			property: 'y',
			value: y,
			easing: 'linear'
		});
	}
	return keyframes;
}

export type VideoMotionOptions = {
	/** source time where sampling starts, in seconds */
	startTime?: number;
	/** length of the source window to sample, in seconds */
	duration: number;
	reversed?: boolean;
	/** samples per second of clip time */
	sampleRate?: number;
	analysisWidth?: number;
	signal?: AbortSignal;
	onProgress?: (progress: number) => void;
};

type VideoSample = { time: number; frame: GrayFrame };

function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
	if (video.readyState >= 1) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const done = () => {
			cleanup();
			resolve();
		};
		const fail = () => {
			cleanup();
			reject(new Error('video metadata failed'));
		};
		const aborted = () => {
			cleanup();
			reject(new DOMException('Aborted', 'AbortError'));
		};
		const cleanup = () => {
			video.removeEventListener('loadedmetadata', done);
			video.removeEventListener('error', fail);
			signal?.removeEventListener('abort', aborted);
		};
		if (signal?.aborted) {
			aborted();
			return;
		}
		video.addEventListener('loadedmetadata', done);
		video.addEventListener('error', fail);
		signal?.addEventListener('abort', aborted);
	});
}

function seekVideo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = (error?: Error) => {
			if (settled) return;
			settled = true;
			cleanup();
			if (error) reject(error);
			else resolve();
		};
		const aborted = () => finish(new DOMException('Aborted', 'AbortError'));
		const cleanup = () => {
			video.removeEventListener('seeked', onSeeked);
			video.removeEventListener('error', onError);
			signal?.removeEventListener('abort', aborted);
			clearTimeout(timer);
		};
		const onSeeked = () => finish();
		const onError = () => finish(new Error('seek failed'));
		// a stalled seek must not hang tracking on broken media
		const timer = setTimeout(() => finish(), 2500);
		if (signal?.aborted) {
			aborted();
			return;
		}
		signal?.addEventListener('abort', aborted);
		video.addEventListener('seeked', onSeeked);
		video.addEventListener('error', onError);
		try {
			video.currentTime = time;
		} catch {
			finish(new Error('seek failed'));
		}
	});
}

// seeked can fire before the new frame is presented; wait for the frame
// callback (or a short fallback) so drawImage does not read the previous frame
function waitForVideoFrame(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			video.removeEventListener('abort', finish);
			signal?.removeEventListener('abort', finish);
			clearTimeout(timer);
			if (typeof video.cancelVideoFrameCallback === 'function' && callbackId !== null) {
				video.cancelVideoFrameCallback(callbackId);
			}
			resolve();
		};
		const timer = setTimeout(finish, 150);
		signal?.addEventListener('abort', finish);
		let callbackId: number | null = null;
		if (typeof video.requestVideoFrameCallback === 'function') {
			callbackId = video.requestVideoFrameCallback(() => finish());
		}
	});
}

function frameToGrayscale(
	context: CanvasRenderingContext2D,
	width: number,
	height: number
): GrayFrame {
	const image = context.getImageData(0, 0, width, height);
	const data = new Uint8Array(width * height);
	for (let index = 0; index < data.length; index += 1) {
		const offset = index * 4;
		const red = image.data[offset] ?? 0;
		const green = image.data[offset + 1] ?? 0;
		const blue = image.data[offset + 2] ?? 0;
		data[index] = Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
	}
	return { width, height, data };
}

/**
 * Samples a reference video into small grayscale frames and tracks the
 * dominant motion across them. Returns null when the media cannot be read or
 * the work is cancelled through the signal.
 */
export async function analyzeVideoMotion(
	src: string,
	options: VideoMotionOptions
): Promise<MotionPathSample[] | null> {
	if (!src || !Number.isFinite(options.duration) || options.duration <= 0) return null;
	if (typeof document === 'undefined') return null;
	const signal = options.signal;
	if (signal?.aborted) return null;

	const video = document.createElement('video');
	video.src = src;
	video.muted = true;
	video.playsInline = true;
	video.preload = 'auto';
	video.crossOrigin = 'anonymous';
	try {
		await waitForMetadata(video, signal);
	} catch {
		return null;
	}

	const mediaDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
	const startTime = clamp(
		options.startTime ?? 0,
		0,
		Math.max(0, mediaDuration || (options.startTime ?? 0))
	);
	const available = mediaDuration > 0 ? Math.max(0, mediaDuration - startTime) : options.duration;
	const windowDuration = Math.min(options.duration, available > 0 ? available : options.duration);
	if (windowDuration <= 0) return null;

	const analysisWidth = clamp(Math.round(options.analysisWidth ?? 160), 32, 192);
	const aspect =
		video.videoWidth > 0 && video.videoHeight > 0 ? video.videoHeight / video.videoWidth : 9 / 16;
	const analysisHeight = clamp(Math.round(analysisWidth * aspect), 16, 160);

	const canvas = document.createElement('canvas');
	canvas.width = analysisWidth;
	canvas.height = analysisHeight;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return null;

	const sampleRate = clamp(options.sampleRate ?? 8, 1, 30);
	const frameCount = Math.max(2, Math.ceil(windowDuration * sampleRate) + 1);
	const samples: VideoSample[] = [];
	let lastFrame: GrayFrame | null = null;

	for (let index = 0; index < frameCount; index += 1) {
		if (signal?.aborted) return null;
		const relativeTime = (index / (frameCount - 1)) * windowDuration;
		const sourceTime = options.reversed
			? startTime + windowDuration - relativeTime
			: startTime + relativeTime;
		const seekTarget = clamp(sourceTime, 0, Math.max(0, (mediaDuration || sourceTime) - 0.001));
		try {
			await seekVideo(video, seekTarget, signal);
			await waitForVideoFrame(video, signal);
		} catch {
			if (signal?.aborted) return null;
			// keep the previous frame for a failed seek, or skip until one decodes
			if (lastFrame) samples.push({ time: relativeTime, frame: lastFrame });
			options.onProgress?.((index + 1) / frameCount);
			continue;
		}
		if (signal?.aborted) return null;
		context.clearRect(0, 0, analysisWidth, analysisHeight);
		try {
			context.drawImage(video, 0, 0, analysisWidth, analysisHeight);
			const frame = frameToGrayscale(context, analysisWidth, analysisHeight);
			lastFrame = frame;
			samples.push({ time: relativeTime, frame });
		} catch {
			if (lastFrame) samples.push({ time: relativeTime, frame: lastFrame });
		}
		options.onProgress?.((index + 1) / frameCount);
	}

	if (signal?.aborted) return null;
	if (samples.length < 2) return [];

	const result = trackMotion(
		samples.map((sample) => sample.frame),
		{ maxStepPercent: 10, maxAccelPercent: 6 }
	);
	const path = result.samples.map((sample) => ({
		time:
			samples[sample.index]?.time ?? sample.index * (windowDuration / Math.max(1, frameCount - 1)),
		x: sample.x,
		y: sample.y
	}));
	options.onProgress?.(1);
	return path;
}
