import * as i18n from '$lib/i18n/index.svelte';
import type { FFmpeg } from '@ffmpeg/ffmpeg';

// load ffmpeg-core from CDN to avoid bundling the 31 MB wasm.
// the esm build is required under Vite: the umd core exports no default when
// imported from @ffmpeg/ffmpeg's module worker, which made every export fail
// with "failed to import ffmpeg-core.js".
const FFMPEG_CORE_VERSION = '0.12.10';
const FFMPEG_CDN_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`;

type FFmpegLoadConfig = { coreURL: string; wasmURL: string };
let loadConfigPromise: Promise<FFmpegLoadConfig> | null = null;

// download the core files into same-origin blob URLs so the module worker can
// import the core without cross-origin/COEP complaints
function getFfmpegLoadConfig(): Promise<FFmpegLoadConfig> {
	if (loadConfigPromise) return loadConfigPromise;
	// the fallback encoder downloads ffmpeg-core from a CDN
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		return Promise.reject(
			new Error(i18n.t('theFallbackEncoderNeedsAConnectionReconnectAndTryAgain'))
		);
	}
	loadConfigPromise = (async () => {
		const { toBlobURL } = await import('@ffmpeg/util');
		const [coreURL, wasmURL] = await Promise.all([
			toBlobURL(`${FFMPEG_CDN_BASE}/ffmpeg-core.js`, 'text/javascript'),
			toBlobURL(`${FFMPEG_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm')
		]);
		return { coreURL, wasmURL };
	})();
	// a failed download must not poison the cache for the next attempt
	loadConfigPromise.catch(() => (loadConfigPromise = null));
	return loadConfigPromise;
}
import type { Track, Clip } from '$lib/editor/timeline';
import {
	FRAME_RATE,
	getClipChromaKeyState,
	getClipSourceTime,
	getClipVisualState,
	orderTracksForRender
} from '$lib/editor/timeline';
import { isTrackVisuallyHidden } from '$lib/editor/track-visibility';
import { getCaptionPositionY } from '$lib/editor/captions';
import {
	getCaptionOffsetDelta,
	resolveCaptionPaletteOffsets
} from '$lib/editor/caption-palettes';
import {
	buildKaraokeWords,
	getActiveKaraokeIndex,
	getKaraokeTextStyle,
	type KaraokeCaptionStyle
} from '$lib/editor/karaoke';
import type { MediaAsset } from '$lib/editor/sidebar';
import { getClipFraming, type ClipFraming } from '$lib/editor/framing';
import {
	BLUR_FILL_DARKEN_ALPHA,
	getBlurFillBlurRadius,
	getBlurFillCoverRect,
	type BlurFillSettings
} from '$lib/editor/blur-fill';
import {
	resolveCanvasBackgroundColor,
	type CanvasBackgroundSettings
} from '$lib/editor/canvas-background';
import { getShapeGeometry, type ShapeStyle } from '$lib/editor/shapes';
import { drawStickerGlyph } from '$lib/editor/stickers';
import { drawFramedMedia } from '$lib/editor/framed-layer';
import { drawStyledClipContent, isClipVisualStyleActive } from '$lib/editor/clip-style';
import { applyChromaKey, isChromaKeyActive } from '$lib/chroma';
import {
	isBackgroundRemovalActive,
	loadBackgroundMask,
	type AlphaMask
} from '$lib/background-removal';
import { applyColorGrade, isNeutralGrade, type ColorGrade, type LUTPreset } from '$lib/grading';
import {
	getClipPairTransitionProgress,
	getClipTransitionVisualState,
	getEffectVisualState,
	type ClipTransitionVisualState,
	type TransitionRole
} from '$lib/effects';
import {
	collectAudioClips,
	decodeAudioAssets,
	encodeAudioBufferToWav,
	mixAudioOffline,
	type LoudnessNormalizationOptions,
	type PeakLimiterOptions
} from './audio';

import {
	drawTimecodeOverlay,
	normalizeTimecodeBurnInSettings,
	type TimecodeBurnInSettings
} from './timecode';
import { parseStartTimecodeFrames } from '$lib/editor/start-timecode';

export { measureTimelineLoudness } from './audio';
export type { LoudnessNormalizationOptions, MixAudioOptions, PeakLimiterOptions } from './audio';

export type ExportQuality = {
	id: string;
	label: string;
	width: number;
	height: number;
	bitrate: string;
};

export const EXPORT_QUALITIES: ExportQuality[] = [
	{ id: '360p', label: '360p', width: 640, height: 360, bitrate: '800k' },
	{ id: '480p', label: '480p', width: 854, height: 480, bitrate: '1500k' },
	{ id: '720p', label: '720p', width: 1280, height: 720, bitrate: '3000k' },
	{ id: '1080p', label: '1080p', width: 1920, height: 1080, bitrate: '6000k' },
	{ id: '4k', label: '4K', width: 3840, height: 2160, bitrate: '15000k' }
];

export const DEFAULT_EXPORT_QUALITY = EXPORT_QUALITIES[2];

export type ExportFrameFit = 'fit' | 'fill';

export type ExportPreset = {
	id: string;
	label: string;
	shortLabel: string;
	/** existing project aspect-ratio preset id */
	aspectRatio: '16:9' | '9:16' | '1:1' | '4:5';
	/** existing export quality id */
	qualityId: string;
	width: number;
	height: number;
	/** fit letterboxes the media, fill crops it to the preset frame */
	frameFit: ExportFrameFit;
	bitrate: string;
};

// a platform preset carries its own resolution, frame fit and bitrate, so the
// chosen preset alone decides how the exported file is scaled and encoded
export const EXPORT_PRESETS: ExportPreset[] = [
	{
		id: 'youtube-1080p',
		label: 'YouTube 1080p',
		shortLabel: 'YouTube 1080p',
		aspectRatio: '16:9',
		qualityId: '1080p',
		width: 1920,
		height: 1080,
		frameFit: 'fit',
		bitrate: '8000k'
	},
	{
		id: 'youtube-4k',
		label: 'YouTube 4K',
		shortLabel: 'YouTube 4K',
		aspectRatio: '16:9',
		qualityId: '4k',
		width: 3840,
		height: 2160,
		frameFit: 'fit',
		bitrate: '40000k'
	},
	{
		id: 'tiktok-1080x1920',
		label: 'TikTok / Reels / Shorts',
		shortLabel: 'TikTok 9:16',
		aspectRatio: '9:16',
		qualityId: '1080p',
		width: 1080,
		height: 1920,
		frameFit: 'fill',
		bitrate: '8000k'
	},
	{
		id: 'instagram-square',
		label: 'Instagram square 1:1',
		shortLabel: 'Instagram 1:1',
		aspectRatio: '1:1',
		qualityId: '1080p',
		width: 1080,
		height: 1080,
		frameFit: 'fill',
		bitrate: '6000k'
	},
	{
		id: 'x-720p',
		label: 'X (Twitter) 720p',
		shortLabel: 'X 720p',
		aspectRatio: '16:9',
		qualityId: '720p',
		width: 1280,
		height: 720,
		frameFit: 'fit',
		bitrate: '5000k'
	}
];

/** true for the unchecked "Custom" card in the preset picker */
export const CUSTOM_EXPORT_PRESET_ID = 'custom';

export function getExportPreset(id: string | null | undefined): ExportPreset | undefined {
	if (!id) return undefined;
	return EXPORT_PRESETS.find((preset) => preset.id === id);
}

export type ExportResolution = { width: number; height: number };

function roundToEven(value: number): number {
	return Math.max(2, Math.round(value / 2) * 2);
}

// ffmpeg.readFile can return a string; BlobPart under TS6 requires an ArrayBuffer-backed view
function toBlobPart(data: Uint8Array | string): BlobPart {
	return typeof data === 'string' ? data : new Uint8Array(data);
}

export function getExportResolution(
	ratio: { width: number; height: number },
	quality: ExportQuality
): ExportResolution {
	const safeWidth = Number.isFinite(ratio.width) && ratio.width > 0 ? ratio.width : 16;
	const safeHeight = Number.isFinite(ratio.height) && ratio.height > 0 ? ratio.height : 9;
	const shortEdge = roundToEven(quality.height);
	if (safeWidth >= safeHeight) {
		return { width: roundToEven((shortEdge * safeWidth) / safeHeight), height: shortEdge };
	}
	return { width: shortEdge, height: roundToEven((shortEdge * safeHeight) / safeWidth) };
}

export type ExportProgress = {
	phase: 'preparing' | 'mixing-audio' | 'rendering' | 'encoding' | 'done' | 'error';
	frame: number;
	totalFrames: number;
	message: string;
};

type ExportOptions = {
	tracks: Track[];
	mediaAssets: MediaAsset[];
	quality: ExportQuality;
	duration: number;
	startTime?: number;
	endTime?: number;
	/** draw subtitle clips into the video; defaults to true */
	burnInCaptions?: boolean;
	/** karaoke highlight style for burned-in captions; null draws plain captions */
	karaoke?: KaraokeCaptionStyle | null;
	/** draw the frame timecode over the exported video; disabled by default */
	timecode?: TimecodeBurnInSettings | null;
	/** project start timecode HH:MM:SS:FF; defaults to zero */
	startTimecode?: string | null;
	/** blurred background fill behind fit-mode clips; disabled by default */
	blurFill?: BlurFillSettings | null;
	/** flat canvas background colour; defaults to black */
	canvasBackground?: CanvasBackgroundSettings | null;
	/** user master fader applied to the exported audio mix */
	masterVolume?: number;
	/** optional integrated loudness normalization target for the audio mix */
	loudnessNormalization?: LoudnessNormalizationOptions | null;
	/** optional master true-peak limiter for the audio mix */
	peakLimiter?: PeakLimiterOptions | null;
	/** aborts the export cleanly when the user cancels */
	signal?: AbortSignal;
	onProgress?: (progress: ExportProgress) => void;
};

type LoadedClip = {
	clip: Clip;
	clipId: string;
	isAdjustment: boolean;
	/** set on caption clips when the project exports karaoke subtitles */
	karaoke?: KaraokeCaptionStyle | null;
	/** vertical palette stack/offset delta in percentage points, for caption clips */
	captionOffset?: number;
	startTime: number;
	duration: number;
	sourceStart: number;
	textStyle?: {
		fontFamily: string;
		fontSize: number;
		fontWeight: number;
		color: string;
		backgroundColor: string;
		textAlign: string;
		textTransform: string;
		outlineColor?: string;
		outlineWidth?: number;
		italic?: boolean;
		opacity?: number;
		lineHeight?: number;
		letterSpacing?: number;
		backgroundEnabled?: boolean;
		backgroundPadding?: number;
		backgroundRadius?: number;
		shadowEnabled?: boolean;
		shadowColor?: string;
		shadowBlur?: number;
		shadowOffsetX?: number;
		shadowOffsetY?: number;
	};
	shapeStyle?: ShapeStyle;
	name: string;
	sticker?: string;
	stickerColor?: string;
	speed?: number;
	element: HTMLVideoElement | HTMLImageElement | null;
	ready: boolean;
	gradedCanvas?: HTMLCanvasElement | null;
	gradedTime?: number;
	backgroundMask?: AlphaMask | null;
};

