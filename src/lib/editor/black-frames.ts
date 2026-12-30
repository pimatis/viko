// black frame detection for visual clips: sample frames on a small canvas,
// find runs whose average luminance stays below the threshold, merge the
// intervals and map their starts and ends onto the timeline for markers.
import type { Clip } from './timeline';
import { seekVideo, throwIfAborted, waitForMetadata } from './scenes';

export const BLACK_ANALYSIS_WIDTH = 64;
export const BLACK_ANALYSIS_HEIGHT = 36;
export const BLACK_SAMPLE_INTERVAL = 0.1;
export const DEFAULT_BLACK_THRESHOLD = 0.1;
export const MIN_BLACK_THRESHOLD = 0.01;
export const MAX_BLACK_THRESHOLD = 0.5;
export const DEFAULT_MIN_BLACK_DURATION = 0.25;
export const MIN_BLACK_DURATION = 0.1;
export const MAX_BLACK_DURATION = 5;
export const MAX_BLACK_SAMPLES = 600;

const FRAME_RATE_FALLBACK = 30;
const EPSILON = 1e-4;
const LUMA_RED = 0.2126;
const LUMA_GREEN = 0.7152;
const LUMA_BLUE = 0.0722;

export type BlackFrameSample = {
	/** source media time in seconds */
	time: number;
	/** average frame luminance in 0..1 */
	luminance: number;
};

export type BlackRange = {
	start: number;
	end: number;
};

export type BlackSampleRun = {
	startIndex: number;
	endIndex: number;
};

export type BlackRangeDetectionOptions = {
	threshold?: number;
	minDuration?: number;
	/** source window bounds used to close runs touching either edge */
	windowStart?: number;
	windowEnd?: number;
	sampleInterval?: number;
};

export type BlackFrameAnalysisOptions = {
	/** inclusive source time where the clip starts reading */
	sourceStart: number;
	/** exclusive source time where the clip stops reading */
	sourceEnd: number;
	threshold: number;
	minDuration: number;
	sampleInterval?: number;
	signal?: AbortSignal;
	onProgress?: (progress: number) => void;
};

export function clampBlackThreshold(threshold: number): number {
	const value = Number.isFinite(threshold) ? threshold : DEFAULT_BLACK_THRESHOLD;
	return Math.min(MAX_BLACK_THRESHOLD, Math.max(MIN_BLACK_THRESHOLD, value));
}

export function clampMinBlackDuration(duration: number): number {
	const value = Number.isFinite(duration) ? duration : DEFAULT_MIN_BLACK_DURATION;
	return Math.min(MAX_BLACK_DURATION, Math.max(MIN_BLACK_DURATION, value));
}

// average Rec.709 luminance of RGBA pixel data, normalised to 0..1 so the
// threshold has the same meaning on every source resolution
export function frameLuminance(data: ArrayLike<number>, width: number, height: number): number {
	const safeWidth = Math.max(0, Math.floor(width));
	const safeHeight = Math.max(0, Math.floor(height));
	const pixelCount = Math.max(0, Math.min(safeWidth * safeHeight, Math.floor(data.length / 4)));
	if (pixelCount === 0) return 0;
	let sum = 0;
	for (let index = 0; index < pixelCount; index += 1) {
		const offset = index * 4;
		sum +=
			LUMA_RED * (data[offset] ?? 0) +
			LUMA_GREEN * (data[offset + 1] ?? 0) +
			LUMA_BLUE * (data[offset + 2] ?? 0);
	}
	return sum / (pixelCount * 255);
}

// a frame counts as black when its average luminance is at or below the limit
export function isBlackLuminance(luminance: number, threshold: number): boolean {
	if (!Number.isFinite(luminance)) return false;
	return luminance <= clampBlackThreshold(threshold);
}

