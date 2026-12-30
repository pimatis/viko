import type { MessageKey } from '$lib/i18n/en';
import { t } from '$lib/i18n/index.svelte';
import type { TextAnimation, TextStyle } from './text';
import { STICKER_LIBRARY } from './stickers';

export type SidebarTab =
	| 'media'
	| 'audio'
	| 'text'
	| 'stickers'
	| 'effects'
	| 'transitions'
	| 'clip-transitions'
	| 'filters'
	| 'captions'
	| 'comments'
	| 'projects';

export type MediaKind = 'video' | 'audio' | 'image';

export type MediaFolder = {
	id: string;
	name: string;
	createdAt: number;
};

export type MediaAsset = {
	id: string;
	name: string;
	kind: MediaKind;
	src: string;
	mimeType: string;
	size: number;
	duration: number | null;
	width: number | null;
	height: number | null;
	playbackSupported: boolean | null;
	// small jpeg poster captured from the first frames of a video asset
	thumbnailUrl?: string;
	// true when src points at an ffmpeg-generated proxy instead of the original file
	isProxy?: boolean;
	createdAt: number;
	// id of the folder/collection this asset belongs to, or null for the root
	folderId: string | null;
};

export type ResourceKind = Exclude<SidebarTab, 'media' | 'audio' | 'comments' | 'projects'>;

export type EditorResource = {
	id: string;
	name: MessageKey;
	kind: ResourceKind;
	category?: MessageKey;
	thumbnailUrl?: string;
	textStyle?: TextStyle;
	textAnimation?: TextAnimation;
	sticker?: string;
};

export type MediaImportResult = {
	accepted: MediaAsset[];
	rejected: { name: string; reason: string }[];
};

export const SIDEBAR_ASSET_MIME = 'application/x-viko-media-asset';
export const SIDEBAR_RESOURCE_MIME = 'application/x-viko-editor-resource';
export const MAX_MEDIA_FILE_SIZE = 2 * 1024 * 1024 * 1024;

export type MediaImportProgress = {
	name: string;
	/** number of files already processed */
	done: number;
	total: number;
};
// the sticker tab lists the shared sticker library, grouped by category
export const STICKER_PRESETS: EditorResource[] = STICKER_LIBRARY.map((sticker) => ({
	id: sticker.id,
	name: sticker.name,
	kind: 'stickers',
	category:
		sticker.category === 'emoji' ? 'stickerCategoryEmoji' : 'stickerCategoryShapes',
	sticker: sticker.id
}));
export const MEDIA_FILE_ACCEPT = [
	'video/*',
	'audio/*',
	'image/*',
	'.mkv',
	'.avi',
	'.wmv',
	'.flv',
	'.mxf',
	'.mts',
	'.m2ts',
	'.ts',
	'.vob',
	'.rm',
	'.rmvb',
	'.divx',
	'.f4v',
	'.mka',
	'.wma',
	'.aiff',
	'.aif',
	'.alac',
	'.amr',
	'.ac3',
	'.eac3',
	'.dts'
].join(',');

const VIDEO_EXTENSIONS = new Set([
	'mp4',
	'm4v',
	'mov',
	'webm',
	'mkv',
	'avi',
	'wmv',
	'flv',
	'mpeg',
	'mpg',
	'm2v',
	'mts',
	'm2ts',
	'ts',
	'3gp',
	'3g2',
	'ogv',
	'vob',
	'mxf',
	'divx',
	'asf',
	'rm',
	'rmvb',
	'f4v'
]);
const AUDIO_EXTENSIONS = new Set([
	'mp3',
	'wav',
	'aac',
	'm4a',
	'flac',
	'ogg',
	'oga',
	'opus',
	'wma',
	'aiff',
	'aif',
	'alac',
	'amr',
	'ac3',
	'eac3',
	'dts',
	'mka',
	'mid',
	'midi'
]);
const IMAGE_EXTENSIONS = new Set([
	'jpg',
	'jpeg',
	'png',
	'gif',
	'webp',
	'avif',
	'bmp',
	'tif',
	'tiff',
	'heic',
	'heif'
]);