type RenderTransition = {
	role: TransitionRole;
	state: ClipTransitionVisualState;
};

// FRAME_RATE is a live project setting (24/25/30/50/60), so every derived
// value must be read at call time instead of frozen at module load
const SEEK_TIMEOUT_MS = 3000;
const MICROSECONDS_PER_SECOND = 1_000_000;
const progressUpdateIntervalFrames = () => Math.max(1, Math.round(FRAME_RATE));
const frameDurationUs = () => Math.round(MICROSECONDS_PER_SECOND / FRAME_RATE);
const chunkFrameCount = () => FRAME_RATE * 5;
const AUDIO_CHUNK_SAMPLES = 16384;
const AUDIO_BITRATE = 192_000;

function throwIfAborted(signal?: AbortSignal) {
	if (signal?.aborted) throw new DOMException(i18n.t('exportCancelled'), 'AbortError');
}

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;

async function getFFmpeg(): Promise<FFmpeg> {
	if (ffmpegInstance) return ffmpegInstance;
	if (ffmpegLoading) return ffmpegLoading;

	ffmpegLoading = (async () => {
		const { FFmpeg } = await import('@ffmpeg/ffmpeg');
		// the multithreaded core needs SharedArrayBuffer and hangs inside its
		// pthread workers under Vite, so always use the single-threaded esm core
		const ffmpeg = new FFmpeg();
		try {
			await ffmpeg.load(await getFfmpegLoadConfig());
		} catch (error) {
			ffmpegLoading = null;
			throw error;
		}

		ffmpegInstance = ffmpeg;
		return ffmpeg;
	})();

	return ffmpegLoading;
}

type FfmpegProgressListener = {
	lastReport: number;
	handler: ({ message }: { message: string }) => void;
};

function createFfmpegProgressListener(
	onProgress: ((progress: ExportProgress) => void) | undefined,
	durationSec: number
): FfmpegProgressListener {
	const listener: FfmpegProgressListener = { lastReport: 0, handler: () => {} };
	listener.handler = ({ message }) => {
		if (!onProgress || !durationSec || durationSec <= 0) return;
		const timeMatch = message.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
		if (!timeMatch) return;
		const seconds = Number(timeMatch[1]) * 3600 + Number(timeMatch[2]) * 60 + Number(timeMatch[3]);
		const pct = Math.min(100, Math.round((seconds / durationSec) * 100));
		if (pct <= listener.lastReport) return;
		listener.lastReport = pct;
		const frameMatch = message.match(/frame=\s*(\d+)/);
		const frame = frameMatch ? Number(frameMatch[1]) : 0;
		onProgress({
			phase: 'encoding',
			frame: pct,
			totalFrames: 100,
			message: i18n.t('convertingToMp4Progress', { percent: pct, frame })
		});
	};
	return listener;
}

// the composition is already rendered at the exact project ratio, so this pass
// only normalises the frame: pad keeps the fit framing, crop trims the fill
// overflow and both end at exactly quality.width x quality.height
function getNormalizeFilter(quality: ExportQuality, fill: boolean): string {
	if (fill) {
		return `scale=${quality.width}:${quality.height}:force_original_aspect_ratio=increase,crop=${quality.width}:${quality.height}`;
	}
	return `scale=${quality.width}:${quality.height}:force_original_aspect_ratio=decrease,pad=${quality.width}:${quality.height}:(ow-iw)/2:(oh-ih)/2`;
}

async function transcodeToMp4(
	webmBlob: Blob,
	quality: ExportQuality,
	audioWavBlob: Blob | null,
	onProgress?: (progress: ExportProgress) => void,
	durationSec?: number,
	fill = false
): Promise<Blob> {
	const ffmpeg = await getFFmpeg();

	const progressListener = createFfmpegProgressListener(onProgress, durationSec ?? 0);
	ffmpeg.on('log', progressListener.handler);

	const { fetchFile } = await import('@ffmpeg/util');
	await ffmpeg.writeFile('input.webm', await fetchFile(webmBlob));

	const args: string[] = ['-i', 'input.webm'];

	if (audioWavBlob) {
		await ffmpeg.writeFile('audio.wav', await fetchFile(audioWavBlob));
		args.push('-i', 'audio.wav', '-map', '0:v:0', '-map', '1:a:0', '-shortest');
	}

	args.push(
		'-y',
		// the WebCodecs recording has millisecond timestamps, so without an explicit
		// output rate ffmpeg encodes ~1000 frames per second of video
		'-r',
		String(FRAME_RATE),
		'-c:v',
		'libx264',
		'-preset',
		'veryfast',
		'-crf',
		'23',
		'-c:a',
		'aac',
		'-b:a',
		'192k',
		'-vf',
		getNormalizeFilter(quality, fill),
		'-pix_fmt',
		'yuv420p',
		'-movflags',
		'+faststart',
		// frame retiming can add a partial tail frame; keep the requested length
		...(durationSec && durationSec > 0 ? ['-t', durationSec.toFixed(3)] : []),
		'output.mp4'
	);

	try {
		await ffmpeg.exec(args);
	} finally {
		ffmpeg.off('log', progressListener.handler);
	}

	const data = await ffmpeg.readFile('output.mp4');

	await ffmpeg.deleteFile('input.webm');
	if (audioWavBlob) await ffmpeg.deleteFile('audio.wav');
	await ffmpeg.deleteFile('output.mp4');

	return new Blob([toBlobPart(data)], { type: 'video/mp4' });
}

async function addAudioWithFfmpeg(
	videoMp4Blob: Blob,
	audioWavBlob: Blob,
	onProgress?: (progress: ExportProgress) => void,
	durationSec?: number
): Promise<Blob> {
	const ffmpeg = await getFFmpeg();
	const { fetchFile } = await import('@ffmpeg/util');
	const progressListener = createFfmpegProgressListener(onProgress, durationSec ?? 0);
	ffmpeg.on('log', progressListener.handler);

	try {
		await ffmpeg.writeFile('video.mp4', await fetchFile(videoMp4Blob));
		await ffmpeg.writeFile('audio.wav', await fetchFile(audioWavBlob));
		await ffmpeg.exec([
			'-i',
			'video.mp4',
			'-i',
			'audio.wav',
			'-map',
			'0:v:0',
			'-map',
			'1:a:0',
			'-c:v',
			'copy',
			'-c:a',
			'aac',
			'-b:a',
			String(AUDIO_BITRATE),
			'-shortest',
			'-movflags',
			'+faststart',
			'output.mp4'
		]);
		const data = await ffmpeg.readFile('output.mp4');
		await ffmpeg.deleteFile('video.mp4');
		await ffmpeg.deleteFile('audio.wav');
		await ffmpeg.deleteFile('output.mp4');
		return new Blob([toBlobPart(data)], { type: 'video/mp4' });
	} finally {
		ffmpeg.off('log', progressListener.handler);
	}
}

type EncodedVideoResult = {
	chunks: EncodedVideoChunk[];
	width: number;
	height: number;
	codec: string;
	decoderConfig?: VideoDecoderConfig;
};

type EncodedAudioResult = {
	chunks: EncodedAudioChunk[];
	sampleRate: number;
	numberOfChannels: number;
	decoderConfig?: AudioDecoderConfig;
};

async function pickVideoEncoderConfig(
	width: number,
	height: number,
	bitrate: number
): Promise<VideoEncoderConfig | null> {
	if (typeof VideoEncoder === 'undefined') return null;

	const codecs: string[] = [];
	if (height >= 2160) codecs.push('avc1.640033', 'avc1.640032');
	if (height >= 1080) codecs.push('avc1.640028', 'avc1.64001F');
	codecs.push('avc1.4D401F', 'avc1.42E01F', 'avc1.42E01E');

	for (const codec of codecs) {
		const config: VideoEncoderConfig = {
			codec,
			width,
			height,
			bitrate,
			framerate: FRAME_RATE,
			avc: { format: 'avc' }
		};
		try {
			const support = await VideoEncoder.isConfigSupported(config);
			if (support.supported) return support.config ?? config;
		} catch {
			// try the next profile
		}
	}
	return null;
}

async function pickAudioEncoderConfig(
	sampleRate: number,
	numberOfChannels: number
): Promise<AudioEncoderConfig | null> {
	if (typeof AudioEncoder === 'undefined') return null;

	const config: AudioEncoderConfig = {
		codec: 'mp4a.40.2',
		sampleRate,
		numberOfChannels,
		bitrate: AUDIO_BITRATE
	};
	try {
		const support = await AudioEncoder.isConfigSupported(config);
		return support.supported ? (support.config ?? config) : null;
	} catch {
		return null;
	}
}

function createAudioDataChunks(buffer: AudioBuffer): AudioData[] {
	const totalFrames = buffer.length;
	const numberOfChannels = buffer.numberOfChannels;
	const datas: AudioData[] = [];

	for (let start = 0; start < totalFrames; start += AUDIO_CHUNK_SAMPLES) {
		const frameCount = Math.min(AUDIO_CHUNK_SAMPLES, totalFrames - start);
		const planar = new Float32Array(frameCount * numberOfChannels);
		for (let channel = 0; channel < numberOfChannels; channel++) {
			planar.set(
				buffer.getChannelData(channel).subarray(start, start + frameCount),
				channel * frameCount
			);
		}
		datas.push(
			new AudioData({
				format: 'f32-planar',
				sampleRate: buffer.sampleRate,
				numberOfFrames: frameCount,
				numberOfChannels,
				timestamp: Math.round((start / buffer.sampleRate) * MICROSECONDS_PER_SECOND),
				data: planar
			})
		);
	}

	return datas;
}

async function encodeAudioAac(
	buffer: AudioBuffer,
	config: AudioEncoderConfig
): Promise<EncodedAudioResult | null> {
	const chunks: EncodedAudioChunk[] = [];
	let encoderError: Error | null = null;
	let decoderConfig: AudioDecoderConfig | undefined;

	const encoder = new AudioEncoder({
		output: (chunk, meta) => {
			chunks.push(chunk);
			if (!decoderConfig && meta?.decoderConfig) decoderConfig = meta.decoderConfig;
		},
		error: (error) => {
			encoderError = error;
		}
	});
	encoder.configure(config);

	for (const data of createAudioDataChunks(buffer)) {
		encoder.encode(data);
		data.close();
	}

	await encoder.flush();
	encoder.close();
	if (encoderError) throw encoderError;

	return {
		chunks,
		sampleRate: buffer.sampleRate,
		numberOfChannels: buffer.numberOfChannels,
		decoderConfig
	};
}

