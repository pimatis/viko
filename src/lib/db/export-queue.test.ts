/// <reference types="bun" />
import { describe, expect, mock, test } from 'bun:test';
import type { ProjectDocument } from './types';
import type { ExportJobRecord } from './export-queue';

mock.module('$app/environment', () => ({
	browser: false,
	dev: false,
	building: false,
	version: 'test'
}));
mock.module('$lib/i18n/index.svelte', () => ({
	t: (key: string) => key,
	i18n: { locale: 'en' },
	setLocale: () => {}
}));

const {
	createJobSnapshot,
	sanitizeExportJobRecord,
	restoreExportJobRecords,
	canRestartExportJob,
	EXPORT_JOB_SCHEMA_VERSION
} = await import('./export-queue');

function makeDocument(overrides: Partial<ProjectDocument> = {}): ProjectDocument {
	return {
		format: 'viko-project',
		version: 1,
		name: 'Demo project',
		tracks: [],
		mediaAssets: [],
		mediaFolders: [],
		markers: [],
		aspectRatio: { width: 16, height: 9 },
		aspectRatioMode: '16:9',
		captionBurnIn: true,
		captionKaraoke: false,
		captionHighlightColor: '#ffd400',
		timecodeBurnIn: { enabled: true, position: 'top-left', size: 'large', background: false },
		startTimecode: '01:00:00:00',
		frameRate: 30,
		updatedAt: 1700000000000,
		...overrides
	};
}

function makeJob(overrides: Partial<ExportJobRecord> = {}): ExportJobRecord {
	return {
		schemaVersion: EXPORT_JOB_SCHEMA_VERSION,
		id: 'export-1',
		label: 'Demo project',
		presetLabel: 'YouTube 1080p',
		quality: { id: '1080p', label: '1080p', width: 1920, height: 1080, bitrate: '6000k' },
		resolution: { width: 1920, height: 1080 },
		presetId: 'youtube-1080p',
		variant: null,
		format: 'video',
		startTime: 1.5,
		endTime: 6.5,
		duration: 5,
		karaoke: {
			highlightColor: '#ffd400',
			position: 'bottom',
			textColor: '#ffffff',
			fontSize: 40
		},
		masterVolume: 0.8,
		loudnessNormalization: { targetLufs: -14 },
		peakLimiter: { ceilingDb: -1 },
		document: makeDocument(),
		status: 'queued',
		progress: 0,
		message: 'Waiting in the queue',
		etaSeconds: null,
		error: null,
		fileName: 'demo-youtube-1080p-1920x1080.mp4',
		createdAt: 1000,
		updatedAt: 2000,
		hasFile: false,
		...overrides
	};
}

const verticalVariant = {
	presetId: 'tiktok-1080x1920',
	label: 'TikTok 1080p',
	shortLabel: 'TikTok 1080p',
	aspectRatio: '9:16',
	ratio: { width: 9, height: 16 },
	qualityId: '1080p',
	width: 1080,
	height: 1920,
	bitrate: '8000k',
	frameFit: 'fill' as const
};

