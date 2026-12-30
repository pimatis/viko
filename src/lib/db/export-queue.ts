import type { ProjectDocument } from './types';
import type { ExportQuality, LoudnessNormalizationOptions, PeakLimiterOptions } from '$lib/export';
import { cloneTracks } from '$lib/editor/timeline';
import {
	DEFAULT_KARAOKE_STYLE,
	normalizeKaraokeColor,
	type KaraokeCaptionStyle
} from '$lib/editor/karaoke';
import { normalizeLoudnessTargetLufs } from '$lib/audio/loudness';
import { normalizePeakLimiterCeilingDb } from '$lib/audio/master-limiter';
import { isValidExportVariant, resolveVariantRatio } from '$lib/export/variants';
import type { ExportVariant } from '$lib/export/variants';
import { parseProjectDocument } from '$lib/editor/project-document';

// a queued export is stored as plain data (no Svelte proxies, no blob URLs) so
// the list can be written to IndexedDB and read back after a reload
export type ExportJobStatus =
	'queued' | 'running' | 'interrupted' | 'done' | 'failed' | 'cancelled';

export const EXPORT_JOB_SCHEMA_VERSION = 1;

const EXPORT_JOB_STATUSES: readonly ExportJobStatus[] = [
	'queued',
	'running',
	'interrupted',
	'done',
	'failed',
	'cancelled'
];
const RESTARTABLE_STATUSES: readonly ExportJobStatus[] = ['interrupted', 'failed', 'cancelled'];
const DEFAULT_VIDEO_WIDTH = 1280;
const DEFAULT_VIDEO_HEIGHT = 720;
const DEFAULT_BITRATE = '3000k';
const DEFAULT_KARAOKE_FONT_SIZE = 40;

export type ExportJobRecord = {
	/** schema of the persisted job definition; absent in jobs queued before it existed */
	schemaVersion?: number;
	id: string;
	label: string;
	presetLabel: string;
	quality: ExportQuality;
	resolution: { width: number; height: number };
	/** platform preset id, null for a custom or quality-only export */
	presetId: string | null;
	/** variant descriptor when the job was queued as part of a multi-variant export */
	variant?: ExportVariant | null;
	/** video is the default for jobs stored before audio export existed */
	format?: 'video' | 'audio-wav';
	startTime: number;
	endTime: number;
	duration: number;
	karaoke: KaraokeCaptionStyle | null;
	/** master fader, loudness normalization and limiter active when the job was queued */
	masterVolume?: number;
	loudnessNormalization?: LoudnessNormalizationOptions | null;
	peakLimiter?: PeakLimiterOptions | null;
	document: ProjectDocument;
	status: ExportJobStatus;
	progress: number;
	message: string;
	etaSeconds: number | null;
	error: string | null;
	fileName: string;
	createdAt: number;
	updatedAt: number;
	/** true while the finished file is stored for download */
	hasFile: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function positiveInteger(value: unknown): number | undefined {
	const number = finiteNumber(value);
	if (number === undefined || number <= 0) return undefined;
	return Math.round(number);
}

function nonNegativeInteger(value: unknown): number | undefined {
	const number = finiteNumber(value);
	if (number === undefined || number < 0) return undefined;
	return Math.round(number);
}

function text(value: unknown, fallback: string, maxLength = 200): string {
	if (typeof value !== 'string') return fallback;
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, maxLength) : fallback;
}

function sanitizeResolution(
	value: unknown,
	quality: Record<string, unknown>,
	format: 'video' | 'audio-wav'
): { width: number; height: number } {
	const resolution = isRecord(value) ? value : {};
	if (format === 'audio-wav') {
		return {
			width: nonNegativeInteger(resolution.width) ?? nonNegativeInteger(quality.width) ?? 0,
			height: nonNegativeInteger(resolution.height) ?? nonNegativeInteger(quality.height) ?? 0
		};
	}
	return {
		width:
			positiveInteger(resolution.width) ?? positiveInteger(quality.width) ?? DEFAULT_VIDEO_WIDTH,
		height:
			positiveInteger(resolution.height) ?? positiveInteger(quality.height) ?? DEFAULT_VIDEO_HEIGHT
	};
}

function sanitizeQuality(
	value: unknown,
	resolution: { width: number; height: number },
	format: 'video' | 'audio-wav'
): ExportQuality {
	const quality = isRecord(value) ? value : {};
	const width = positiveInteger(quality.width) ?? resolution.width;
	const height = positiveInteger(quality.height) ?? resolution.height;
	const label = text(quality.label, height > 0 ? `${height}p` : 'Audio', 80);
	const id = text(quality.id, format === 'audio-wav' ? 'audio' : `${height}p`, 80);
	const bitrate = text(quality.bitrate, DEFAULT_BITRATE, 40);
	return { id, label, width, height, bitrate };
}