async function encodeVideoChunks(
	clips: LoadedClip[],
	quality: ExportQuality,
	totalFrames: number,
	startOffset: number,
	config: VideoEncoderConfig,
	timecode: TimecodeBurnInSettings | null,
	timecodeStartFrame: number,
	blurFill: BlurFillSettings | null,
	canvasBackground: CanvasBackgroundSettings | null,
	onProgress?: (progress: ExportProgress) => void,
	signal?: AbortSignal
): Promise<EncodedVideoResult> {
	const canvas = document.createElement('canvas');
	canvas.width = quality.width;
	canvas.height = quality.height;

	const chunks: EncodedVideoChunk[] = [];
	let encoderError: Error | null = null;
	let decoderConfig: VideoDecoderConfig | undefined;

	const encoder = new VideoEncoder({
		output: (chunk, meta) => {
			chunks.push(chunk);
			if (!decoderConfig && meta?.decoderConfig) decoderConfig = meta.decoderConfig;
		},
		error: (error) => {
			encoderError = error;
		}
	});
	encoder.configure(config);

	const chunkFrames = chunkFrameCount();
	const chunkCount = Math.ceil(totalFrames / chunkFrames);

	try {
		for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
			const startFrame = chunkIndex * chunkFrames;
			const endFrame = Math.min(totalFrames, startFrame + chunkFrames);

			for (let frame = startFrame; frame < endFrame; frame++) {
				if (frame % 5 === 0) throwIfAborted(signal);
				const currentTime = startOffset + frame / FRAME_RATE;
				await seekClipsToTime(clips, currentTime);
				renderExportFrame(
					canvas,
					clips,
					currentTime,
					timecode,
					timecodeStartFrame,
					blurFill,
					canvasBackground
				);

				const videoFrame = new VideoFrame(canvas, {
					timestamp: frame * frameDurationUs(),
					duration: frameDurationUs()
				});
				encoder.encode(videoFrame, { keyFrame: frame === startFrame });
				videoFrame.close();

				// backpressure: only pause when the encoder's internal queue is full, instead
				// of a fixed yield every N frames. encoding runs on a separate thread, so the
				// render loop stays at full speed when the encoder keeps up, while the queue
				// is still prevented from growing unbounded. falls back to a periodic yield
				// on engines without encodeQueueSize (older WebCodecs).
				const queueSize =
					typeof (encoder as { encodeQueueSize?: number }).encodeQueueSize === 'number'
						? (encoder as { encodeQueueSize: number }).encodeQueueSize
						: 0;
				if (queueSize >= 8) {
					while (
						typeof (encoder as { encodeQueueSize?: number }).encodeQueueSize === 'number' &&
						(encoder as { encodeQueueSize: number }).encodeQueueSize > 4
					) {
						await new Promise((resolve) => setTimeout(resolve, 0));
					}
				} else if ((frame + 1) % 30 === 0) {
					await new Promise((resolve) => setTimeout(resolve, 0));
				}
				if ((frame + 1) % progressUpdateIntervalFrames() === 0 || frame === totalFrames - 1) {
					onProgress?.({
						phase: 'rendering',
						frame: frame + 1,
						totalFrames,
						message: i18n.t('renderingChunk', { index: chunkIndex + 1, count: chunkCount })
					});
				}
			}

			throwIfAborted(signal);
			await encoder.flush();
			if (encoderError) throw encoderError;
		}

		if (encoderError) throw encoderError;

		return {
			chunks,
			width: quality.width,
			height: quality.height,
			codec: config.codec,
			decoderConfig
		};
	} finally {
		try {
			encoder.close();
		} catch {
			// already closed after an encoder error
		}
	}
}

// The muxer and the ffmpeg helpers are lazy chunks that only the export path
// imports. An offline export cannot fetch them, so the editor warms them once
// its shell is cached.
export function warmOfflineExport(): void {
	void import('mp4-muxer');
}

async function muxToMp4(
	video: EncodedVideoResult,
	audio: EncodedAudioResult | null
): Promise<Blob> {
	const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
	const muxer = new Muxer({
		target: new ArrayBufferTarget(),
		video: { codec: 'avc', width: video.width, height: video.height },
		...(audio
			? {
					audio: {
						codec: 'aac',
						sampleRate: audio.sampleRate,
						numberOfChannels: audio.numberOfChannels
					}
				}
			: {}),
		fastStart: 'in-memory',
		firstTimestampBehavior: 'offset'
	});

	const videoMeta = video.decoderConfig ? { decoderConfig: video.decoderConfig } : undefined;
	for (const chunk of video.chunks) {
		muxer.addVideoChunk(chunk, videoMeta);
	}

	if (audio) {
		const audioMeta = audio.decoderConfig ? { decoderConfig: audio.decoderConfig } : undefined;
		for (const chunk of audio.chunks) {
			muxer.addAudioChunk(chunk, audioMeta);
		}
	}

	muxer.finalize();
	return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

function getAssetById(assets: MediaAsset[], id?: string): MediaAsset | undefined {
	if (!id) return undefined;
	return assets.find((a) => a.id === id);
}

function createMediaElement(asset: MediaAsset): HTMLVideoElement | HTMLImageElement | null {
	if (asset.kind === 'image') {
		const img = new Image();
		img.src = asset.src;
		return img;
	}
	if (asset.kind === 'video') {
		const video = document.createElement('video');
		video.src = asset.src;
		video.muted = true;
		// header only until a frame is actually rendered: a timeline with hundreds
		// of clips must not decode every source up front
		video.preload = 'metadata';
		return video;
	}
	return null;
}

function collectVisualClips(
	tracks: Track[],
	mediaAssets: MediaAsset[],
	offset = 0,
	includeCaptions = true
): LoadedClip[] {
	const clips: LoadedClip[] = [];
	const captionOffsets = resolveCaptionPaletteOffsets(tracks);

	for (const track of orderTracksForRender(tracks)) {
		if (track.type === 'audio') continue;
		if (isTrackVisuallyHidden(track)) continue;
		if (track.type === 'video' && track.muted) continue;
		if (track.type === 'adjustment' && track.muted) continue;
		if (track.type === 'subtitle' && track.muted) continue;
		for (const clip of track.clips) {
			if (!includeCaptions && clip.caption) continue;
			if (clip.sequence) {
				clips.push(
					...collectVisualClips(
						clip.sequence.tracks,
						mediaAssets,
						offset + clip.startTime,
						includeCaptions
					)
				);
				continue;
			}
			const asset = getAssetById(mediaAssets, clip.assetId);
			const element = asset ? createMediaElement(asset) : null;

			const paletteOffset = clip.caption ? (captionOffsets.get(track.id) ?? 0) : 0;
			clips.push({
				clip,
				clipId: clip.id,
				isAdjustment: track.type === 'adjustment',
				captionOffset: paletteOffset
					? getCaptionOffsetDelta(clip.visualTransform?.y ?? 50, paletteOffset)
					: 0,
				startTime: offset + clip.startTime,
				duration: clip.duration,
				sourceStart: clip.sourceStart ?? 0,
				textStyle: clip.textStyle ? { ...clip.textStyle } : undefined,
				shapeStyle: clip.shapeStyle ? { ...clip.shapeStyle } : undefined,
				name: clip.name,
				sticker: clip.sticker,
				stickerColor: clip.stickerColor,
				speed: clip.speed,
				element,
				ready: !element
			});
		}
	}

	// subtitle clips belong on top of the picture even when their track sits lower
	clips.sort((a, b) => Number(Boolean(a.clip.caption)) - Number(Boolean(b.clip.caption)));
	return clips;
}

async function waitForMediaReady(clips: LoadedClip[]): Promise<void> {
	const promises = clips
		.filter((c) => c.element && !c.ready)
		.map(
			(c) =>
				new Promise<void>((resolve, reject) => {
					const el = c.element!;
					const onReady = () => {
						c.ready = true;
						resolve();
					};
					const onError = () => {
						reject(new Error(i18n.t('mediaAssetLoadFailed', { name: c.name })));
					};
					if (el instanceof HTMLVideoElement) {
						if (el.readyState >= 2) {
							onReady();
							return;
						}
						el.addEventListener('loadeddata', onReady, { once: true });
						el.addEventListener('error', onError, { once: true });
						el.load();
					} else {
						if (el.complete) {
							onReady();
							return;
						}
						el.addEventListener('load', onReady, { once: true });
						el.addEventListener('error', onError, { once: true });
					}
				})
		);
	await Promise.all(promises);
	await Promise.all(
		clips.map(async (clip) => {
			const removal = clip.clip.backgroundRemoval;
			if (!removal || !isBackgroundRemovalActive(removal)) {
				clip.backgroundMask = null;
				return;
			}
			try {
				clip.backgroundMask = await loadBackgroundMask(removal.mask.dataUrl);
			} catch {
				clip.backgroundMask = null;
			}
		})
	);
}


// draw the clip content (media, text, sticker) into the given context
// the color adjust filter is applied here so grading composes in a stable order
// parse a CSS length (px or %) against the canvas size, matching the full-canvas
// layer used by the preview when resolving percentage transform values
function parseCssLength(value: string, reference: number): number {
	const trimmed = (value ?? '').trim();
	if (trimmed.endsWith('%')) return (parseFloat(trimmed) / 100) * reference;
	return parseFloat(trimmed);
}

// apply a CSS transform string (as produced by getEffectVisualState) to a canvas
// context. functions are applied left-to-right, each in the local coordinate system
// of the previous one, mirroring CSS transform composition semantics.
function applyCssTransform(
	ctx: CanvasRenderingContext2D,
	transform: string,
	canvasWidth: number,
	canvasHeight: number
) {
	const functionPattern = /([a-zA-Z]+)\(([^)]*)\)/g;
	let match: RegExpExecArray | null;
	while ((match = functionPattern.exec(transform)) !== null) {
		const name = match[1];
		const args = match[2].split(',').map((arg) => arg.trim());
		switch (name) {
			case 'translate': {
				ctx.translate(
					parseCssLength(args[0], canvasWidth),
					parseCssLength(args[1] ?? '0', canvasHeight)
				);
				break;
			}
			case 'translateX': {
				ctx.translate(parseCssLength(args[0], canvasWidth), 0);
				break;
			}
			case 'translateY': {
				ctx.translate(0, parseCssLength(args[0], canvasHeight));
				break;
			}
			case 'rotate': {
				ctx.rotate((parseFloat(args[0]) * Math.PI) / 180);
				break;
			}
			case 'scale': {
				const scaleX = parseFloat(args[0]);
				const scaleY = parseFloat(args[1] ?? args[0]);
				ctx.scale(scaleX, scaleY);
				break;
			}
			case 'skewX': {
				ctx.transform(1, 0, Math.tan((parseFloat(args[0]) * Math.PI) / 180), 1, 0, 0);
				break;
			}
			case 'skewY': {
				ctx.transform(1, Math.tan((parseFloat(args[0]) * Math.PI) / 180), 0, 1, 0, 0);
				break;
			}
		}
	}
}

