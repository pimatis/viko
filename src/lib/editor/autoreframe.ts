import type { Clip } from './timeline';
import {
	DEFAULT_AUTO_REFRAME,
	MIN_REGION_MASK_SIZE,
	clampKeyframeValue,
	roundToFrame,
	type AutoReframeSettings,
	type ClipRegionMask,
	type Keyframe
} from './timeline';
import { clampFramingOffset } from './framing';

// auto reframe: sample the clip every half second, find where the subject is,
// smooth the resulting path and write framingX/framingY keyframes so the preview
// and the export share exactly the same crop window.

export type AutoReframeProgress = (progress: number) => void;

const SAMPLE_INTERVAL_SECONDS = 0.5;
const ANALYSIS_WIDTH = 64;
const ANALYSIS_HEIGHT = 36;
// ignore tiny frame differences so compressing video noise is not "motion"
const MOTION_FLOOR = 6;

type FaceDetectorLike = {
	detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>>;
};

type Sample = { time: number; x: number; y: number };

/**
 * Analysis needs random access to frames, so it uses a dedicated hidden video
 * element instead of the preview element. It never touches playback state.
 */
async function sampleSubjectPath(
	src: string,
	duration: number,
	onProgress?: AutoReframeProgress
): Promise<Sample[] | null> {
	const video = document.createElement('video');
	video.src = src;
	video.muted = true;
	video.playsInline = true;
	video.preload = 'auto';
	video.crossOrigin = 'anonymous';

	try {
		await waitForMetadata(video);
	} catch {
		return null;
	}

	const canvas = document.createElement('canvas');
	canvas.width = ANALYSIS_WIDTH;
	canvas.height = ANALYSIS_HEIGHT;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;

	const faceDetector = await createFaceDetector();
	let previousFrame: Uint8ClampedArray | null = null;
	const samples: Sample[] = [];

	const total = Math.max(1, Math.ceil(duration / SAMPLE_INTERVAL_SECONDS));
	const limit = Math.max(0.001, duration);
	// seek a hair before the target so the frame below is the requested one
	const seekTargets: number[] = [];
	for (let index = 0; index < total; index += 1) {
		const time = Math.min(limit, index * SAMPLE_INTERVAL_SECONDS + 0.001);
		if (seekTargets.length && time <= seekTargets[seekTargets.length - 1]) continue;
		seekTargets.push(time);
	}

	for (let index = 0; index < seekTargets.length; index += 1) {
		const time = seekTargets[index];
		try {
			await seekVideo(video, time);
		} catch {
			// a failed seek should not abort the whole analysis; reuse the last frame
			previousFrame = null;
		}
		ctx.clearRect(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
		try {
			ctx.drawImage(video, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
		} catch {
			// decode may still be pending; keep the centroid at the frame centre
		}
		const frame = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);

		let centre: { x: number; y: number } | null = null;

		// (a) real face detection when the browser exposes it
		if (faceDetector) {
			centre = await detectFaceCentre(faceDetector, canvas);
		}

		// (b) frame difference centroid
		if (!centre && previousFrame) {
			centre = getMotionCentre(previousFrame, frame.data);
		}

		// (c) no subject found: keep the frame centre
		samples.push({ time, x: centre?.x ?? 0.5, y: centre?.y ?? 0.5 });
		previousFrame = frame.data.slice(0);
		onProgress?.((index + 1) / seekTargets.length);
	}

	// let the UI paint the final progress value before the heavy keyframe work

	return samples;
}

/**
 * Auto reframe: turn the subject path into framing offsets and smooth them.
 */
export async function analyzeClipFraming(
	src: string,
	duration: number,
	mediaWidth: number,
	mediaHeight: number,
	canvasWidth: number,
	canvasHeight: number,
	strength: number,
	onProgress?: AutoReframeProgress
): Promise<Keyframe[]> {
	const samples = await sampleSubjectPath(src, duration, onProgress);
	if (!samples || samples.length === 0) return [];

	const mediaW = mediaWidth || canvasWidth;
	const mediaH = mediaHeight || canvasHeight;

	// the crop window can move by at most this much before the media edge shows.
	// cover-fit already crops, so the extra room is (mediaW/frameRatio - 1)
	const coverScale = Math.max(canvasWidth / mediaW, canvasHeight / mediaH);
	const scaledWidth = mediaW * coverScale;
	const scaledHeight = mediaH * coverScale;
	const slackX = (scaledWidth - canvasWidth) / 2;
	const slackY = (scaledHeight - canvasHeight) / 2;

	const strengthValue = clamp01(strength);

	// convert normalised subject positions into framing offsets, then smooth them
	const rawOffsets = samples.map((sample) => {
		// subject offset from the frame centre, normalised -0.5..0.5
		const offsetX = sample.x - 0.5;
		const offsetY = sample.y - 0.5;
		// pan the media the opposite way so the subject moves toward the centre;
		// scale by the available slack so the media edge never enters the frame
		const availableX = (slackX / canvasWidth) * 100;
		const availableY = (slackY / canvasHeight) * 100;
		const scaleX = Math.min(1, availableX / 50);
		const scaleY = Math.min(1, availableY / 50);
		return {
			time: sample.time,
			x: clampFramingOffset(-offsetX * 100 * scaleX * strengthValue),
			y: clampFramingOffset(-offsetY * 100 * scaleY * strengthValue)
		};
	});

	const smoothed = smoothPath(rawOffsets);
	const keyframes: Keyframe[] = [];
	for (const point of smoothed) {
		keyframes.push({
			id: `ar-x-${Math.round(point.time * 1000)}`,
			time: roundToFrame(point.time),
			property: 'framingX',
			value: clampKeyframeValue('framingX', point.x),
			easing: 'ease-in-out'
		});
		keyframes.push({
			id: `ar-y-${Math.round(point.time * 1000)}`,
			time: roundToFrame(point.time),
			property: 'framingY',
			value: clampKeyframeValue('framingY', point.y),
			easing: 'ease-in-out'
		});
	}
	onProgress?.(1);
	return keyframes;
}

/**
 * Mask follow: the tracked point is the mask centre, so the subject path is
 * converted into maskX/maskY keyframes that hold the mask top-left corner.
 * Smoothing, rate limiting and easing match auto reframe.
 */
export async function analyzeClipMaskFollow(
	src: string,
	duration: number,
	mask: ClipRegionMask,
	onProgress?: AutoReframeProgress
): Promise<Keyframe[]> {
	const samples = await sampleSubjectPath(src, duration, onProgress);
	if (!samples || samples.length === 0) return [];

	const width = Math.min(1, Math.max(MIN_REGION_MASK_SIZE, mask.w));
	const height = Math.min(1, Math.max(MIN_REGION_MASK_SIZE, mask.h));
	const maxX = 1 - width;
	const maxY = 1 - height;

	// the mask centre sits on the subject, so the corner trails by half a mask;
	// targets are kept inside the frame
	const targets = samples.map((sample) => ({
		time: sample.time,
		x: Math.min(maxX, Math.max(0, sample.x - width / 2)) * 100,
		y: Math.min(maxY, Math.max(0, sample.y - height / 2)) * 100
	}));

	const smoothed = smoothPath(targets);
	// never let one sample move the box further than the mask itself
	const step = Math.max(0.01, Math.min(1, width));
	const heightStep = Math.max(0.01, Math.min(1, height));
	let lastX = Math.min(maxX, Math.max(0, smoothed[0].x / 100));
	let lastY = Math.min(maxY, Math.max(0, smoothed[0].y / 100));

	const keyframes: Keyframe[] = [];
	for (const point of smoothed) {
		const nextX = point.x / 100;
		const nextY = point.y / 100;
		lastX = Math.min(maxX, Math.max(0, lastX + Math.max(-step, Math.min(step, nextX - lastX))));
		lastY = Math.min(
			maxY,
			Math.max(0, lastY + Math.max(-heightStep, Math.min(heightStep, nextY - lastY)))
		);
		const ms = Math.round(point.time * 1000);
		keyframes.push({
			id: `mask-x-${ms}`,
			time: roundToFrame(point.time),
			property: 'maskX',
			value: clampKeyframeValue('maskX', lastX),
			easing: 'ease-in-out'
		});
		keyframes.push({
			id: `mask-y-${ms}`,
			time: roundToFrame(point.time),
			property: 'maskY',
			value: clampKeyframeValue('maskY', lastY),
			easing: 'ease-in-out'
		});
	}
	onProgress?.(1);
	return keyframes;
}

function clamp01(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(1, Math.max(0, value));
}

function waitForMetadata(video: HTMLVideoElement): Promise<void> {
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
		const cleanup = () => {
			video.removeEventListener('loadedmetadata', done);
			video.removeEventListener('error', fail);
		};
		video.addEventListener('loadedmetadata', done);
		video.addEventListener('error', fail);
	});
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
	return new Promise((resolve, reject) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			cleanup();
			resolve();
		};
		const fail = () => {
			if (settled) return;
			settled = true;
			cleanup();
			reject(new Error('seek failed'));
		};
		const cleanup = () => {
			video.removeEventListener('seeked', finish);
			video.removeEventListener('error', fail);
			clearTimeout(timer);
		};
		// a stalled seek must not hang the analysis on broken media
		const timer = setTimeout(finish, 2500);
		video.addEventListener('seeked', finish);
		video.addEventListener('error', fail);
		try {
			video.currentTime = time;
		} catch {
			fail();
		}
	});
}

