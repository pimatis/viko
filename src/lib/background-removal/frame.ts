import type { MediaAsset } from '$lib/editor/sidebar';
import { BACKGROUND_MASK_MAX_WIDTH } from './options';

export type CapturedFrame = {
	data: Uint8ClampedArray;
	width: number;
	height: number;
};

const FRAME_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), FRAME_TIMEOUT_MS);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			}
		);
	});
}

function waitForImage(image: HTMLImageElement): Promise<void> {
	if (image.complete) {
		return image.naturalWidth > 0
			? Promise.resolve()
			: Promise.reject(new Error('Image could not be loaded'));
	}
	return withTimeout(
		new Promise<void>((resolve, reject) => {
			image.addEventListener('load', () => resolve(), { once: true });
			image.addEventListener('error', () => reject(new Error('Image could not be loaded')), {
				once: true
			});
		}),
		'Image could not be loaded'
	);
}

function waitForVideoData(video: HTMLVideoElement): Promise<void> {
	if (video.readyState >= 2) return Promise.resolve();
	return withTimeout(
		new Promise<void>((resolve, reject) => {
			video.addEventListener('loadeddata', () => resolve(), { once: true });
			video.addEventListener('error', () => reject(new Error('Video could not be loaded')), {
				once: true
			});
		}),
		'Video could not be loaded'
	);
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
	return withTimeout(
		new Promise<void>((resolve, reject) => {
			const onSeeked = () => {
				cleanup();
				resolve();
			};
			const onError = () => {
				cleanup();
				reject(new Error('Video could not be loaded'));
			};
			const cleanup = () => {
				video.removeEventListener('seeked', onSeeked);
				video.removeEventListener('error', onError);
			};
			video.addEventListener('seeked', onSeeked, { once: true });
			video.addEventListener('error', onError, { once: true });
			try {
				video.currentTime = time;
			} catch (error) {
				cleanup();
				reject(error instanceof Error ? error : new Error('Video seek failed'));
			}
		}),
		'Video frame could not be read'
	);
}

/** Grab the clip's source frame at the requested source time, scaled for the mask model. */
export async function captureMediaFrame(
	asset: MediaAsset,
	sourceTime: number
): Promise<CapturedFrame> {
	if (asset.kind !== 'video' && asset.kind !== 'image') {
		throw new Error('Background removal needs a video or image clip');
	}
	let source: CanvasImageSource;
	let sourceWidth = 0;
	let sourceHeight = 0;
	let video: HTMLVideoElement | null = null;

	try {
		if (asset.kind === 'image') {
			const image = new Image();
			image.decoding = 'async';
			image.src = asset.src;
			await waitForImage(image);
			source = image;
			sourceWidth = image.naturalWidth;
			sourceHeight = image.naturalHeight;
		} else {
			video = document.createElement('video');
			video.muted = true;
			video.playsInline = true;
			video.preload = 'auto';
			video.src = asset.src;
			await waitForVideoData(video);
			const duration = Number.isFinite(video.duration) ? video.duration : 0;
			const maxTime = duration > 0 ? Math.max(0, duration - 0.001) : Math.max(0, sourceTime);
			const target = Math.min(Math.max(0, sourceTime), maxTime);
			if (Math.abs(video.currentTime - target) > 0.001) {
				await seekVideo(video, target);
			}
			if (video.readyState < 2) await waitForVideoData(video);
			source = video;
			sourceWidth = video.videoWidth;
			sourceHeight = video.videoHeight;
		}

		if (sourceWidth <= 0 || sourceHeight <= 0) {
			throw new Error('The clip has no readable video frame');
		}
		const scale = Math.min(1, BACKGROUND_MASK_MAX_WIDTH / sourceWidth);
		const width = Math.max(1, Math.round(sourceWidth * scale));
		const height = Math.max(1, Math.round(sourceHeight * scale));
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('Canvas is unavailable');
		context.drawImage(source, 0, 0, width, height);
		const imageData = context.getImageData(0, 0, width, height);
		return { data: imageData.data, width, height };
	} finally {
		if (video) {
			video.pause();
			video.removeAttribute('src');
			video.load();
		}
	}
}