function drawClipContent(
	ctx: CanvasRenderingContext2D,
	clip: LoadedClip,
	canvasWidth: number,
	canvasHeight: number,
	colorFilter: string,
	localTime = 0
) {
	if (colorFilter) ctx.filter = colorFilter;

	// framing is applied here so the preview and the export share one rect model;
	// the pan values come from getClipVisualState so auto reframe keyframes move
	// the crop window exactly like the preview does
	const visualState = getClipVisualState(clip.clip, localTime);
	const framing: ClipFraming = {
		...getClipFraming(clip.clip),
		x: visualState.framingX,
		y: visualState.framingY
	};
	// mask follow animates the mask through maskX/maskY keyframes, so the export
	// reads the resolved box instead of the clip's static one
	const mask = visualState.mask;
	// video seeking is handled separately in seekClipsToTime before rendering.
	// the shared composite applies the framing rect and the regional mask, so the
	// export pixels match the preview canvas layer exactly
	let source: CanvasImageSource | null = null;
	let sourceWidth = 0;
	let sourceHeight = 0;
	if (clip.element instanceof HTMLVideoElement && clip.element.readyState >= 2) {
		source = clip.element;
		sourceWidth = clip.element.videoWidth;
		sourceHeight = clip.element.videoHeight;
	} else if (clip.element instanceof HTMLImageElement && clip.element.complete) {
		source = clip.element;
		sourceWidth = clip.element.naturalWidth;
		sourceHeight = clip.element.naturalHeight;
	}
	if (source) {
		const backgroundRemoval = clip.clip.backgroundRemoval;
		const backgroundMask =
			backgroundRemoval && isBackgroundRemovalActive(backgroundRemoval) && clip.backgroundMask
				? { mask: clip.backgroundMask, feather: backgroundRemoval.feather }
				: undefined;
		if (mask) {
			// the mask reads the composed frame; keep the colour filter out of it so
			// both sides blur the same ungraded pixels
			ctx.filter = 'none';
			drawFramedMedia(
				ctx,
				source,
				sourceWidth,
				sourceHeight,
				canvasWidth,
				canvasHeight,
				framing,
				mask,
				backgroundMask
			);
			if (colorFilter) ctx.filter = colorFilter;
		} else {
			drawFramedMedia(
				ctx,
				source,
				sourceWidth,
				sourceHeight,
				canvasWidth,
				canvasHeight,
				framing,
				undefined,
				backgroundMask
			);
		}
	}

	if (clip.textStyle) {
		const karaoke = clip.karaoke ?? null;
		const style = karaoke ? getKaraokeTextStyle(clip.textStyle, karaoke) : clip.textStyle;
		// keep wide social captions inside narrow portrait frames: the font never
		// grows past 6% of the canvas width
		const fontSize = Math.max(
			6,
			Math.round(
				Math.min((style.fontSize / 100) * canvasHeight * 0.08, canvasWidth * 0.06)
			)
		);
		const scale = canvasHeight / 500;
		const lineHeight = fontSize * (style.lineHeight ?? 1.22);
		const fontWeight = style.fontWeight;
		const fontFamily = style.fontFamily;
		const fontStyle = style.italic ? 'italic' : 'normal';
		const letterSpacing = (style.letterSpacing ?? 0) * scale;
		ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
		if ('letterSpacing' in ctx) {
			(ctx as { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
		}
		ctx.textBaseline = 'middle';
		ctx.lineJoin = 'round';
		ctx.globalAlpha = Math.min(1, Math.max(0, style.opacity ?? 1));

		const displayText =
			style.textTransform === 'uppercase' ? clip.name.toUpperCase() : clip.name;
		// karaoke: each word keeps its own start/end so the spoken word can be
		// filled in the highlight colour, exactly as the preview does
		const karaokeWords = karaoke ? buildKaraokeWords(displayText, 0, clip.duration) : [];
		const activeWord = karaoke ? getActiveKaraokeIndex(karaokeWords, localTime) : -1;
		type Token = { text: string; active: boolean; lineBreakBefore: boolean };
		const tokens: Token[] = [];
		if (karaokeWords.length > 0) {
			karaokeWords.forEach((word, index) => {
				tokens.push({
					text: word.text,
					active: index === activeWord,
					lineBreakBefore: word.prefix.includes('\n')
				});
			});
		} else {
			// explicit line breaks in a caption stay hard breaks; each line still
			// wraps when it is wider than the frame
			displayText.split(/\r?\n/).forEach((line, lineIndex) => {
				const words = line.split(/\s+/).filter(Boolean);
				words.forEach((word, wordIndex) => {
					tokens.push({
						text: word,
						active: false,
						lineBreakBefore: lineIndex > 0 && wordIndex === 0
					});
				});
			});
		}
		// the preview draws the spoken word at 800, so the export does the same and
		// measures each word with its own weight to keep the line spacing right
		const activeFontWeight = 800;
		const fontFor = (weight: number) =>
			`${fontStyle} ${weight} ${fontSize}px "${fontFamily}", sans-serif`;
		const measureTokenWidth = (token: Token): number => {
		ctx.font = fontFor(karaoke && token.active ? activeFontWeight : fontWeight);
		return ctx.measureText(token.text).width;
		};
		const maxWidth = canvasWidth * 0.86;
		const lines: Token[][] = [];
		let currentLine: Token[] = [];
		let currentWidth = 0;
		const space = ctx.measureText(' ').width + letterSpacing;
		for (const token of tokens) {
			const tokenWidth = measureTokenWidth(token);
			if (token.lineBreakBefore && currentLine.length > 0) {
				lines.push(currentLine);
				currentLine = [];
				currentWidth = 0;
			}
			const candidateWidth = currentLine.length > 0 ? currentWidth + space + tokenWidth : tokenWidth;
			if (currentLine.length > 0 && candidateWidth > maxWidth) {
				lines.push(currentLine);
				currentLine = [token];
				currentWidth = tokenWidth;
			} else {
				currentLine = [...currentLine, token];
				currentWidth = candidateWidth;
			}
		}
		if (currentLine.length > 0) lines.push(currentLine);

		// the clip's visualTransform already moved the context to its y position,
		// so the text block is centered locally and never offset twice
		const blockHeight = lines.length * lineHeight;
		// the context is already translated by the clip's own y position, so only the
		// distance from the clip anchor to the chosen karaoke position is applied here
		const positionOffset = karaoke
			? ((getCaptionPositionY(karaoke.position) - (visualState.transform?.y ?? 0)) / 100) *
				canvasHeight
			: 0;
		const centerY = Math.min(
			Math.max(blockHeight / 2 + canvasHeight * 0.02, canvasHeight / 2 + positionOffset),
			canvasHeight - blockHeight / 2 - canvasHeight * 0.02
		);
		let lineY = centerY - blockHeight / 2 + lineHeight / 2;
		const padding =
			style.backgroundPadding != null
				? Math.max(0, style.backgroundPadding * scale)
				: Math.max(2, Math.round(fontSize * 0.14));
		const boxRadius = Math.max(0, (style.backgroundRadius ?? 0) * scale);
		// legacy captions have no toggle and keep their colour, titles need it on
		const boxVisible =
			style.backgroundEnabled === true ||
			(style.backgroundEnabled === undefined && Boolean(style.backgroundColor));
		const sideMargin = canvasWidth * 0.07;
		const textX =
			style.textAlign === 'left'
				? sideMargin
				: style.textAlign === 'right'
					? canvasWidth - sideMargin
					: canvasWidth / 2;

		const measureLineWidth = (line: Token[]): number => {
			let width = 0;
			line.forEach((token, index) => {
				if (index > 0) width += space;
				width += measureTokenWidth(token);
			});
			return width;
		};
		const lineWidths = lines.map(measureLineWidth);
		if (
			lines.length > 0 &&
			boxVisible &&
			style.backgroundColor &&
			style.backgroundColor !== 'transparent'
		) {
			// one box covers the whole caption block so a multi-line caption does
			// not get separate boxes per line
			const widestLine = Math.max(...lineWidths);
			const boxWidth = Math.min(widestLine + padding * 2, canvasWidth);
			const boxX =
				style.textAlign === 'left'
					? textX - padding
					: style.textAlign === 'right'
						? textX - widestLine - padding
						: textX - boxWidth / 2;
			const boxY = centerY - blockHeight / 2;
			ctx.fillStyle = style.backgroundColor;
			if (boxRadius > 0 && typeof ctx.roundRect === 'function') {
				ctx.beginPath();
				ctx.roundRect(boxX, boxY, boxWidth, blockHeight, boxRadius);
				ctx.fill();
			} else {
				ctx.fillRect(boxX, boxY, boxWidth, blockHeight);
			}
		}
		let lineIndex = 0;
		for (const line of lines) {
			const width = lineWidths[lineIndex] ?? measureLineWidth(line);
			lineIndex += 1;
			if (style.outlineWidth && style.outlineWidth > 0) {
				ctx.strokeStyle = style.outlineColor ?? '#000000';
				ctx.lineWidth = Math.max(1, (style.outlineWidth / 100) * canvasHeight * 0.08);
				ctx.textAlign = 'left';
				let outlineX =
					style.textAlign === 'left'
						? textX
						: style.textAlign === 'right'
							? textX - width
							: textX - width / 2;
				for (const token of line) {
					if (token.text.trim()) ctx.strokeText(token.text, outlineX, lineY);
					outlineX += measureTokenWidth(token) + space;
				}
			}
			// fill word by word so the active karaoke word can take the highlight colour
			let drawX =
				style.textAlign === 'left'
					? textX
					: style.textAlign === 'right'
						? textX - width
						: textX - width / 2;
			ctx.textAlign = 'left';
			if (style.shadowEnabled) {
				ctx.shadowColor = style.shadowColor ?? '#000000';
				ctx.shadowBlur = Math.max(0, (style.shadowBlur ?? 0) * scale);
				ctx.shadowOffsetX = (style.shadowOffsetX ?? 2) * scale;
				ctx.shadowOffsetY = (style.shadowOffsetY ?? 2) * scale;
			}
			for (const token of line) {
				const tokenActive = karaoke ? token.active : false;
				ctx.font = fontFor(tokenActive ? activeFontWeight : fontWeight);
				ctx.fillStyle = tokenActive && karaoke ? karaoke.highlightColor : style.color;
				ctx.fillText(token.text, drawX, lineY);
				drawX += measureTokenWidth(token) + space;
			}
			ctx.shadowColor = 'transparent';
			ctx.shadowBlur = 0;
			ctx.shadowOffsetX = 0;
			ctx.shadowOffsetY = 0;
			lineY += lineHeight;
		}
		if ('letterSpacing' in ctx) {
			(ctx as { letterSpacing: string }).letterSpacing = '0px';
		}
		ctx.globalAlpha = 1;
	}

	if (clip.shapeStyle) {
		drawShape(ctx, clip.shapeStyle, canvasWidth, canvasHeight);
	}

	if (clip.sticker) {
		drawStickerGlyph(ctx, clip.sticker, clip.stickerColor ?? '#ffffff', canvasWidth, canvasHeight);
	}
}

// overlay shape: same geometry as the preview SVG, drawn centered on the frame
// in the layer's own transformed coordinate space
function drawShape(
	ctx: CanvasRenderingContext2D,
	shape: ShapeStyle,
	canvasWidth: number,
	canvasHeight: number
) {
	const geometry = getShapeGeometry(shape, canvasWidth, canvasHeight);
	const cx = canvasWidth / 2;
	const cy = canvasHeight / 2;
	const left = cx - geometry.width / 2;
	const top = cy - geometry.height / 2;
	ctx.save();
	ctx.globalAlpha *= Math.min(1, Math.max(0, shape.opacity));
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';
	if (shape.kind === 'rectangle' || shape.kind === 'ellipse') {
		ctx.beginPath();
		if (shape.kind === 'rectangle') {
			if (geometry.radius > 0 && typeof ctx.roundRect === 'function') {
				ctx.roundRect(left, top, geometry.width, geometry.height, geometry.radius);
			} else {
				ctx.rect(left, top, geometry.width, geometry.height);
			}
		} else {
			ctx.ellipse(cx, cy, geometry.width / 2, geometry.height / 2, 0, 0, Math.PI * 2);
		}
		if (shape.fill !== 'transparent') {
			ctx.fillStyle = shape.fill;
			ctx.fill();
		}
		if (geometry.strokeWidth > 0) {
			ctx.strokeStyle = shape.strokeColor;
			ctx.lineWidth = geometry.strokeWidth;
			ctx.stroke();
		}
	} else {
		const x1 = left;
		const x2 = left + geometry.width;
		const lineEnd = shape.kind === 'arrow' ? x2 - geometry.arrowHead * 0.85 : x2;
		ctx.strokeStyle = shape.strokeColor;
		ctx.lineWidth = geometry.thickness;
		ctx.beginPath();
		ctx.moveTo(x1, cy);
		ctx.lineTo(lineEnd, cy);
		ctx.stroke();
		if (shape.kind === 'arrow') {
			ctx.beginPath();
			ctx.moveTo(x2 - geometry.arrowHead, cy - geometry.arrowHead * 0.55);
			ctx.lineTo(x2, cy);
			ctx.lineTo(x2 - geometry.arrowHead, cy + geometry.arrowHead * 0.55);
			ctx.stroke();
		}
	}
	ctx.restore();
}

// render the clip content into an offscreen canvas with exact pixel color grading
// the graded canvas is cached per clip and redrawn only when the frame time changes
function getGradedCanvas(
	clip: LoadedClip,
	localTime: number,
	canvasWidth: number,
	canvasHeight: number,
	colorFilter: string,
	grade: ColorGrade
): HTMLCanvasElement {
	if (
		!clip.gradedCanvas ||
		clip.gradedCanvas.width !== canvasWidth ||
		clip.gradedCanvas.height !== canvasHeight
	) {
		clip.gradedCanvas = document.createElement('canvas');
		clip.gradedCanvas.width = canvasWidth;
		clip.gradedCanvas.height = canvasHeight;
		clip.gradedTime = -1;
	}
	const canvas = clip.gradedCanvas;
	if (clip.gradedTime === localTime) return canvas;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return canvas;

	context.clearRect(0, 0, canvasWidth, canvasHeight);
	drawClipContent(context, clip, canvasWidth, canvasHeight, colorFilter, localTime);
	const imageData = context.getImageData(0, 0, canvasWidth, canvasHeight);
	if (isChromaKeyActive(clip.clip.chromaKey)) {
		applyChromaKey(imageData, getClipChromaKeyState(clip.clip, localTime));
	}
	// seed by the clip-local frame so film grain is deterministic per frame
	applyColorGrade(imageData, grade, Math.round(localTime * FRAME_RATE));
	context.putImageData(imageData, 0, 0);
	clip.gradedTime = localTime;
	return canvas;
}

function getTextAnimationTransform(
	clip: Clip,
	localTime: number
): { x: number; y: number; scale: number; opacity: number } {
	const edge = Math.min(0.35, clip.duration / 4);
	const intro = edge > 0 ? Math.min(1, localTime / edge) : 1;
	const outro = edge > 0 ? Math.min(1, (clip.duration - localTime) / edge) : 1;
	const progress = Math.max(0, Math.min(intro, outro));
	if (clip.textAnimation === 'lower-third-slide') {
		return { x: (progress - 1) * 18, y: 18, scale: 1, opacity: progress };
	}
	if (clip.textAnimation === 'lower-third-pop') {
		return { x: 0, y: 18, scale: 0.92 + progress * 0.08, opacity: progress };
	}
	return { x: 0, y: 0, scale: 1, opacity: 1 };
}

function drawClipOnCanvas(
	ctx: CanvasRenderingContext2D,
	clip: LoadedClip,
	currentTime: number,
	canvasWidth: number,
	canvasHeight: number,
	transition?: RenderTransition,
	skipGrade = false
) {
	const localTime = currentTime - clip.startTime;
	if (localTime < 0 || localTime > clip.duration) return;

	ctx.save();

	const { transform, opacity, colorAdjust } = getClipVisualState(clip.clip, localTime);
	const textAnimation = getTextAnimationTransform(clip.clip, localTime);
	// merge preset effects (shake, glitch, filters, transitions) with the clip's color
	// adjustment and opacity, matching the preview's getEffectVisualState composition
	const effectState = getEffectVisualState(
		clip.clip.effects ?? [],
		localTime,
		clip.duration,
		colorAdjust,
		opacity
	);
	const renderFilter = effectState.filter !== 'none' ? effectState.filter : '';
	const transitionFilter =
		transition?.state.filter && transition.state.filter !== 'none' ? transition.state.filter : '';
	const combinedFilter =
		[renderFilter, transitionFilter].filter(Boolean).join(' ') || '';

	const transitionOpacity = transition?.state.opacity ?? 1;
	if (effectState.opacity * transitionOpacity * textAnimation.opacity < 1) {
		ctx.globalAlpha = effectState.opacity * transitionOpacity * textAnimation.opacity;
	}

	if (transform) {
		const centerX = (transform.x / 100) * canvasWidth;
		const centerY =
			((transform.y + (clip.captionOffset ?? 0)) / 100) * canvasHeight;
		ctx.translate(
			centerX + (textAnimation.x / 100) * canvasWidth,
			centerY + (textAnimation.y / 100) * canvasHeight
		);
		ctx.rotate((transform.rotation * Math.PI) / 180);
		ctx.scale(transform.scale * textAnimation.scale, transform.scale * textAnimation.scale);
		if (transform.flipX || transform.flipY) {
			ctx.scale(transform.flipX ? -1 : 1, transform.flipY ? -1 : 1);
		}
		ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
	}

	// blend the layer against the backdrop below it, matching the Player preview
	if (transform.blendMode && transform.blendMode !== 'normal') {
		ctx.globalCompositeOperation = transform.blendMode as GlobalCompositeOperation;
	}

	// clip to the mask shape before drawing the layer content
	const mask = transform.mask;
	if (mask) {
		ctx.beginPath();
		if (mask.type === 'rect') {
			ctx.rect(
				(mask.x / 100) * canvasWidth,
				(mask.y / 100) * canvasHeight,
				(mask.width / 100) * canvasWidth,
				(mask.height / 100) * canvasHeight
			);
		} else if (mask.type === 'ellipse') {
			ctx.ellipse(
				(mask.cx / 100) * canvasWidth,
				(mask.cy / 100) * canvasHeight,
				(mask.rx / 100) * canvasWidth,
				(mask.ry / 100) * canvasHeight,
				0,
				0,
				Math.PI * 2
			);
		} else if (mask.points.length >= 3) {
			ctx.moveTo((mask.points[0].x / 100) * canvasWidth, (mask.points[0].y / 100) * canvasHeight);
			for (let pointIndex = 1; pointIndex < mask.points.length; pointIndex += 1) {
				ctx.lineTo(
					(mask.points[pointIndex].x / 100) * canvasWidth,
					(mask.points[pointIndex].y / 100) * canvasHeight
				);
			}
			ctx.closePath();
		}
		ctx.clip();
	}

	// apply preset effect transforms (shake, glitch, drift, slide, zoom) pivoting around
	// the layer center, matching the preview's inner-layer transform which composes
	// effect transforms before clip-pair transition transforms
	if (effectState.transform && effectState.transform !== 'none') {
		ctx.translate(canvasWidth / 2, canvasHeight / 2);
		applyCssTransform(ctx, effectState.transform, canvasWidth, canvasHeight);
		ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
	}

	const transitionTranslateX = transition?.state.translateXPercent ?? 0;
	if (transitionTranslateX !== 0) {
		ctx.translate((transitionTranslateX / 100) * canvasWidth, 0);
	}
	const clipInsetRightPercent = transition?.state.clipInsetRightPercent ?? 0;
	if (clipInsetRightPercent > 0) {
		ctx.beginPath();
		ctx.rect(0, 0, canvasWidth * (1 - clipInsetRightPercent / 100), canvasHeight);
		ctx.clip();
	}

	const grade = clip.clip.colorGrade;
	const visualStyle = clip.clip.visualStyle;
	let styled = false;
	if (isClipVisualStyleActive(visualStyle) && clip.element && visualStyle) {
		const contentCanvas = document.createElement('canvas');
		contentCanvas.width = canvasWidth;
		contentCanvas.height = canvasHeight;
		const contentContext = contentCanvas.getContext('2d', { willReadFrequently: true });
		if (contentContext) {
			contentContext.clearRect(0, 0, canvasWidth, canvasHeight);
			drawClipContent(contentContext, clip, canvasWidth, canvasHeight, '', localTime);
			const imageData = contentContext.getImageData(0, 0, canvasWidth, canvasHeight);
			if (isChromaKeyActive(clip.clip.chromaKey)) {
				applyChromaKey(imageData, getClipChromaKeyState(clip.clip, localTime));
			}
			if (!skipGrade && grade && !isNeutralGrade(grade)) {
				applyColorGrade(imageData, grade, Math.round(localTime * FRAME_RATE));
			}
			contentContext.putImageData(imageData, 0, 0);
			ctx.save();
			if (combinedFilter) ctx.filter = combinedFilter;
			drawStyledClipContent(ctx, contentCanvas, canvasWidth, canvasHeight, visualStyle);
			ctx.restore();
			styled = true;
		}
	}
	if (!styled) {
		if (!skipGrade && grade && !isNeutralGrade(grade)) {
			const graded = getGradedCanvas(
				clip,
				localTime,
				canvasWidth,
				canvasHeight,
				combinedFilter,
				grade
			);
			ctx.drawImage(graded, 0, 0, canvasWidth, canvasHeight);
		} else {
			// chroma key is part of the base composition, not the grade: apply it here
			// too (skipped grading, neutral grade, or plain key without a grade) so the
			// before/after view and exports match what the player previews
			const chromaKeyState = isChromaKeyActive(clip.clip.chromaKey)
				? getClipChromaKeyState(clip.clip, localTime)
				: null;
			if (!chromaKeyState) {
				drawClipContent(ctx, clip, canvasWidth, canvasHeight, combinedFilter, localTime);
			} else {
				// the key needs per-pixel access, so draw to an offscreen canvas first and
				// composite the keyed result, preserving the layer transform on ctx
				const offscreen = document.createElement('canvas');
				offscreen.width = canvasWidth;
				offscreen.height = canvasHeight;
				const offscreenContext = offscreen.getContext('2d', { willReadFrequently: true });
				if (!offscreenContext) {
					drawClipContent(ctx, clip, canvasWidth, canvasHeight, combinedFilter, localTime);
				} else {
					drawClipContent(offscreenContext, clip, canvasWidth, canvasHeight, combinedFilter, localTime);
					const imageData = offscreenContext.getImageData(0, 0, canvasWidth, canvasHeight);
					applyChromaKey(imageData, chromaKeyState);
					offscreenContext.putImageData(imageData, 0, 0);
					ctx.drawImage(offscreen, 0, 0);
				}
			}
		}
	}

	ctx.restore();
}

function getRenderTransitions(
	clips: LoadedClip[],
	currentTime: number
): Map<string, RenderTransition> {
	const transitions = new Map<string, RenderTransition>();
	const clipsById = new Map(clips.map((clip) => [clip.clip.id, clip]));
	for (const outgoing of clips) {
		const transition = outgoing.clip.clipTransition;
		if (!transition) continue;
		const incoming = clipsById.get(transition.incomingClipId);
		if (!incoming) continue;
		const progress = getClipPairTransitionProgress(outgoing.clip, incoming.clip, currentTime);
		if (progress === null) continue;
		transitions.set(outgoing.clip.id, {
			role: 'outgoing',
			state: getClipTransitionVisualState(transition.presetId, 'outgoing', progress)
		});
		transitions.set(incoming.clip.id, {
			role: 'incoming',
			state: getClipTransitionVisualState(transition.presetId, 'incoming', progress)
		});
	}
	return transitions;
}

export type ComposedFrameOptions = {
	/** render the raw composition without any color grading (for before/after views) */
	skipGrade?: boolean;
	/** apply a preview LUT to the composed frame without changing project state */
	lutOverride?: LUTPreset;
	/** blurred background fill behind fit-mode clips; disabled by default */
	blurFill?: BlurFillSettings | null;
	/** flat canvas background colour; defaults to black */
	canvasBackground?: CanvasBackgroundSettings | null;
};

function applyLutOverride(canvas: HTMLCanvasElement, lut: LUTPreset) {
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return;
	const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
	for (let offset = 0; offset < imageData.data.length; offset += 4) {
		const [red, green, blue] = lut.apply(
			imageData.data[offset] / 255,
			imageData.data[offset + 1] / 255,
			imageData.data[offset + 2] / 255
		);
		imageData.data[offset] = Math.round(red * 255);
		imageData.data[offset + 1] = Math.round(green * 255);
		imageData.data[offset + 2] = Math.round(blue * 255);
	}
	context.putImageData(imageData, 0, 0);
}

// an adjustment layer re-filters the already-composited frame below it: the
// current canvas state is snapshotted, graded (exact per-pixel), then redrawn
// with the preset effect filter, effect transform and opacity applied on top.
// because renderFrame iterates clips bottom-to-top, everything painted before
// the adjustment is exactly what it applies to; layers above it draw later and
// stay untouched.
function applyAdjustmentLayer(
	ctx: CanvasRenderingContext2D,
	clip: LoadedClip,
	currentTime: number,
	canvasWidth: number,
	canvasHeight: number
) {
	const localTime = currentTime - clip.startTime;
	if (localTime < 0 || localTime > clip.duration) return;

	const { opacity, colorAdjust } = getClipVisualState(clip.clip, localTime);
	const effectState = getEffectVisualState(
		clip.clip.effects ?? [],
		localTime,
		clip.duration,
		colorAdjust,
		opacity
	);
	const renderFilter = effectState.filter !== 'none' ? effectState.filter : '';
	const grade = clip.clip.colorGrade;

	// nothing to apply: skip the snapshot round-trip
	if (
		!renderFilter &&
		(!grade || isNeutralGrade(grade)) &&
		(!effectState.transform || effectState.transform === 'none') &&
		effectState.opacity >= 1
	) {
		return;
	}

	const offscreen = document.createElement('canvas');
	offscreen.width = canvasWidth;
	offscreen.height = canvasHeight;
	const offscreenContext = offscreen.getContext('2d', { willReadFrequently: true });
	if (!offscreenContext) return;
	offscreenContext.drawImage(ctx.canvas, 0, 0);

	// exact per-pixel grading first (curves, wheels, luts, secondary qualifiers)
	if (grade && !isNeutralGrade(grade)) {
		const imageData = offscreenContext.getImageData(0, 0, canvasWidth, canvasHeight);
		applyColorGrade(imageData, grade, Math.round(currentTime * FRAME_RATE));
		offscreenContext.putImageData(imageData, 0, 0);
	}

	ctx.save();
	// effect transforms (shake, glitch, drift, zoom) pivot around the frame center
	if (effectState.transform && effectState.transform !== 'none') {
		ctx.translate(canvasWidth / 2, canvasHeight / 2);
		applyCssTransform(ctx, effectState.transform, canvasWidth, canvasHeight);
		ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
	}
	if (renderFilter) ctx.filter = renderFilter;
	ctx.globalAlpha = effectState.opacity;
	ctx.drawImage(offscreen, 0, 0);
	ctx.restore();
}

// the blurred background is painted from the clip's ungraded base frame before
// the clip itself: grading, chroma key, masks and clip styles stay on the main
// layer, and the cover rect is slightly oversized so the blur samples real
// image pixels instead of fading to transparency at the frame edges.
function findBlurFillClip(clips: LoadedClip[], currentTime: number): LoadedClip | null {
	for (const clip of clips) {
		if (clip.isAdjustment) continue;
		if (!(clip.startTime <= currentTime && currentTime < clip.startTime + clip.duration)) {
			continue;
		}
		if (clip.textStyle || clip.shapeStyle || clip.sticker) continue;
		if (getClipFraming(clip.clip).mode !== 'fit') continue;
		if (
			!(clip.element instanceof HTMLVideoElement) &&
			!(clip.element instanceof HTMLImageElement)
		) {
			continue;
		}
		return clip;
	}
	return null;
}

function drawBlurFillBackground(
	ctx: CanvasRenderingContext2D,
	clip: LoadedClip,
	canvasWidth: number,
	canvasHeight: number,
	strength: number
) {
	let source: CanvasImageSource | null = null;
	let sourceWidth = 0;
	let sourceHeight = 0;
	if (clip.element instanceof HTMLVideoElement && clip.element.readyState >= 2) {
		source = clip.element;
		sourceWidth = clip.element.videoWidth;
		sourceHeight = clip.element.videoHeight;
	} else if (clip.element instanceof HTMLImageElement && clip.element.complete) {
		source = clip.element;
		sourceWidth = clip.element.naturalWidth;
		sourceHeight = clip.element.naturalHeight;
	}
	if (!source || sourceWidth <= 0 || sourceHeight <= 0) return;
	const rect = getBlurFillCoverRect(sourceWidth, sourceHeight, canvasWidth, canvasHeight);
	const radius = getBlurFillBlurRadius(strength, canvasWidth, canvasHeight);
	ctx.save();
	if (radius > 0) ctx.filter = `blur(${radius}px)`;
	ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height);
	ctx.restore();
	ctx.save();
	ctx.fillStyle = `rgba(0, 0, 0, ${BLUR_FILL_DARKEN_ALPHA})`;
	ctx.fillRect(0, 0, canvasWidth, canvasHeight);
	ctx.restore();
}

function renderFrame(
	canvas: HTMLCanvasElement,
	clips: LoadedClip[],
	currentTime: number,
	options?: ComposedFrameOptions
) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	// when blur fill is active, or a non-black background colour must show
	// behind the active clips, the clip composition renders to a separate
	// transparent layer first: drawFramedMedia clears its target, which would
	// otherwise wipe both the blurred background and the background colour
	// painted beneath the letterboxed clip. with plain black and blur fill off
	// this path is untouched and the frame renders exactly as before.
	const blurFill = options?.blurFill;
	const blurFillClip = blurFill?.enabled ? findBlurFillClip(clips, currentTime) : null;
	const hasActiveVisualClip = clips.some(
		(clip) =>
			!clip.isAdjustment &&
			clip.startTime <= currentTime &&
			currentTime < clip.startTime + clip.duration
	);
	const backgroundFill = resolveCanvasBackgroundColor(
		options?.canvasBackground,
		hasActiveVisualClip
	);
	// any active visual clip composites over the base fill so cleared media
	// areas (letterbox bars, transparent cutouts) keep the background colour
	// opaque instead of exposing a transparent canvas
	const shouldComposite = hasActiveVisualClip || Boolean(blurFillClip);
	const compositionCanvas = shouldComposite ? document.createElement('canvas') : null;
	if (compositionCanvas) {
		compositionCanvas.width = canvas.width;
		compositionCanvas.height = canvas.height;
	}
	const compositionContext = compositionCanvas?.getContext('2d') ?? null;
	const target = compositionContext ?? ctx;

	if (!compositionContext) {
		target.fillStyle = backgroundFill;
		target.fillRect(0, 0, canvas.width, canvas.height);
	}

	const transitions = getRenderTransitions(clips, currentTime);
	for (const clip of clips) {
		if (clip.startTime <= currentTime && currentTime < clip.startTime + clip.duration) {
			if (clip.isAdjustment) {
				// the before/after split view shows the ungraded composition, so
				// adjustment layers are skipped along with per-clip grading
				if (options?.skipGrade !== true) {
					applyAdjustmentLayer(target, clip, currentTime, canvas.width, canvas.height);
				}
				continue;
			}
			drawClipOnCanvas(
				target,
				clip,
				currentTime,
				canvas.width,
				canvas.height,
				transitions.get(clip.clip.id),
				options?.skipGrade === true
			);
		}
	}

	if (compositionCanvas && compositionContext) {
		ctx.fillStyle = backgroundFill;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		if (blurFillClip && blurFill) {
			drawBlurFillBackground(ctx, blurFillClip, canvas.width, canvas.height, blurFill.strength);
		}
		ctx.drawImage(compositionCanvas, 0, 0);
	}
}

