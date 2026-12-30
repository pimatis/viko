// scene change detection for video clips: sample frames on a small canvas,
// compare cumulative colour histograms and luminance, then map source-time
// cuts back onto the clip's timeline window
import type { Clip } from './timeline';

export const SCENE_ANALYSIS_WIDTH = 64;
export const SCENE_ANALYSIS_HEIGHT = 36;
export const SCENE_SAMPLE_INTERVAL = 0.1;
export const DEFAULT_SCENE_THRESHOLD = 0.32;
export const MIN_SCENE_THRESHOLD = 0.15;
export const MAX_SCENE_THRESHOLD = 0.7;
export const MIN_SCENE_SEGMENT_DURATION = 0.25;
export const MAX_SCENE_SAMPLES = 600;

const HISTOGRAM_BINS = 16;
const HISTOGRAM_WEIGHT = 0.7;
const LUMINANCE_WEIGHT = 0.3;
const FRAME_RATE_FALLBACK = 30;

export type SceneSignature = {
	/** average luminance in 0..1 */
	luminance: number;
	/** 16 normalised bins for each of R, G and B, concatenated */
	histogram: number[];
};

export type SceneSample = {
	/** source media time in seconds */
	time: number;
	signature: SceneSignature;
};

export type SceneSourceCut = {
	/** source media time of the first frame of the new scene */
	time: number;
	score: number;
};

export type SceneTimelineCut = {
	/** absolute timeline time, aligned to a frame boundary */
	time: number;
	score: number;
};

export type SceneAnalysisOptions = {
	/** inclusive source time where the clip starts reading */
	sourceStart: number;
	/** exclusive source time where the clip stops reading */
	sourceEnd: number;
	threshold: number;
	sampleInterval?: number;
	signal?: AbortSignal;
	onProgress?: (progress: number) => void;
};

// build a compact colour signature from canvas pixel data; pure so the
// detector can be exercised without a browser canvas
export function createSceneSignature(
	data: Uint8ClampedArray,
	width: number,
	height: number
): SceneSignature {
	const pixelCount = Math.max(1, Math.min(width * height, Math.floor(data.length / 4)));
	const histogram = new Array<number>(HISTOGRAM_BINS * 3).fill(0);
	let luminanceSum = 0;
	for (let index = 0; index < pixelCount; index += 1) {
		const offset = index * 4;
		const red = data[offset] ?? 0;
		const green = data[offset + 1] ?? 0;
		const blue = data[offset + 2] ?? 0;
		histogram[red >> 4] += 1;
		histogram[HISTOGRAM_BINS + (green >> 4)] += 1;
		histogram[HISTOGRAM_BINS * 2 + (blue >> 4)] += 1;
		luminanceSum += 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	}
	for (let index = 0; index < histogram.length; index += 1) {
		histogram[index] /= pixelCount;
	}
	return {
		luminance: luminanceSum / (pixelCount * 255),
		histogram
	};
}

// compare two frame signatures: cumulative histograms ignore single-bin noise
// from slow brightness ramps, and luminance catches fades between similar hues
export function sceneChangeScore(previous: SceneSignature, current: SceneSignature): number {
	let histogramDistance = 0;
	for (let channel = 0; channel < 3; channel += 1) {
		let cumulativePrevious = 0;
		let cumulativeCurrent = 0;
		let channelDifference = 0;
		const channelOffset = channel * HISTOGRAM_BINS;
		for (let bin = 0; bin < HISTOGRAM_BINS; bin += 1) {
			cumulativePrevious += previous.histogram[channelOffset + bin] ?? 0;
			cumulativeCurrent += current.histogram[channelOffset + bin] ?? 0;
			channelDifference += Math.abs(cumulativePrevious - cumulativeCurrent);
		}
		histogramDistance += Math.min(1, channelDifference / (HISTOGRAM_BINS - 1));
	}
	histogramDistance /= 3;
	const luminanceDistance = Math.min(1, Math.abs(previous.luminance - current.luminance));
	const score = HISTOGRAM_WEIGHT * histogramDistance + LUMINANCE_WEIGHT * luminanceDistance;
	return Math.min(1, Math.max(0, score));
}