// consecutive black samples form one run of indices
export function detectBlackRuns(
	samples: readonly BlackFrameSample[],
	threshold: number
): BlackSampleRun[] {
	const runs: BlackSampleRun[] = [];
	let startIndex = -1;
	for (let index = 0; index < samples.length; index += 1) {
		const black = isBlackLuminance(samples[index].luminance, threshold);
		if (black && startIndex < 0) startIndex = index;
		if (!black && startIndex >= 0) {
			runs.push({ startIndex, endIndex: index - 1 });
			startIndex = -1;
		}
	}
	if (startIndex >= 0) runs.push({ startIndex, endIndex: samples.length - 1 });
	return runs;
}

// sort and merge overlapping, touching or nearby ranges without mutating input
export function mergeBlackRanges(ranges: readonly BlackRange[], gapTolerance = 0): BlackRange[] {
	const tolerance = Number.isFinite(gapTolerance) ? Math.max(0, gapTolerance) : 0;
	const clean = ranges
		.filter((range) => Number.isFinite(range.start) && Number.isFinite(range.end))
		.map((range) => ({
			start: Math.min(range.start, range.end),
			end: Math.max(range.start, range.end)
		}))
		.sort((left, right) => left.start - right.start || left.end - right.end);
	const merged: BlackRange[] = [];
	for (const range of clean) {
		const previous = merged.at(-1);
		if (previous && range.start <= previous.end + tolerance) {
			previous.end = Math.max(previous.end, range.end);
		} else {
			merged.push({ ...range });
		}
	}
	return merged;
}

export function filterBlackRanges(
	ranges: readonly BlackRange[],
	minDuration: number
): BlackRange[] {
	const minimum = Number.isFinite(minDuration) ? Math.max(0, minDuration) : 0;
	return ranges.filter((range) => range.end - range.start >= minimum - 1e-6);
}

// turn luminance samples into merged ranges close enough for a preview; the
// async scan refines each boundary to frame precision afterwards
export function detectBlackRanges(
	samples: readonly BlackFrameSample[],
	options: BlackRangeDetectionOptions = {}
): BlackRange[] {
	if (samples.length === 0) return [];
	const ordered = [...samples].sort((left, right) => left.time - right.time);
	const threshold = options.threshold ?? DEFAULT_BLACK_THRESHOLD;
	const minDuration = options.minDuration ?? DEFAULT_MIN_BLACK_DURATION;
	const windowStart = Number.isFinite(options.windowStart)
		? (options.windowStart as number)
		: ordered[0].time;
	let step = Number.isFinite(options.sampleInterval)
		? Math.max(0.001, options.sampleInterval as number)
		: inferSampleStep(ordered);
	const windowEnd = Number.isFinite(options.windowEnd)
		? (options.windowEnd as number)
		: ordered[ordered.length - 1].time + step;
	const runs = detectBlackRuns(ordered, threshold);
	const raw: BlackRange[] = [];
	for (const run of runs) {
		const start =
			run.startIndex === 0
				? windowStart
				: (ordered[run.startIndex - 1].time + ordered[run.startIndex].time) / 2;
		const end =
			run.endIndex === ordered.length - 1
				? windowEnd
				: (ordered[run.endIndex].time + ordered[run.endIndex + 1].time) / 2;
		const clampedStart = Math.max(windowStart, Math.min(windowEnd, start));
		const clampedEnd = Math.max(windowStart, Math.min(windowEnd, end));
		if (clampedEnd - clampedStart > EPSILON) raw.push({ start: clampedStart, end: clampedEnd });
	}
	return filterBlackRanges(mergeBlackRanges(raw, 0), minDuration);
}

function inferSampleStep(samples: readonly BlackFrameSample[]): number {
	let total = 0;
	let count = 0;
	for (let index = 1; index < samples.length; index += 1) {
		const delta = samples[index].time - samples[index - 1].time;
		if (delta > 0) {
			total += delta;
			count += 1;
		}
	}
	return count > 0 ? total / count : BLACK_SAMPLE_INTERVAL;
}