function renderExportFrame(
	canvas: HTMLCanvasElement,
	clips: LoadedClip[],
	currentTime: number,
	timecode: TimecodeBurnInSettings | null,
	startFrame = 0,
	blurFill: BlurFillSettings | null = null,
	canvasBackground: CanvasBackgroundSettings | null = null
) {
	renderFrame(canvas, clips, currentTime, { blurFill, canvasBackground });
	if (!timecode?.enabled) return;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	drawTimecodeOverlay(ctx, {
		frameWidth: canvas.width,
		frameHeight: canvas.height,
		time: currentTime,
		frameRate: FRAME_RATE,
		startFrame,
		settings: timecode
	});
}

function cleanupClips(clips: LoadedClip[]) {
	for (const clip of clips) {
		clip.gradedCanvas = null;
		clip.gradedTime = -1;
		clip.backgroundMask = null;
		if (clip.element instanceof HTMLVideoElement) {
			clip.element.pause();
			clip.element.src = '';
			clip.element.load();
		}
	}
}

// give the compositor two frames to paint the decoded frame after a seek
function waitForPaint(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
	});
}

// seek a video element and wait until the browser has painted the new frame.
// waiting for requestVideoFrameCallback here resolved on the previous frame, so
// rapid frame-by-frame seeks cancelled each other and the export drew stale
// (often black or wrong-clip) video. the seeked event plus a paint tick keeps
// the element and the canvas in step.
async function seekVideoToTime(video: HTMLVideoElement, time: number): Promise<void> {
	const maxTime = Math.max(0, (video.duration || 0) - 1 / 1000);
	const target = Math.min(Math.max(0, time), maxTime);
	const frameEpsilon = 1 / FRAME_RATE / 2;

	if (Math.abs(video.currentTime - target) <= frameEpsilon && video.readyState >= 2) {
		await waitForPaint();
		return;
	}

	await new Promise<void>((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			video.removeEventListener('seeked', finish);
			clearTimeout(timeoutId);
			resolve();
		};

		video.addEventListener('seeked', finish, { once: true });
		const timeoutId = setTimeout(finish, SEEK_TIMEOUT_MS);
		try {
			video.currentTime = target;
		} catch {
			finish();
		}
	});

	await waitForPaint();
}