function getMediaKind(file: File): MediaKind | null {
	if (file.type.startsWith('video/')) return 'video';
	if (file.type.startsWith('audio/')) return 'audio';
	if (file.type.startsWith('image/')) return 'image';
	const extension = file.name.split('.').at(-1)?.toLocaleLowerCase();
	if (!extension) return null;
	if (VIDEO_EXTENSIONS.has(extension)) return 'video';
	if (AUDIO_EXTENSIONS.has(extension)) return 'audio';
	if (IMAGE_EXTENSIONS.has(extension)) return 'image';
	return null;
}

function getNormalizedMimeType(file: File, kind: MediaKind): string {
	if (file.type) return file.type;
	const extension = file.name.split('.').at(-1)?.toLocaleLowerCase() ?? 'unknown';
	return `${kind}/x-${extension}`;
}

function normalizeFileName(name: string): string {
	const normalizedName = Array.from(name)
		.filter((character) => {
			const code = character.charCodeAt(0);
			return code >= 32 && code !== 127;
		})
		.join('')
		.trim();
	return normalizedName.slice(0, 255) || t('untitledAsset');
}

export function importMediaFiles(
	files: File[],
	existingAssets: MediaAsset[],
	targetFolderId: string | null = null
): MediaImportResult {
	const accepted: MediaAsset[] = [];
	const rejected: MediaImportResult['rejected'] = [];
	const existingKeys = new Set(
		existingAssets.map((asset) => `${asset.name}:${asset.size}:${asset.mimeType}`)
	);

	for (const file of files) {
		const kind = getMediaKind(file);
		const name = normalizeFileName(file.name);
		if (!kind) {
			rejected.push({ name, reason: t('unsupportedMediaType') });
			continue;
		}
		if (file.size <= 0 || file.size > MAX_MEDIA_FILE_SIZE) {
			rejected.push({ name, reason: t('fileSizeIsOutsideTheAllowedRange') });
			continue;
		}

		const mimeType = getNormalizedMimeType(file, kind);
		const fileKey = `${name}:${file.size}:${mimeType}`;
		if (existingKeys.has(fileKey)) {
			rejected.push({ name, reason: t('assetIsAlreadyImported') });
			continue;
		}

		existingKeys.add(fileKey);
		accepted.push({
			id: crypto.randomUUID(),
			name,
			kind,
			src: URL.createObjectURL(file),
			mimeType,
			size: file.size,
			duration: null,
			width: null,
			height: null,
			playbackSupported: kind === 'image' ? true : null,
			createdAt: Date.now(),
			folderId: targetFolderId
		});
	}

	return { accepted, rejected };
}

export function inspectMediaAsset(asset: MediaAsset): Promise<MediaAsset> {
	if (asset.kind === 'image') return inspectImageAsset(asset);
	return new Promise((resolve) => {
		const media = document.createElement(asset.kind === 'video' ? 'video' : 'audio');
		let settled = false;
		const timeoutId = window.setTimeout(() => finish(null, false, null, null), 8000);

		function cleanup() {
			window.clearTimeout(timeoutId);
			media.removeEventListener('loadedmetadata', handleMetadata);
			media.removeEventListener('error', handleError);
			media.removeAttribute('src');
			media.load();
		}

		function finish(
			duration: number | null,
			playbackSupported: boolean,
			width: number | null,
			height: number | null
		) {
			if (settled) return;
			settled = true;
			cleanup();
			resolve({ ...asset, duration, width, height, playbackSupported });
		}

		function handleMetadata() {
			const duration =
				Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null;
			const video = media as HTMLVideoElement;
			const width = video.videoWidth > 0 ? video.videoWidth : null;
			const height = video.videoHeight > 0 ? video.videoHeight : null;
			finish(duration, true, width, height);
		}

		function handleError() {
			finish(null, false, null, null);
		}

		media.preload = 'metadata';
		media.addEventListener('loadedmetadata', handleMetadata);
		media.addEventListener('error', handleError);
		media.src = asset.src;
		media.load();
	});
}