// find scene boundaries in a series of sampled frames; consecutive candidates
// are treated as one transition so a crossfade yields a single cut
export function detectSceneCuts(samples: SceneSample[], threshold: number): SceneSourceCut[] {
	const limit = Number.isFinite(threshold)
		? Math.max(0, Math.min(1, threshold))
		: DEFAULT_SCENE_THRESHOLD;
	const cuts: SceneSourceCut[] = [];
	if (samples.length < 2) return cuts;
	let bestIndex = -1;
	let bestScore = -1;
	const flushRun = () => {
		if (bestIndex >= 0) {
			cuts.push({ time: samples[bestIndex].time, score: bestScore });
		}
		bestIndex = -1;
		bestScore = -1;
	};
	for (let index = 1; index < samples.length; index += 1) {
		const score = sceneChangeScore(samples[index - 1].signature, samples[index].signature);
		if (score >= limit && score > 0) {
			if (score > bestScore) {
				bestScore = score;
				bestIndex = index;
			}
		} else {
			flushRun();
		}
	}
	flushRun();
	return cuts;
}

// map source-time cuts into absolute timeline time for one clip; accounts for
// speed ramps and reverse playback through the supplied source-time mapper
export function mapSourceSceneCuts(
	sourceCuts: SceneSourceCut[],
	clip: Pick<Clip, 'startTime' | 'duration'>,
	toSourceTime: (clipTime: number) => number,
	options: { frameRate: number; minSegmentDuration?: number }
): SceneTimelineCut[] {
	if (sourceCuts.length === 0 || clip.duration <= 0) return [];
	const frameRate = options.frameRate > 0 ? options.frameRate : FRAME_RATE_FALLBACK;
	const minSegmentDuration = Math.max(0, options.minSegmentDuration ?? MIN_SCENE_SEGMENT_DURATION);
	const roundToFrame = (time: number) => Math.round(Math.max(0, time) * frameRate) / frameRate;
	const startSource = toSourceTime(0);
	const endSource = toSourceTime(clip.duration);
	const sourceSpan = Math.abs(endSource - startSource);
	if (sourceSpan <= 1e-4) return [];
	const increasing = endSource >= startSource;
	const mapped: SceneTimelineCut[] = [];

	for (const cut of sourceCuts) {
		if (!Number.isFinite(cut.time)) continue;
		const insideWindow = increasing
			? cut.time > startSource + 1e-4 && cut.time < endSource - 1e-4
			: cut.time < startSource - 1e-4 && cut.time > endSource + 1e-4;
		if (!insideWindow) continue;
		let low = 0;
		let high = clip.duration;
		for (let iteration = 0; iteration < 28; iteration += 1) {
			const middle = (low + high) / 2;
			const sourceTime = toSourceTime(middle);
			if (increasing ? sourceTime < cut.time : sourceTime > cut.time) {
				low = middle;
			} else {
				high = middle;
			}
		}
		const clipTime = (low + high) / 2;
		mapped.push({
			time: roundToFrame(clip.startTime + clipTime),
			score: cut.score
		});
	}

	mapped.sort((left, right) => left.time - right.time);
	const clipStart = roundToFrame(clip.startTime);
	const clipEnd = roundToFrame(clip.startTime + clip.duration);
	const unique: SceneTimelineCut[] = [];
	for (const cut of mapped) {
		if (cut.time <= clipStart + 1e-6 || cut.time >= clipEnd - 1e-6) continue;
		const previous = unique.at(-1);
		if (previous && Math.abs(previous.time - cut.time) < 1e-6) {
			if (cut.score > previous.score) previous.score = cut.score;
		} else {
			unique.push({ ...cut });
		}
	}

	// drop cuts that would leave a segment shorter than the minimum, merging
	// that piece into its neighbour instead
	const result: SceneTimelineCut[] = [];
	let lastBoundary = clipStart;
	for (const cut of unique) {
		if (cut.time - lastBoundary < minSegmentDuration - 1e-6) continue;
		if (clipEnd - cut.time < minSegmentDuration - 1e-6) continue;
		result.push(cut);
		lastBoundary = cut.time;
	}
	return result;
}

function createAbortError(): Error {
	const error = new Error('scene analysis aborted');
	error.name = 'AbortError';
	return error;
}

export function throwIfAborted(signal?: AbortSignal) {
	if (signal?.aborted) throw createAbortError();
}

export function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
	if (video.readyState >= 1) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const abort = () => {
			cleanup();
			reject(createAbortError());
		};
		const done = () => {
			cleanup();
			resolve();
		};
		const fail = () => {
			cleanup();
			reject(new Error('video metadata failed'));
		};
		const cleanup = () => {
			video.removeEventListener('loadedmetadata', done);
			video.removeEventListener('error', fail);
			signal?.removeEventListener('abort', abort);
		};
		video.addEventListener('loadedmetadata', done);
		video.addEventListener('error', fail);
		signal?.addEventListener('abort', abort, { once: true });
	});
}