async function createFaceDetector(): Promise<FaceDetectorLike | null> {
	type FaceDetectorCtor = new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => FaceDetectorLike;
	const ctor = (globalThis as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
	if (!ctor) return null;
	try {
		// maxDetectedFaces keeps the per-sample cost low on long clips
		return new ctor({ fastMode: true, maxDetectedFaces: 3 });
	} catch {
		return null;
	}
}

async function detectFaceCentre(
	detector: FaceDetectorLike,
	source: CanvasImageSource
): Promise<{ x: number; y: number } | null> {
	try {
		const faces = await detector.detect(source);
		if (!faces.length) return null;
		let best = faces[0];
		let bestArea = best.boundingBox.width * best.boundingBox.height;
		for (const face of faces.slice(1)) {
			const area = face.boundingBox.width * face.boundingBox.height;
			if (area > bestArea) {
				bestArea = area;
				best = face;
			}
		}
		const box = best.boundingBox;
		return {
			x: clamp01((box.x + box.width / 2) / ANALYSIS_WIDTH),
			y: clamp01((box.y + box.height / 2) / ANALYSIS_HEIGHT)
		};
	} catch {
		return null;
	}
}

// weighted centroid of the pixels that changed between two low-res frames
function getMotionCentre(previous: Uint8ClampedArray, current: Uint8ClampedArray) {
	let sumX = 0;
	let sumY = 0;
	let weight = 0;
	for (let y = 0; y < ANALYSIS_HEIGHT; y += 1) {
		for (let x = 0; x < ANALYSIS_WIDTH; x += 1) {
			const index = (y * ANALYSIS_WIDTH + x) * 4;
			const delta =
				Math.abs(current[index] - previous[index]) +
				Math.abs(current[index + 1] - previous[index + 1]) +
				Math.abs(current[index + 2] - previous[index + 2]);
			if (delta <= MOTION_FLOOR) continue;
			const w = delta - MOTION_FLOOR;
			sumX += x * w;
			sumY += y * w;
			weight += w;
		}
	}
	if (weight <= 0) return null;
	return {
		x: clamp01(sumX / weight / (ANALYSIS_WIDTH - 1)),
		y: clamp01(sumY / weight / (ANALYSIS_HEIGHT - 1))
	};
}

// two-pass smoothing: a wide moving average removes jitter, then the path is
// rate-limited so the window never jumps faster than the subject plausibly moves
function smoothPath(points: { time: number; x: number; y: number }[]) {
	if (points.length <= 2) return points;
	const windowSize = 3;
	const averaged = points.map((point, index) => {
		let sumX = 0;
		let sumY = 0;
		let count = 0;
		for (
			let offset = -windowSize;
			offset <= windowSize;
			offset += 1
		) {
			const neighbour = points[index + offset];
			if (!neighbour) continue;
			sumX += neighbour.x;
			sumY += neighbour.y;
			count += 1;
		}
		return { time: point.time, x: sumX / count, y: sumY / count };
	});

	const maxStep = 4;
	let lastX = averaged[0].x;
	let lastY = averaged[0].y;
	return averaged.map((point) => {
		lastX += Math.max(-maxStep, Math.min(maxStep, point.x - lastX));
		lastY += Math.max(-maxStep, Math.min(maxStep, point.y - lastY));
		return { time: point.time, x: lastX, y: lastY };
	});
}

/** true when the clip can run auto reframe (needs a real video source) */
export function supportsAutoReframe(clip: Clip): boolean {
	return Boolean(clip.assetId) && !clip.textStyle && !clip.sticker && !clip.sequence;
}

export function getAutoReframeSettings(clip: Clip): AutoReframeSettings {
	return { ...DEFAULT_AUTO_REFRAME, ...(clip.autoReframe ?? {}) };
}