function inspectImageAsset(asset: MediaAsset): Promise<MediaAsset> {
	return new Promise((resolve) => {
		const image = new Image();
		let settled = false;
		const timeoutId = window.setTimeout(() => finish(null, null), 8000);

		function cleanup() {
			window.clearTimeout(timeoutId);
			image.onload = null;
			image.onerror = null;
			image.src = '';
		}

		function finish(width: number | null, height: number | null) {
			if (settled) return;
			settled = true;
			cleanup();
			resolve({ ...asset, width, height, playbackSupported: width !== null });
		}

		image.onload = () =>
			finish(
				image.naturalWidth > 0 ? image.naturalWidth : null,
				image.naturalHeight > 0 ? image.naturalHeight : null
			);
		image.onerror = () => finish(null, null);
		image.src = asset.src;
	});
}

const VIDEO_THUMBNAIL_WIDTH = 320;
const VIDEO_THUMBNAIL_TIMEOUT_MS = 8000;

// grab a poster frame from a video so asset cards can show a still instead of an icon
export function captureVideoThumbnail(asset: MediaAsset): Promise<string | null> {
	return new Promise((resolve) => {
		if (asset.kind !== 'video' || !asset.src) {
			resolve(null);
			return;
		}
		const video = document.createElement('video');
		let settled = false;
		const timeoutId = window.setTimeout(() => finish(null), VIDEO_THUMBNAIL_TIMEOUT_MS);

		function cleanup() {
			window.clearTimeout(timeoutId);
			video.removeEventListener('loadeddata', handleLoaded);
			video.removeEventListener('seeked', drawFrame);
			video.removeEventListener('error', handleError);
			video.removeAttribute('src');
			video.load();
		}

		function finish(url: string | null) {
			if (settled) return;
			settled = true;
			cleanup();
			resolve(url);
		}

		function drawFrame() {
			const width = video.videoWidth;
			const height = video.videoHeight;
			if (width <= 0 || height <= 0) {
				finish(null);
				return;
			}
			const canvas = document.createElement('canvas');
			canvas.width = Math.min(VIDEO_THUMBNAIL_WIDTH, width);
			canvas.height = Math.max(1, Math.round((canvas.width * height) / width));
			const context = canvas.getContext('2d');
			if (!context) {
				finish(null);
				return;
			}
			try {
				context.drawImage(video, 0, 0, canvas.width, canvas.height);
				finish(canvas.toDataURL('image/jpeg', 0.7));
			} catch {
				finish(null);
			}
		}

		function handleLoaded() {
			const duration = Number.isFinite(video.duration) ? video.duration : 0;
			// the very first frame is often black, so nudge into the clip
			const seekTime = Math.min(0.2, duration > 0 ? duration * 0.1 : 0);
			if (seekTime <= 0) {
				drawFrame();
				return;
			}
			video.currentTime = seekTime;
		}

		function handleError() {
			finish(null);
		}

		video.muted = true;
		video.playsInline = true;
		// only fetch the header: a long or large file must not be downloaded just
		// to draw a poster frame, the browser pulls the seek target on demand
		video.preload = 'metadata';
		video.addEventListener('loadeddata', handleLoaded);
		video.addEventListener('seeked', drawFrame);
		video.addEventListener('error', handleError);
		video.src = asset.src;
		video.load();
	});
}

export function filterByQuery<T extends { name: string; category?: string }>(
	items: T[],
	query: string
): T[] {
	const normalizedQuery = query.trim().toLocaleLowerCase();
	if (!normalizedQuery) return items;
	return items.filter((item) =>
		`${item.name} ${item.category ?? ''}`.toLocaleLowerCase().includes(normalizedQuery)
	);
}

// preset names and categories are message keys; search matches the shown text
export function filterResourcesByQuery<T extends { name: MessageKey; category?: MessageKey }>(
	items: T[],
	query: string
): T[] {
	const normalizedQuery = query.trim().toLocaleLowerCase();
	if (!normalizedQuery) return items;
	return items.filter((item) =>
		`${t(item.name)} ${item.category ? t(item.category) : ''}`
			.toLocaleLowerCase()
			.includes(normalizedQuery)
	);
}

export function formatAssetDuration(duration: number | null): string {
	if (duration === null || !Number.isFinite(duration) || duration < 0) return '';
	const minutes = Math.floor(duration / 60);
	const seconds = Math.floor(duration % 60);
	return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatAssetSize(size: number): string {
	if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
	return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