// seek all active video clips to the correct source time before rendering a frame
async function seekClipsToTime(clips: LoadedClip[], currentTime: number): Promise<void> {
	const seekPromises: Promise<void>[] = [];

	for (const clip of clips) {
		if (currentTime < clip.startTime || currentTime >= clip.startTime + clip.duration) continue;
		if (!(clip.element instanceof HTMLVideoElement)) continue;

		const localTime = currentTime - clip.startTime;
		seekPromises.push(seekVideoToTime(clip.element, getClipSourceTime(clip.clip, localTime)));
	}

	await Promise.all(seekPromises);
}

function parseBitrate(bitrate: string): number {
	const match = bitrate.match(/^(\d+)([km]?)$/i);
	if (!match) return 3_000_000;
	const value = Number(match[1]);
	const unit = match[2].toLowerCase();
	if (unit === 'k') return value * 1_000;
	if (unit === 'm') return value * 1_000_000;
	return value;
}

async function recordCanvasToWebM(
	canvas: HTMLCanvasElement,
	clips: LoadedClip[],
	quality: ExportQuality,
	totalFrames: number,
	startOffset: number,
	timecode: TimecodeBurnInSettings | null,
	startFrame: number,
	blurFill: BlurFillSettings | null,
	canvasBackground: CanvasBackgroundSettings | null,
	onProgress?: (progress: ExportProgress) => void,
	signal?: AbortSignal
): Promise<Blob> {
	const stream = canvas.captureStream(0);
	const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
		? 'video/webm;codecs=vp9'
		: MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
			? 'video/webm;codecs=vp8'
			: 'video/webm';

	const chunks: Blob[] = [];
	let resolveRecording: (blob: Blob) => void;
	let rejectRecording: (err: Error) => void;

	const recorded = new Promise<Blob>((resolve, reject) => {
		resolveRecording = resolve;
		rejectRecording = reject;
	});

	const recorder = new MediaRecorder(stream, {
		mimeType,
		videoBitsPerSecond: parseBitrate(quality.bitrate)
	});

	recorder.ondataavailable = (e) => {
		if (e.data.size > 0) chunks.push(e.data);
	};

	recorder.onstop = () => {
		if (chunks.length === 0) {
			rejectRecording(new Error(i18n.t('noVideoDataCaptured')));
			return;
		}
		resolveRecording(new Blob(chunks, { type: mimeType }));
	};

	recorder.onerror = () => {
		rejectRecording(new Error(i18n.t('mediarecorderError')));
	};

	recorder.start();

	const trackStream = stream.getVideoTracks()[0];

	const frameIntervalMs = 1000 / FRAME_RATE;
	let nextFrameTime = performance.now();

	try {
		for (let frame = 0; frame < totalFrames; frame++) {
			throwIfAborted(signal);
			const currentTime = startOffset + frame / FRAME_RATE;

			await seekClipsToTime(clips, currentTime);
			renderExportFrame(
				canvas,
				clips,
				currentTime,
				timecode,
				startFrame,
				blurFill,
				canvasBackground
			);

			if (trackStream && 'requestFrame' in trackStream) {
				(trackStream as CanvasCaptureMediaStreamTrack).requestFrame();
			}

			// pace captures to wall clock so PTS matches the timeline
			nextFrameTime += frameIntervalMs;
			const delay = nextFrameTime - performance.now();
			if (delay > 0) {
				await new Promise((r) => setTimeout(r, delay));
			} else {
				nextFrameTime = performance.now();
			}

			if (frame % progressUpdateIntervalFrames() === 0 || frame === totalFrames - 1) {
				onProgress?.({
					phase: 'rendering',
					frame: frame + 1,
					totalFrames,
					message: i18n.t('renderingFrameProgress', { frame: frame + 1, total: totalFrames })
				});
			}
		}

		recorder.requestData();
		await new Promise((r) => setTimeout(r, 100));
		recorder.stop();

		return await recorded;
	} catch (error) {
		if (recorder.state !== 'inactive') {
			recorder.ondataavailable = null;
			recorder.onstop = null;
			recorder.onerror = null;
			try {
				recorder.stop();
			} catch {
				// recorder already stopped
			}
		}
		recorded.catch(() => {});
		throw error;
	} finally {
		stream.getTracks().forEach((track) => track.stop());
	}
}