function sanitizeKaraoke(value: unknown): KaraokeCaptionStyle | null {
	if (!isRecord(value)) return null;
	const position =
		value.position === 'top' || value.position === 'middle' || value.position === 'bottom'
			? value.position
			: DEFAULT_KARAOKE_STYLE.position;
	const fontSize = finiteNumber(value.fontSize) ?? DEFAULT_KARAOKE_FONT_SIZE;
	return {
		highlightColor: normalizeKaraokeColor(
			value.highlightColor,
			DEFAULT_KARAOKE_STYLE.highlightColor
		),
		position,
		textColor: normalizeKaraokeColor(value.textColor, '#ffffff'),
		fontSize: Math.min(400, Math.max(8, Math.round(fontSize)))
	};
}

function sanitizeVariant(value: unknown): ExportVariant | null {
	if (!isValidExportVariant(value)) return null;
	const ratio = isRecord(value.ratio) ? value.ratio : null;
	const resolvedRatio =
		ratio &&
		positiveInteger(ratio.width) !== undefined &&
		positiveInteger(ratio.height) !== undefined
			? { width: positiveInteger(ratio.width)!, height: positiveInteger(ratio.height)! }
			: resolveVariantRatio(value.aspectRatio);
	const width = positiveInteger(value.width)!;
	const height = positiveInteger(value.height)!;
	const qualityIdFallback = `${height}p`;
	return {
		presetId:
			typeof value.presetId === 'string' && value.presetId.trim()
				? value.presetId.trim().slice(0, 120)
				: null,
		label: text(value.label, value.aspectRatio.slice(0, 80), 120),
		shortLabel: text(value.shortLabel, text(value.label, value.aspectRatio, 80), 80),
		aspectRatio: value.aspectRatio.trim().slice(0, 20),
		ratio: resolvedRatio,
		qualityId: text(value.qualityId, qualityIdFallback, 40),
		width,
		height,
		bitrate: value.bitrate.trim().slice(0, 40),
		frameFit: value.frameFit
	};
}

function sanitizeLoudness(value: unknown): LoudnessNormalizationOptions | null {
	if (!isRecord(value)) return null;
	return { targetLufs: normalizeLoudnessTargetLufs(value.targetLufs) };
}

function sanitizeLimiter(value: unknown): PeakLimiterOptions | null {
	if (!isRecord(value)) return null;
	return { ceilingDb: normalizePeakLimiterCeilingDb(value.ceilingDb) };
}

function sanitizeFileName(
	value: unknown,
	label: string,
	presetLabel: string,
	resolution: { width: number; height: number },
	format: 'video' | 'audio-wav'
): string {
	const raw = typeof value === 'string' ? value.trim() : '';
	if (raw) return raw.slice(0, 255);
	const clean = (part: string, fallback: string) =>
		part.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || fallback;
	const base = clean(label, 'project');
	const preset = clean(presetLabel, 'export');
	return format === 'audio-wav'
		? `${base}-audio.wav`
		: `${base}-${preset}-${resolution.width}x${resolution.height}.mp4`;
}

export function createJobSnapshot(job: ExportJobRecord): ExportJobRecord {
	return {
		...job,
		schemaVersion: EXPORT_JOB_SCHEMA_VERSION,
		quality: { ...job.quality },
		resolution: { ...job.resolution },
		variant: job.variant
			? { ...job.variant, ratio: { ...job.variant.ratio } }
			: (job.variant ?? null),
		karaoke: job.karaoke ? { ...job.karaoke } : null,
		...(job.loudnessNormalization
			? { loudnessNormalization: { ...job.loudnessNormalization } }
			: {}),
		...(job.peakLimiter ? { peakLimiter: { ...job.peakLimiter } } : {}),
		document: {
			...job.document,
			tracks: cloneTracks(job.document.tracks),
			mediaAssets: job.document.mediaAssets.map((asset) => ({ ...asset })),
			mediaFolders: (job.document.mediaFolders ?? []).map((folder) => ({ ...folder })),
			markers: (job.document.markers ?? []).map((marker) => ({ ...marker })),
			comments: (job.document.comments ?? []).map((comment) => ({ ...comment })),
			...(job.document.timecodeBurnIn
				? { timecodeBurnIn: { ...job.document.timecodeBurnIn } }
				: {}),
			aspectRatio: { ...job.document.aspectRatio }
		}
	};
}