describe('export job definition serialization', () => {
	test('snapshots the full job definition as plain cloned data', () => {
		const job = makeJob({ variant: verticalVariant, document: makeDocument({ name: 'Vertical' }) });
		const snapshot = createJobSnapshot(job);
		expect(snapshot.schemaVersion).toBe(EXPORT_JOB_SCHEMA_VERSION);
		expect(snapshot).not.toBe(job);
		expect(snapshot.variant).toEqual(verticalVariant);
		expect(snapshot.variant).not.toBe(job.variant);
		expect(snapshot.variant?.ratio).not.toBe(job.variant?.ratio);
		expect(snapshot.karaoke).not.toBe(job.karaoke);
		expect(snapshot.document).not.toBe(job.document);
		expect(snapshot.document.aspectRatio).not.toBe(job.document.aspectRatio);
		expect(snapshot.loudnessNormalization).not.toBe(job.loudnessNormalization);
		expect(snapshot.peakLimiter).not.toBe(job.peakLimiter);
		// mutating the live job must not change the stored snapshot
		job.resolution.width = 640;
		job.variant!.ratio.width = 1;
		job.karaoke!.fontSize = 99;
		job.document.name = 'Changed';
		expect(snapshot.resolution).toEqual({ width: 1920, height: 1080 });
		expect(snapshot.variant?.ratio).toEqual({ width: 9, height: 16 });
		expect(snapshot.karaoke?.fontSize).toBe(40);
		expect(snapshot.document.name).toBe('Vertical');
	});

	test('survives a JSON round trip with every option preserved', () => {
		const job = makeJob({
			variant: verticalVariant,
			status: 'failed',
			message: 'Encoding failed',
			error: 'Encoder ran out of memory',
			document: makeDocument({
				captionBurnIn: false,
				captionKaraoke: true,
				captionHighlightColor: '#00ff00',
				timecodeBurnIn: { enabled: true, position: 'bottom-left', size: 'small', background: true }
			})
		});
		const roundTripped = sanitizeExportJobRecord(
			JSON.parse(JSON.stringify(createJobSnapshot(job)))
		);
		expect(roundTripped).not.toBeNull();
		expect(roundTripped?.id).toBe('export-1');
		expect(roundTripped?.quality).toEqual(job.quality);
		expect(roundTripped?.resolution).toEqual(job.resolution);
		expect(roundTripped?.presetId).toBe('youtube-1080p');
		expect(roundTripped?.variant).toEqual(verticalVariant);
		expect(roundTripped?.format).toBe('video');
		expect(roundTripped?.startTime).toBe(1.5);
		expect(roundTripped?.endTime).toBe(6.5);
		expect(roundTripped?.duration).toBe(5);
		expect(roundTripped?.karaoke).toEqual(job.karaoke);
		expect(roundTripped?.masterVolume).toBe(0.8);
		expect(roundTripped?.loudnessNormalization).toEqual({ targetLufs: -14 });
		expect(roundTripped?.peakLimiter).toEqual({ ceilingDb: -1 });
		expect(roundTripped?.status).toBe('failed');
		expect(roundTripped?.message).toBe('Encoding failed');
		expect(roundTripped?.error).toBe('Encoder ran out of memory');
		expect(roundTripped?.document.captionBurnIn).toBe(false);
		expect(roundTripped?.document.captionKaraoke).toBe(true);
		expect(roundTripped?.document.timecodeBurnIn).toEqual({
			enabled: true,
			position: 'bottom-left',
			size: 'small',
			background: true
		});
		expect(roundTripped?.document.startTimecode).toBe('01:00:00:00');
	});
});

describe('export job sanitization', () => {
	test('parses older records without the newer option fields', () => {
		const legacy = {
			id: 'legacy-1',
			label: 'Legacy',
			presetLabel: 'Custom',
			quality: { id: '720p', label: '720p', width: 1280, height: 720, bitrate: '3000k' },
			resolution: { width: 1280, height: 720 },
			presetId: null,
			startTime: 0,
			endTime: 4,
			duration: 4,
			document: {
				format: 'viko-project',
				version: 1,
				name: 'Old project',
				tracks: [],
				mediaAssets: [],
				mediaFolders: [],
				markers: [],
				aspectRatio: { width: 16, height: 9 },
				aspectRatioMode: '16:9',
				frameRate: 30,
				updatedAt: 1
			},
			status: 'failed',
			progress: 40,
			message: 'Rendering failed',
			etaSeconds: 12,
			error: 'Encoder stopped',
			fileName: 'legacy.mp4',
			createdAt: 10,
			updatedAt: 20,
			hasFile: false
		};
		const job = sanitizeExportJobRecord(legacy);
		expect(job).not.toBeNull();
		expect(job?.schemaVersion).toBe(EXPORT_JOB_SCHEMA_VERSION);
		expect(job?.format).toBe('video');
		expect(job?.variant).toBeNull();
		expect(job?.karaoke).toBeNull();
		expect(job?.masterVolume).toBeUndefined();
		expect(job?.loudnessNormalization).toBeNull();
		expect(job?.peakLimiter).toBeNull();
		expect(job?.status).toBe('failed');
		expect(job?.message).toBe('Rendering failed');
		expect(job?.error).toBe('Encoder stopped');
		expect(job?.etaSeconds).toBe(12);
		expect(job?.document.captionBurnIn).toBe(true);
		expect(job?.document.timecodeBurnIn?.enabled).toBe(false);
		expect(job?.document.startTimecode).toBe('00:00:00:00');
	});

	test('rejects corrupt records instead of crashing restore', () => {
		expect(sanitizeExportJobRecord(null)).toBeNull();
		expect(sanitizeExportJobRecord({ ...makeJob(), id: '' })).toBeNull();
		expect(sanitizeExportJobRecord({ ...makeJob(), document: { format: 'other' } })).toBeNull();
		expect(sanitizeExportJobRecord({ ...makeJob(), startTime: 5, endTime: 5 })).toBeNull();
		expect(sanitizeExportJobRecord({ ...makeJob(), endTime: Number.NaN, duration: 0 })).toBeNull();
	});

	test('normalizes invalid field values and keeps zero-sized audio resolutions', () => {
		const messy = sanitizeExportJobRecord({
			...makeJob(),
			id: ' messy ',
			status: 'unknown',
			progress: 250,
			resolution: { width: -4, height: 0 },
			quality: { id: '', label: '', width: -1, height: -1, bitrate: '' },
			karaoke: { highlightColor: 'red', position: 'side', textColor: 'bad', fontSize: 9999 },
			loudnessNormalization: { targetLufs: 'loud' },
			peakLimiter: { ceilingDb: 99 }
		});
		expect(messy?.id).toBe('messy');
		expect(messy?.status).toBe('interrupted');
		expect(messy?.progress).toBe(100);
		expect(messy?.resolution).toEqual({ width: 1280, height: 720 });
		expect(messy?.quality).toEqual({
			id: '720p',
			label: '720p',
			width: 1280,
			height: 720,
			bitrate: '3000k'
		});
		expect(messy?.karaoke).toEqual({
			highlightColor: '#ffd400',
			position: 'bottom',
			textColor: '#ffffff',
			fontSize: 400
		});
		expect(messy?.loudnessNormalization).toEqual({ targetLufs: -14 });
		expect(messy?.peakLimiter?.ceilingDb).toBeCloseTo(0);

		const audio = sanitizeExportJobRecord(
			makeJob({
				format: 'audio-wav',
				resolution: { width: 0, height: 0 },
				quality: { id: '1080p', label: '1080p', width: 1920, height: 1080, bitrate: '6000k' },
				fileName: 'demo-audio.wav'
			})
		);
		expect(audio?.format).toBe('audio-wav');
		expect(audio?.resolution).toEqual({ width: 0, height: 0 });
		expect(audio?.quality.width).toBe(1920);
		expect(audio?.quality.height).toBe(1080);
	});
});