// map source-time black ranges onto absolute timeline time, accounting for
// speed changes and reverse playback through the supplied source-time mapper
export function mapSourceBlackRanges(
	sourceRanges: readonly BlackRange[],
	clip: Pick<Clip, 'startTime' | 'duration'>,
	toSourceTime: (clipTime: number) => number,
	options: { frameRate?: number } = {}
): BlackRange[] {
	if (sourceRanges.length === 0 || !(clip.duration > 0)) return [];
	const frameRate =
		Number.isFinite(options.frameRate) && (options.frameRate ?? 0) > 0
			? (options.frameRate as number)
			: FRAME_RATE_FALLBACK;
	const roundToFrame = (time: number) => Math.round(Math.max(0, time) * frameRate) / frameRate;
	const startSource = toSourceTime(0);
	const endSource = toSourceTime(clip.duration);
	if (!Number.isFinite(startSource) || !Number.isFinite(endSource)) return [];
	if (Math.abs(endSource - startSource) <= EPSILON) return [];
	const sourceMin = Math.min(startSource, endSource);
	const sourceMax = Math.max(startSource, endSource);
	const increasing = endSource >= startSource;

	const sourceToClipTime = (target: number): number => {
		if (increasing) {
			if (target <= startSource) return 0;
			if (target >= endSource) return clip.duration;
		} else {
			if (target >= startSource) return 0;
			if (target <= endSource) return clip.duration;
		}
		let low = 0;
		let high = clip.duration;
		for (let iteration = 0; iteration < 28; iteration += 1) {
			const middle = (low + high) / 2;
			const sourceTime = toSourceTime(middle);
			if (increasing ? sourceTime < target : sourceTime > target) {
				low = middle;
			} else {
				high = middle;
			}
		}
		return (low + high) / 2;
	};

	const clipStart = roundToFrame(clip.startTime);
	const clipEnd = roundToFrame(clip.startTime + clip.duration);
	const mapped: BlackRange[] = [];
	for (const range of sourceRanges) {
		if (!Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
		const start = Math.max(sourceMin, Math.min(sourceMax, Math.min(range.start, range.end)));
		const end = Math.max(sourceMin, Math.min(sourceMax, Math.max(range.start, range.end)));
		if (end - start <= EPSILON) continue;
		const first = sourceToClipTime(start);
		const second = sourceToClipTime(end);
		const clipFrom = Math.max(0, Math.min(clip.duration, Math.min(first, second)));
		const clipTo = Math.max(0, Math.min(clip.duration, Math.max(first, second)));
		if (clipTo - clipFrom <= EPSILON) continue;
		const timelineStart = Math.max(
			clipStart,
			Math.min(clipEnd, roundToFrame(clip.startTime + clipFrom))
		);
		const timelineEnd = Math.max(
			clipStart,
			Math.min(clipEnd, roundToFrame(clip.startTime + clipTo))
		);
		if (timelineEnd - timelineStart <= 1e-6) continue;
		mapped.push({ start: timelineStart, end: timelineEnd });
	}
	mapped.sort((left, right) => left.start - right.start || left.end - right.end);
	return mergeBlackRanges(mapped, 0);
}

// unique frame-aligned timeline times for markers at each range boundary
export function blackRangeMarkerTimes(
	ranges: readonly BlackRange[],
	frameRate = FRAME_RATE_FALLBACK
): number[] {
	const fps = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FRAME_RATE_FALLBACK;
	const times: number[] = [];
	for (const range of ranges) {
		if (!Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
		times.push(
			Math.max(0, Math.round(range.start * fps) / fps),
			Math.max(0, Math.round(range.end * fps) / fps)
		);
	}
	times.sort((left, right) => left - right);
	const unique: number[] = [];
	for (const time of times) {
		const previous = unique.at(-1);
		if (previous === undefined || Math.abs(time - previous) > 1e-6) unique.push(time);
	}
	return unique;
}

// decode frames in the clip's source window on a 64x36 canvas, refine black
// boundaries to frame precision and drop ranges shorter than the minimum
export async function analyzeClipBlackFrames(
	src: string,
	options: BlackFrameAnalysisOptions
): Promise<BlackRange[]> {
	throwIfAborted(options.signal);
	const threshold = clampBlackThreshold(options.threshold);
	const minDuration = clampMinBlackDuration(options.minDuration);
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
		if (span <= EPSILON) return [];

		const requestedInterval = Math.max(0.01, options.sampleInterval ?? BLACK_SAMPLE_INTERVAL);
		const interval = Math.max(requestedInterval, span / MAX_BLACK_SAMPLES);
		const times: number[] = [];
		for (let offset = 0; offset < span - EPSILON; offset += interval) {
			times.push(start + offset);
			if (times.length >= MAX_BLACK_SAMPLES) break;
		}
		if (times.length === 0) times.push(start);

		const canvas = document.createElement('canvas');
		canvas.width = BLACK_ANALYSIS_WIDTH;
		canvas.height = BLACK_ANALYSIS_HEIGHT;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('black frame analysis canvas unavailable');
		const lastSeekTime = Math.max(0, end - 0.0005);

		const readLuminance = async (time: number): Promise<number> => {
			const seekTarget = Math.min(lastSeekTime, time + 0.0005);
			await seekVideo(video, seekTarget, options.signal);
			throwIfAborted(options.signal);
			context.clearRect(0, 0, BLACK_ANALYSIS_WIDTH, BLACK_ANALYSIS_HEIGHT);
			context.drawImage(video, 0, 0, BLACK_ANALYSIS_WIDTH, BLACK_ANALYSIS_HEIGHT);
			const frame = context.getImageData(0, 0, BLACK_ANALYSIS_WIDTH, BLACK_ANALYSIS_HEIGHT);
			return frameLuminance(frame.data, BLACK_ANALYSIS_WIDTH, BLACK_ANALYSIS_HEIGHT);
		};

		const samples: BlackFrameSample[] = [];
		for (const [index, time] of times.entries()) {
			throwIfAborted(options.signal);
			samples.push({ time, luminance: await readLuminance(time) });
			options.onProgress?.((index + 1) / times.length);
		}
		throwIfAborted(options.signal);

		const runs = detectBlackRuns(samples, threshold);
		if (runs.length === 0) return [];
		const rawRanges: BlackRange[] = [];
		for (const run of runs) {
			let rangeStart: number;
			if (run.startIndex === 0) {
				rangeStart = start;
			} else {
				// the last light sample is outside the black stretch and the first
				// black sample is inside it, so binary search finds the frame edge
				let low = samples[run.startIndex - 1].time;
				let high = samples[run.startIndex].time;
				for (let iteration = 0; iteration < 8 && high - low > 0.002; iteration += 1) {
					throwIfAborted(options.signal);
					const middle = (low + high) / 2;
					const luminance = await readLuminance(middle);
					if (isBlackLuminance(luminance, threshold)) high = middle;
					else low = middle;
				}
				rangeStart = high;
			}
			let rangeEnd: number;
			if (run.endIndex === samples.length - 1) {
				rangeEnd = end;
			} else {
				let low = samples[run.endIndex].time;
				let high = samples[run.endIndex + 1].time;
				for (let iteration = 0; iteration < 8 && high - low > 0.002; iteration += 1) {
					throwIfAborted(options.signal);
					const middle = (low + high) / 2;
					const luminance = await readLuminance(middle);
					if (isBlackLuminance(luminance, threshold)) low = middle;
					else high = middle;
				}
				rangeEnd = high;
			}
			if (rangeEnd - rangeStart > EPSILON) {
				rawRanges.push({
					start: Math.max(start, rangeStart),
					end: Math.min(end, rangeEnd)
				});
			}
		}
		return filterBlackRanges(mergeBlackRanges(rawRanges, 0), minDuration);
	} finally {
		video.removeAttribute('src');
		video.load();
	}
}