/**
 * Validates and normalizes a stored job record. Older records without the
 * newer option fields still parse; corrupted records return null so one bad
 * entry cannot break the whole restored queue.
 */
export function sanitizeExportJobRecord(value: unknown): ExportJobRecord | null {
	if (!isRecord(value)) return null;
	const id = text(value.id, '', 200);
	if (!id) return null;
	const document = parseProjectDocument(value.document);
	if (!document) return null;
	const format: 'video' | 'audio-wav' = value.format === 'audio-wav' ? 'audio-wav' : 'video';
	const rawQuality = isRecord(value.quality) ? value.quality : {};
	const resolution = sanitizeResolution(value.resolution, rawQuality, format);
	const quality = sanitizeQuality(value.quality, resolution, format);
	const startTime = Math.max(0, finiteNumber(value.startTime) ?? 0);
	const rawEnd = finiteNumber(value.endTime);
	const rawDuration = finiteNumber(value.duration);
	const endTime =
		rawEnd !== undefined
			? rawEnd > startTime
				? rawEnd
				: undefined
			: rawDuration !== undefined && rawDuration > 0
				? startTime + rawDuration
				: undefined;
	if (endTime === undefined || !Number.isFinite(endTime) || endTime <= startTime) return null;
	const label = text(value.label, text(value.presetLabel, 'Export', 120), 120);
	const presetLabel = text(value.presetLabel, label, 120);
	const presetId =
		typeof value.presetId === 'string' && value.presetId.trim()
			? value.presetId.trim().slice(0, 120)
			: null;
	const status = (EXPORT_JOB_STATUSES as readonly string[]).includes(value.status as string)
		? (value.status as ExportJobStatus)
		: 'interrupted';
	const progressNumber = finiteNumber(value.progress);
	const progress = Math.min(
		100,
		Math.max(0, Math.round(progressNumber ?? (status === 'done' ? 100 : 0)))
	);
	const eta = finiteNumber(value.etaSeconds);
	const error = typeof value.error === 'string' ? value.error.slice(0, 1000) : null;
	const createdAt = finiteNumber(value.createdAt) ?? 0;
	const updatedAt = finiteNumber(value.updatedAt) ?? createdAt;
	const masterRaw = finiteNumber(value.masterVolume);
	return {
		schemaVersion: EXPORT_JOB_SCHEMA_VERSION,
		id,
		label,
		presetLabel,
		quality,
		resolution,
		presetId,
		variant: sanitizeVariant(value.variant),
		format,
		startTime,
		endTime,
		duration: endTime - startTime,
		karaoke: sanitizeKaraoke(value.karaoke),
		...(masterRaw !== undefined ? { masterVolume: Math.max(0, masterRaw) } : {}),
		loudnessNormalization: sanitizeLoudness(value.loudnessNormalization),
		peakLimiter: sanitizeLimiter(value.peakLimiter),
		document,
		status,
		progress,
		message: typeof value.message === 'string' ? value.message.slice(0, 500) : '',
		etaSeconds: eta !== undefined && eta >= 0 ? eta : null,
		error,
		fileName: sanitizeFileName(value.fileName, label, presetLabel, resolution, format),
		createdAt,
		updatedAt,
		hasFile: value.hasFile === true
	};
}

/** Parses the persisted queue and turns jobs interrupted by a reload into restartable ones. */
export function restoreExportJobRecords(
	value: unknown,
	interruptedMessage: string
): ExportJobRecord[] {
	if (!Array.isArray(value)) return [];
	const restored: ExportJobRecord[] = [];
	for (const entry of value) {
		const job = sanitizeExportJobRecord(entry);
		if (!job) continue;
		if (job.status === 'running' || job.status === 'interrupted') {
			restored.push({
				...job,
				status: 'interrupted',
				message: interruptedMessage,
				etaSeconds: null
			});
			continue;
		}
		restored.push({ ...job, etaSeconds: null });
	}
	return restored;
}

/** true when the job can be placed back in the queue with its stored definition */
export function canRestartExportJob(job: ExportJobRecord | null | undefined): boolean {
	if (!job) return false;
	if (!RESTARTABLE_STATUSES.includes(job.status)) return false;
	return (
		Number.isFinite(job.startTime) &&
		Number.isFinite(job.endTime) &&
		job.endTime > job.startTime &&
		Array.isArray(job.document?.tracks)
	);
}