describe('export queue restore and restart', () => {
	const reloadMessage = 'The page reloaded while this export ran.';

	test('restores interrupted jobs as restartable and keeps failed job errors', () => {
		const running = makeJob({
			id: 'running-job',
			status: 'running',
			message: 'Rendering frame 2 of 100',
			etaSeconds: 30,
			variant: verticalVariant
		});
		const failed = makeJob({
			id: 'failed-job',
			status: 'failed',
			message: 'Encoding failed',
			error: 'Encoder ran out of memory',
			progress: 75
		});
		const restored = restoreExportJobRecords(
			[running, failed, { corrupted: true }, null, 'nope'],
			reloadMessage
		);
		expect(restored.map((job) => job.id)).toEqual(['running-job', 'failed-job']);
		expect(restored[0].status).toBe('interrupted');
		expect(restored[0].message).toBe(reloadMessage);
		expect(restored[0].etaSeconds).toBeNull();
		expect(restored[0].variant).toEqual(verticalVariant);
		expect(restored[0].document.captionBurnIn).toBe(true);
		expect(canRestartExportJob(restored[0])).toBe(true);
		expect(restored[1].status).toBe('failed');
		expect(restored[1].error).toBe('Encoder ran out of memory');
		expect(restored[1].message).toBe('Encoding failed');
		expect(restored[1].progress).toBe(75);
		expect(canRestartExportJob(restored[1])).toBe(true);
	});

	test('marks already stored interrupted jobs and ignores non-array payloads', () => {
		const stored = makeJob({
			id: 'stored-interrupted',
			status: 'interrupted',
			message: 'old progress message',
			etaSeconds: 5
		});
		const restored = restoreExportJobRecords([stored], reloadMessage);
		expect(restored).toHaveLength(1);
		expect(restored[0].status).toBe('interrupted');
		expect(restored[0].message).toBe(reloadMessage);
		expect(restored[0].etaSeconds).toBeNull();
		expect(restoreExportJobRecords(null, reloadMessage)).toEqual([]);
		expect(restoreExportJobRecords('bad', reloadMessage)).toEqual([]);
	});

	test('only interrupted, failed and cancelled jobs with a time range can restart', () => {
		expect(canRestartExportJob(makeJob({ status: 'interrupted' }))).toBe(true);
		expect(canRestartExportJob(makeJob({ status: 'failed' }))).toBe(true);
		expect(canRestartExportJob(makeJob({ status: 'cancelled' }))).toBe(true);
		expect(canRestartExportJob(makeJob({ status: 'queued' }))).toBe(false);
		expect(canRestartExportJob(makeJob({ status: 'running' }))).toBe(false);
		expect(canRestartExportJob(makeJob({ status: 'done' }))).toBe(false);
		expect(canRestartExportJob(null)).toBe(false);
		expect(canRestartExportJob(makeJob({ status: 'interrupted', startTime: 4, endTime: 4 }))).toBe(
			false
		);
	});
});