export async function exportVideo(options: ExportOptions): Promise<Blob | null> {
	const {
		tracks,
		mediaAssets,
		quality,
		duration,
		startTime = 0,
		endTime,
		burnInCaptions = true,
		karaoke = null,
		timecode = null,
		startTimecode = null,
		blurFill = null,
		canvasBackground = null,
		masterVolume,
		loudnessNormalization,
		peakLimiter,
		signal,
		onProgress
	} = options;
	const exportStart = Math.max(0, startTime);
	const exportEnd = endTime !== undefined ? Math.min(endTime, duration) : duration;
	const exportDuration = Math.max(0, exportEnd - exportStart);
	const totalFrames = Math.ceil(exportDuration * FRAME_RATE);
	const normalizedTimecode = timecode ? normalizeTimecodeBurnInSettings(timecode) : null;
	const burnInTimecode = normalizedTimecode?.enabled ? normalizedTimecode : null;
	const startFrame = startTimecode ? parseStartTimecodeFrames(startTimecode, FRAME_RATE) : 0;

	onProgress?.({
		phase: 'preparing',
		frame: 0,
		totalFrames,
		message: i18n.t('preparingMedia')
	});

	const clips = collectVisualClips(tracks, mediaAssets, 0, burnInCaptions);
	if (karaoke) {
		for (const clip of clips) {
			if (clip.textStyle) clip.karaoke = karaoke;
		}
	}

	const audioClips = collectAudioClips(tracks, mediaAssets);

	throwIfAborted(signal);
	await waitForMediaReady(clips);
	throwIfAborted(signal);
	// pre-roll the decoder before the first encoded frame: seeking straight to
	// time 0 can paint black until the codec has decoded its first GOP
	for (const clip of clips) {
		if (!(clip.element instanceof HTMLVideoElement)) continue;
		if (exportStart < clip.startTime || exportStart >= clip.startTime + clip.duration) continue;
		const localStart = Math.max(0, exportStart - clip.startTime);
		const startSource = getClipSourceTime(clip.clip, localStart);
		await seekVideoToTime(clip.element, Math.min(startSource + 0.5, clip.element.duration || startSource + 0.5));
		await seekVideoToTime(clip.element, startSource);
	}

	// kick off audio decode + offline mix in parallel with video rendering: the two
	// pipelines share no mutable state, and decodeAudioData / startRendering run off
	// the main thread, so wall-clock time becomes max(video, audio) instead of the sum
	let mixedBufferPromise: Promise<AudioBuffer | null> = Promise.resolve(null);

	if (audioClips.length > 0) {
		onProgress?.({
			phase: 'mixing-audio',
			frame: 0,
			totalFrames,
			message: i18n.t('mixingAudio')
		});

		mixedBufferPromise = (async () => {
			try {
				const { buffers: decodedBuffers, sampleRate } = await decodeAudioAssets(audioClips);
				return await mixAudioOffline(
					audioClips,
					decodedBuffers,
					sampleRate,
					exportStart,
					exportDuration,
					{ masterVolume, loudnessNormalization, peakLimiter }
				);
			} catch {
				// fall back to video-only export
				return null;
			}
		})();
	}

	let finalBlob: Blob | null = null;

	try {
		const videoEncoderConfig = await pickVideoEncoderConfig(
			quality.width,
			quality.height,
			parseBitrate(quality.bitrate)
		);

		if (videoEncoderConfig) {
			try {
				finalBlob = await exportWithWebCodecs(
					clips,
					quality,
					totalFrames,
					exportStart,
					exportDuration,
					videoEncoderConfig,
					mixedBufferPromise,
					burnInTimecode,
					startFrame,
					blurFill,
					canvasBackground,
					onProgress,
					signal
				);
			} catch (error) {
				// a user cancel must not start the MediaRecorder fallback
				if ((error as { name?: string } | null)?.name === 'AbortError') throw error;
				// fall back to MediaRecorder
			}
		}

		throwIfAborted(signal);
		if (!finalBlob) {
			const canvas = document.createElement('canvas');
			canvas.width = quality.width;
			canvas.height = quality.height;

			const webmBlob = await recordCanvasToWebM(
				canvas,
				clips,
				quality,
				totalFrames,
				exportStart,
				burnInTimecode,
				startFrame,
				blurFill,
				canvasBackground,
				onProgress,
				signal
			);
			throwIfAborted(signal);

			onProgress?.({
				phase: 'encoding',
				frame: totalFrames,
				totalFrames,
				message: i18n.t('convertingToMp4')
			});

			throwIfAborted(signal);
			const mixedBuffer = await mixedBufferPromise;
			const audioWavBlob = mixedBuffer ? encodeAudioBufferToWav(mixedBuffer) : null;
			const usesFill = clips.some((clip) => getClipFraming(clip.clip).mode === 'fill');
			finalBlob = await transcodeToMp4(
				webmBlob,
				quality,
				audioWavBlob,
				onProgress,
				exportDuration,
				usesFill
			);
			throwIfAborted(signal);
		}

		onProgress?.({
			phase: 'done',
			frame: totalFrames,
			totalFrames,
			message: i18n.t('exportComplete')
		});

		return finalBlob;
	} finally {
		cleanupClips(clips);
	}
}