export function seekVideo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
	if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 1e-6) {
		return Promise.resolve();
	}
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			cleanup();
			resolve();
		};
		const fail = (error: Error) => {
			if (settled) return;
			settled = true;
			cleanup();
			reject(error);
		};
		const cleanup = () => {
			video.removeEventListener('seeked', finish);
			video.removeEventListener('error', onError);
			signal?.removeEventListener('abort', onAbort);
			clearTimeout(timer);
		};
		const onError = () => fail(new Error('video seek failed'));
		const onAbort = () => fail(createAbortError());
		const timer = setTimeout(() => fail(new Error('video seek timed out')), 2500);
		video.addEventListener('seeked', finish);
		video.addEventListener('error', onError);
		signal?.addEventListener('abort', onAbort, { once: true });
		try {
			video.currentTime = time;
		} catch {
			fail(new Error('video seek failed'));
		}
	});
}

// decode frames in the clip's source window on a 64x36 canvas; progress is
// reported per sample and an abort signal stops a long scan promptly
export async function analyzeClipScenes(
	src: string,
	options: SceneAnalysisOptions
): Promise<SceneSourceCut[]> {
	throwIfAborted(options.signal);
	const video = document.createElement('video');
	video.src = src;
	video.muted = true;
	video.playsInline = true;
	video.preload = 'auto';
	video.crossOrigin = 'anonymous';

	try {
		await waitForMetadata(video, options.signal);
		throwIfAborted(options.signal);
		const metadataDuration =
			Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
		const start = Math.max(0, Math.min(options.sourceStart, options.sourceEnd));
		const end = Math.min(Math.max(options.sourceStart, options.sourceEnd), metadataDuration);
		const span = end - start;
		if (span <= 1e-4) return [];

		const requestedInterval = Math.max(0.01, options.sampleInterval ?? SCENE_SAMPLE_INTERVAL);
		const interval = Math.max(requestedInterval, span / MAX_SCENE_SAMPLES);
		const times: number[] = [];
		for (let offset = 0; offset < span - 1e-4; offset += interval) {
			times.push(start + offset);
			if (times.length >= MAX_SCENE_SAMPLES) break;
		}
		if (times.length < 2) return [];

		const canvas = document.createElement('canvas');
		canvas.width = SCENE_ANALYSIS_WIDTH;
		canvas.height = SCENE_ANALYSIS_HEIGHT;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('scene analysis canvas unavailable');

		const samples: SceneSample[] = [];
		const lastSeekTime = Math.max(0, end - 0.0005);
		for (const [index, time] of times.entries()) {
			throwIfAborted(options.signal);
			// seek a hair past the timestamp so the decoded frame belongs to the
			// sample at or after this time rather than the previous one
			const seekTarget = Math.min(lastSeekTime, time + 0.0005);
			await seekVideo(video, seekTarget, options.signal);
			throwIfAborted(options.signal);
			context.clearRect(0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
			context.drawImage(video, 0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
			const frame = context.getImageData(0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
			samples.push({
				time,
				signature: createSceneSignature(frame.data, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT)
			});
			options.onProgress?.((index + 1) / times.length);
		}
		throwIfAborted(options.signal);
		const cuts = detectSceneCuts(samples, options.threshold);
		const threshold = Number.isFinite(options.threshold)
			? Math.max(0, Math.min(1, options.threshold))
			: DEFAULT_SCENE_THRESHOLD;
		const refined: SceneSourceCut[] = [];
		for (const cut of cuts) {
			throwIfAborted(options.signal);
			const cutIndex = samples.findIndex((sample) => sample.time === cut.time);
			const previousSample = cutIndex > 0 ? samples[cutIndex - 1] : null;
			if (!previousSample) {
				refined.push(cut);
				continue;
			}
			// seek samples land a hair after a timestamp, so refine the boundary
			// between the last old sample and the first new sample to frame precision
			let low = previousSample.time;
			let high = cut.time;
			for (let iteration = 0; iteration < 8 && high - low > 0.002; iteration += 1) {
				const middle = (low + high) / 2;
				const seekTarget = Math.min(lastSeekTime, middle + 0.0005);
				await seekVideo(video, seekTarget, options.signal);
				throwIfAborted(options.signal);
				context.clearRect(0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
				context.drawImage(video, 0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
				const frame = context.getImageData(0, 0, SCENE_ANALYSIS_WIDTH, SCENE_ANALYSIS_HEIGHT);
				const signature = createSceneSignature(
					frame.data,
					SCENE_ANALYSIS_WIDTH,
					SCENE_ANALYSIS_HEIGHT
				);
				if (sceneChangeScore(previousSample.signature, signature) >= threshold) {
					high = middle;
				} else {
					low = middle;
				}
			}
			refined.push({ time: high, score: cut.score });
		}
		return refined;
	} finally {
		video.removeAttribute('src');
		video.load();
	}
}