async function exportWithWebCodecs(
	clips: LoadedClip[],
	quality: ExportQuality,
	totalFrames: number,
	exportStart: number,
	exportDuration: number,
	videoEncoderConfig: VideoEncoderConfig,
	mixedBufferPromise: Promise<AudioBuffer | null>,
	timecode: TimecodeBurnInSettings | null,
	startFrame: number,
	blurFill: BlurFillSettings | null,
	canvasBackground: CanvasBackgroundSettings | null,
	onProgress?: (progress: ExportProgress) => void,
	signal?: AbortSignal
): Promise<Blob> {
	throwIfAborted(signal);
	// render the video to completion before the audio job is allowed to fail the
	// export. Promise.all rejected as soon as audio failed, so the video loop kept
	// seeking while the MediaRecorder fallback started its own loop on the same
	// video elements; the two loops cancelled each other's seeks and exported
	// stale, black or wrong-clip frames. audio still mixes in parallel.
	const videoResult = await encodeVideoChunks(
		clips,
		quality,
		totalFrames,
		exportStart,
		videoEncoderConfig,
		timecode,
		startFrame,
		blurFill,
		canvasBackground,
		onProgress,
		signal
	);
	throwIfAborted(signal);
	let audioResult: EncodedAudioResult | null = null;
	try {
		const mixedBuffer = await mixedBufferPromise;
		if (mixedBuffer) {
			const audioConfig = await pickAudioEncoderConfig(
				mixedBuffer.sampleRate,
				mixedBuffer.numberOfChannels
			);
			audioResult = audioConfig ? await encodeAudioAac(mixedBuffer, audioConfig) : null;
		}
	} catch {
		audioResult = null;
	}

	throwIfAborted(signal);
	if (audioResult) {
		onProgress?.({
			phase: 'encoding',
			frame: 100,
			totalFrames: 100,
			message: i18n.t('muxingFinalFile')
		});
		const blob = await muxToMp4(videoResult, audioResult);
		throwIfAborted(signal);
		return blob;
	}

	onProgress?.({
		phase: 'encoding',
		frame: 100,
		totalFrames: 100,
		message: i18n.t('muxingVideo')
	});
	const videoOnlyBlob = await muxToMp4(videoResult, null);

	// the mix is already resolved by the Promise.all above; await again for the value
	const mixedBuffer = await mixedBufferPromise;
	throwIfAborted(signal);
	if (!mixedBuffer) return videoOnlyBlob;

	// this browser has no AAC encoder in WebCodecs, so the mix can only go in
	// through the ffmpeg fallback, which downloads its core. Offline that load
	// cannot happen, and a video-only file beats a failed export.
	if (typeof navigator !== 'undefined' && !navigator.onLine) {
		onProgress?.({
			phase: 'encoding',
			frame: 99,
			totalFrames: 100,
			message: i18n.t('offlineExportingWithoutAudio')
		});
		return videoOnlyBlob;
	}

	onProgress?.({
		phase: 'encoding',
		frame: 90,
		totalFrames: 100,
		message: i18n.t('addingAudioTrack')
	});
	const withAudio = await addAudioWithFfmpeg(
		videoOnlyBlob,
		encodeAudioBufferToWav(mixedBuffer),
		onProgress,
		exportDuration
	);
	throwIfAborted(signal);
	return withAudio;
}

export type AudioExportOptions = {
	tracks: Track[];
	mediaAssets: MediaAsset[];
	/** timeline time (seconds) where the WAV export starts */
	startTime?: number;
	/** timeline time (seconds) where the WAV export ends */
	endTime?: number;
	/** user master fader applied to the exported audio mix */
	masterVolume?: number;
	/** optional integrated loudness normalization target for the audio mix */
	loudnessNormalization?: LoudnessNormalizationOptions | null;
	/** optional master true-peak limiter for the audio mix */
	peakLimiter?: PeakLimiterOptions | null;
	/** aborts the export cleanly when the user cancels */
	signal?: AbortSignal;
	onProgress?: (progress: ExportProgress) => void;
};

const WAV_EXPORT_SAMPLE_RATE = 48000;
const WAV_EXPORT_CHANNELS = 2;

async function normalizeAudioForWav(buffer: AudioBuffer): Promise<AudioBuffer> {
	if (
		buffer.sampleRate === WAV_EXPORT_SAMPLE_RATE &&
		buffer.numberOfChannels === WAV_EXPORT_CHANNELS
	) {
		return buffer;
	}
	const length = Math.max(1, Math.ceil(buffer.duration * WAV_EXPORT_SAMPLE_RATE));
	const ctx = new OfflineAudioContext(WAV_EXPORT_CHANNELS, length, WAV_EXPORT_SAMPLE_RATE);
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	source.connect(ctx.destination);
	source.start(0);
	return ctx.startRendering();
}

// audio-only export: mixes the audible timeline through the same offline chain
// the video export uses, then writes a 48 kHz stereo 16-bit PCM WAV. It never
// touches the video encoder or the ffmpeg CDN fallback.
export async function exportAudioWav(options: AudioExportOptions): Promise<Blob | null> {
	const {
		tracks,
		mediaAssets,
		startTime = 0,
		endTime,
		masterVolume,
		loudnessNormalization,
		peakLimiter,
		signal,
		onProgress
	} = options;
	const exportStart = Math.max(0, startTime);
	const contentEnd = Math.max(
		0,
		...tracks.flatMap((track) => track.clips.map((clip) => clip.startTime + clip.duration))
	);
	const exportEnd = endTime !== undefined ? Math.min(endTime, contentEnd) : contentEnd;
	const exportDuration = Math.max(0, exportEnd - exportStart);
	const audioClips = collectAudioClips(tracks, mediaAssets);

	if (audioClips.length === 0) {
		throw new Error(i18n.t('noAudioInTimelineToExport'));
	}
	if (exportDuration <= 0) {
		throw new Error(i18n.t('timelineIsEmptyAddClipsToExport'));
	}

	const totalFrames = Math.max(1, Math.ceil(exportDuration * WAV_EXPORT_SAMPLE_RATE));
	onProgress?.({
		phase: 'preparing',
		frame: 0,
		totalFrames,
		message: i18n.t('preparingAudio')
	});
	throwIfAborted(signal);

	onProgress?.({
		phase: 'mixing-audio',
		frame: 0,
		totalFrames,
		message: i18n.t('mixingAudio')
	});
	const { buffers, sampleRate } = await decodeAudioAssets(audioClips);
	throwIfAborted(signal);
	if (buffers.size === 0) {
		throw new Error(i18n.t('couldNotReadTheClipAudio'));
	}

	const mixedBuffer = await mixAudioOffline(
		audioClips,
		buffers,
		sampleRate,
		exportStart,
		exportDuration,
		{ masterVolume, loudnessNormalization, peakLimiter }
	);
	throwIfAborted(signal);
	if (!mixedBuffer) throw new Error(i18n.t('noAudioInTimelineToExport'));

	const wavBuffer = await normalizeAudioForWav(mixedBuffer);
	throwIfAborted(signal);
	await new Promise((resolve) => setTimeout(resolve, 0));
	throwIfAborted(signal);

	onProgress?.({
		phase: 'encoding',
		frame: 90,
		totalFrames: 100,
		message: i18n.t('encodingWav')
	});
	const blob = encodeAudioBufferToWav(wavBuffer);
	throwIfAborted(signal);

	onProgress?.({
		phase: 'done',
		frame: totalFrames,
		totalFrames,
		message: i18n.t('exportComplete')
	});
	return blob;
}

export type FrameExportFormat = 'png' | 'jpeg';

export type FrameExportOptions = {
	tracks: Track[];
	mediaAssets: MediaAsset[];
	/** timeline time (seconds) of the frame to capture */
	time: number;
	/** output pixel dimensions */
	resolution: ExportResolution;
	format?: FrameExportFormat;
	/** JPEG quality 0-1, ignored for PNG */
	quality?: number;
	/** blurred background fill behind fit-mode clips; disabled by default */
	blurFill?: BlurFillSettings | null;
	/** flat canvas background colour; defaults to black */
	canvasBackground?: CanvasBackgroundSettings | null;
};

// a reusable composed-frame renderer for live analysis: scopes, before/after
// split view and shot matching all render through the same pipeline the export
// uses, so what you see is what ends up in the final video.
// keep the renderer alive across calls and dispose() it when done.
export type ComposedFrameRenderer = {
	render: (
		canvas: HTMLCanvasElement,
		time: number,
		options?: ComposedFrameOptions
	) => Promise<void>;
	dispose: () => void;
};

export function createFrameRenderer(
	tracks: Track[],
	mediaAssets: MediaAsset[]
): ComposedFrameRenderer {
	let clips = collectVisualClips(tracks, mediaAssets);
	let readyPromise: Promise<void> | null = null;
	let disposed = false;

	return {
		async render(canvas, time, options) {
			if (disposed) return;
			if (!readyPromise) {
				// tolerate failed assets: anything that fails to load simply stays
				// invisible in the composed frame
				readyPromise = waitForMediaReady(clips).catch(() => {});
			}
			await readyPromise;
			if (disposed) return;
			await seekClipsToTime(clips, time);
			if (disposed) return;
			renderFrame(canvas, clips, time, options);
			if (options?.lutOverride) applyLutOverride(canvas, options.lutOverride);
		},
		dispose() {
			disposed = true;
			cleanupClips(clips);
			clips = [];
		}
	};
}

// capture a single composed frame at the given timeline time as an image blob.
// Reuses the same render pipeline that exports video frames, so grading, effects,
// transitions and captions all appear exactly as they would in the exported video.
export async function exportFrame(options: FrameExportOptions): Promise<Blob | null> {
	const {
		tracks,
		mediaAssets,
		time,
		resolution,
		format = 'png',
		blurFill = null,
		canvasBackground = null
	} = options;
	// video frames are rendered at exact multiples of 1/FRAME_RATE — snap to the
	// frame boundary so the captured image matches the video frame at this instant
	const frameTime = Math.round(time * FRAME_RATE) / FRAME_RATE;
	const clips = collectVisualClips(tracks, mediaAssets);
	try {
		await waitForMediaReady(clips);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(2, Math.round(resolution.width));
		canvas.height = Math.max(2, Math.round(resolution.height));
		await seekClipsToTime(clips, frameTime);
		renderFrame(canvas, clips, frameTime, { blurFill, canvasBackground });
		const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
		return await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, mimeType, format === 'jpeg' ? (options.quality ?? 0.92) : undefined);
		});
	} finally {
		cleanupClips(clips);
	}
}
